import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { z } from "zod";
import type {
  Citation,
  Scope2Action,
  Scope2ConversationState,
  Scope2Factor,
  PendingClarification,
  ClarificationPrompt,
} from "@/types/chat";
import { WebSource } from "@/lib/search";
import {
  calculateFleetDieselScope1,
  calculateUserProvidedVolumeFactor,
  parseUserProvidedVolumeFactor,
} from "@/lib/emissions";
import {
  buildScope2FactorState,
  calculateScope2ChatState,
  createScope2ConsumptionClarification,
  extractElectricity,
  extractRegion,
  extractReportingYear,
  extractUserGridFactor,
  findGridFactorById,
  getScope2ClarificationChoice,
  getScope2FactorOptions,
  isScope2CalculationRequest,
  makeInitialScope2State,
  normalizeElectricityToMWh,
  parseBareScope2Electricity,
  resolveGridFactor,
  validateNumericProvenance,
} from "@/lib/scope2-chat";
import {
  buildMivesAssessment,
  createMivesGeographyClarification,
  createMivesTopicClarification,
  createMivesSearchPlanPrompt,
  createMivesResearchPrompt,
  isMivesAssessmentRequest,
  parseMivesSearchPlan,
} from "@/lib/mives-assessment";
import type { MivesSearchPlan } from "@/lib/mives-assessment";
import {
  calculateUserMivesValueFunction,
  getMissingUserMivesAssessmentInputs,
  isUserMivesFullAssessmentRequest,
  parseUserMivesValueFunction,
  renderUserMivesAssessment,
  renderUserMivesValueFunction,
  userMivesLabelsAreExplicit,
  userMivesNumbersAreExplicit,
} from "@/lib/mives-user-input";
import {
  getSourceAccessSummary,
  retrieveResearchSources,
  searchResearchSources,
  classifyResearchIntent,
  isBroadTopicRequest,
} from "@/lib/research-sources";

export const runtime = "nodejs";

const SUSTAINABILITY_SYSTEM_PROMPT = `You are SustainAI, an AI research assistant specializing in sustainability, environmental science, life-cycle assessment (LCA), carbon accounting, and circular engineering.

Core mandate:
1. Evaluate trade-offs across life-cycle stages and environmental dimensions. Avoid blanket claims that a product or material is simply "green" or "sustainable".
2. Never fabricate statistics, publications, citations, or URLs. Explain uncertainty, assumptions, and system boundaries.
3. Consider regional electricity carbon intensity, supply-chain geography, and local waste infrastructure where relevant.
4. Use clear Markdown and concise comparative tables where useful.
5. Never calculate emissions or provide numerical emissions results in free-form text. The server handles supported calculations with validated inputs and sourced factors; otherwise ask for the missing information.
6. First extract and use all facts the user already supplied. Do not ask for those facts again. Ask a clarification only when missing information materially changes the answer; do not require geography or reporting periods for simple arithmetic when they are irrelevant.
7. For broad sustainability questions, proceed with a reasonable, clearly stated scope or assumption instead of turning the response into a questionnaire. If a necessary detail is missing, ask one concise, contextual question and offer relevant choices where available.
8. Do not include follow-up questions or a follow_ups block in the answer; suggestions are generated separately.`;

type Provider = "openrouter" | "groq" | "openai";
type ChatMessage = { role: "user" | "assistant"; content: string };

interface ChatRequestBody {
  messages: ChatMessage[];
  enableWebResearch?: boolean;
  scope2State?: Scope2ConversationState;
  scope2Action?: Scope2Action;
  clarificationContext?: PendingClarification;
}

interface OpenAIWebAnnotation {
  start_index: number;
  end_index: number;
  title?: string;
  url: string;
}

const FleetEmissionExtractionSchema = z
  .object({
    vehicles: z.number().int().positive().nullable(),
    kmPerVehicle: z.number().positive().nullable(),
    kmPerLitre: z.number().positive().nullable(),
    emissionFactor: z.number().positive().nullable(),
    emissionFactorUnit: z.string().trim().min(1).nullable(),
  })
  .strict();

const MivesIndicatorInputSchema = z
  .object({
    id: z.string().trim().min(1),
    name: z.string().trim().min(1),
    unit: z.string().trim().min(1),
    direction: z.enum(["increasing", "decreasing"]),
    xMin: z.number().finite(),
    xMax: z.number().finite(),
    curveShape: z.enum(["convex", "concave", "linear", "s-shaped"]),
    C: z.number().positive().optional(),
    K: z.number().positive().optional(),
    P: z.number().positive().optional(),
    weight: z.number().positive(),
  })
  .strict();

const MivesSubcriterionInputSchema = z
  .object({
    id: z.string().trim().min(1),
    name: z.string().trim().min(1),
    weight: z.number().positive(),
    indicators: z.array(MivesIndicatorInputSchema).min(1),
  })
  .strict();

const MivesCriterionInputSchema = z
  .object({
    id: z.string().trim().min(1),
    name: z.string().trim().min(1),
    weight: z.number().positive(),
    indicators: z.array(MivesIndicatorInputSchema).optional(),
    subcriteria: z.array(MivesSubcriterionInputSchema).optional(),
  })
  .strict()
  .refine(
    (criterion) =>
      Boolean(criterion.indicators?.length) !==
      Boolean(criterion.subcriteria?.length),
    "Each MIVES requirement must contain either indicators or subcriteria."
  );

const UserMivesAssessmentInputSchema = z
  .object({
    title: z.string().trim().min(1).optional(),
    functionalUnit: z.string().trim().min(1).optional(),
    systemBoundary: z.string().trim().min(1).optional(),
    criteriaTree: z.array(MivesCriterionInputSchema).min(1),
    alternatives: z
      .array(
        z
          .object({
            name: z.string().trim().min(1),
            indicatorValues: z.record(z.number().finite()),
          })
          .strict()
      )
      .min(2)
      .max(8),
  })
  .strict();

const UserMivesAssessmentExtractionSchema = z
  .object({
    input: UserMivesAssessmentInputSchema.nullable(),
    missingFields: z.array(z.string().trim().min(1)),
  })
  .strict();

const FollowUpsSchema = z
  .object({
    followUps: z.array(z.string().trim().min(1)).length(3),
  })
  .strict();

const TopicSuggestionsSchema = z
  .object({
    followUps: z.array(z.string().trim().min(1)).length(7),
  })
  .strict();

const EmissionsIntentSchema = z
  .object({
    intent: z.enum([
      "none",
      "scope2-electricity",
      "scope1-fleet",
      "other-emissions-calculation",
    ]),
    region: z.enum(["India", "European Union", "other", "unknown"]),
  })
  .strict();

const Scope2FactorSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    region: z.string().min(1),
    value: z.number().positive(),
    displayValue: z.string().optional(),
    unit: z.enum(["tCO2/MWh", "tCO2e/MWh"]),
    source: z.string().min(1),
    sourceUrl: z.string().url().optional(),
    year: z.string().min(1),
    version: z.string().min(1),
    notes: z.string().optional(),
    userProvided: z.boolean().optional(),
  })
  .strict();

const Scope2ConversationStateSchema = z
  .object({
    electricity: z.object({
      value: z.number().positive(),
      unit: z.enum(["kWh", "MWh", "GWh", "TWh", "GJ"]),
    }).strict(),
    region: z.string().optional(),
    reportingYear: z.string().optional(),
    factor: Scope2FactorSchema.optional(),
    gwpEdition: z.enum(["AR5", "AR6"]),
    framework: z.literal("GHG Protocol"),
    status: z.enum([
      "awaiting-factor",
      "awaiting-user-factor",
      "choosing-gwp",
      "complete",
    ]),
    result: z
      .object({
        value: z.number().nonnegative(),
        unit: z.enum(["tCO2", "tCO2e"]),
      })
      .strict()
      .optional(),
    warning: z.string().optional(),
    pendingFactorLabel: z.string().optional(),
  })
  .strict();

const Scope2ActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("change-factor") }).strict(),
  z
    .object({
      type: z.literal("select-factor"),
      factorId: z.string().min(1),
    })
    .strict(),
  z
    .object({
      type: z.literal("provide-own-factor"),
      value: z.number().positive(),
      unit: z.string().min(1),
    })
    .strict(),
  z.object({ type: z.literal("change-gwp") }).strict(),
  z
    .object({
      type: z.literal("select-gwp"),
      edition: z.enum(["AR5", "AR6"]),
    })
    .strict(),
]);

const ClarificationContextSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("scope2-electricity"),
      originalRequest: z.string().trim().min(1).max(8000),
      selectedOption: z
        .enum(["annual-kwh", "monthly-kwh", "bill", "other"])
        .optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("mives-geography"),
      originalRequest: z.string().trim().min(1).max(8000),
    })
    .strict(),
  z
    .object({
      kind: z.literal("mives-topic"),
      originalRequest: z.string().trim().min(1).max(8000),
      selectedOption: z.enum(["alternatives", "single-baseline", "other"]).optional(),
    })
    .strict(),
]);

function isMivesAssessmentTask(text: string): boolean {
  return (
    (/\bmives\b/i.test(text) ||
      /\bsustainability\s+(?:score|assessment|ranking)\b/i.test(text)) &&
    /\b(?:assess(?:ment)?|score|rank(?:ing)?|compar(?:e|ison)|evaluat(?:e|ion))\b/i.test(
      text
    )
  );
}

function hasMivesComparison(text: string): boolean {
  return (
    /\b(?:versus|vs\.?|compared\s+(?:to|with)|between|instead\s+of|against)\b/i.test(
      text
    ) ||
    /\bcompare\b.{0,120}\b(?:with|and)\b/i.test(text) ||
    /\bassessment subject or comparison\s*:/i.test(text)
  );
}

function getMivesTopicChoice(
  text: string
): "alternatives" | "single-baseline" | "other" | undefined {
  const choice = text.trim().toLowerCase();
  return choice === "alternatives" ||
    choice === "single-baseline" ||
    choice === "other"
    ? choice
    : undefined;
}

function hasMivesGeography(text: string): boolean {
  return (
    /\b(?:india|global(?:\s+average)?|worldwide|european union|eu|united states|usa|us|china|united kingdom|uk|canada|australia|japan|brazil|south africa|southeast asia|asia|africa)\b/i.test(
      text
    ) ||
    /\bgeography\s*:\s*[a-z][\w -]*/i.test(text) ||
    /\b(?:in|for|across|within)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}\b/.test(
      text
    )
  );
}

function isMivesGeographyReply(text: string): boolean {
  return (
    /^(?:india|global(?:\s+average)?|worldwide|european union|eu|united states|usa|us|china|united kingdom|uk|canada|australia|japan|brazil|south africa|other(?:\s+location)?)(?:\s+.*)?$/i.test(
      text.trim()
    ) ||
    (text.trim().length <= 50 &&
      /^[A-Za-z][A-Za-z-]*(?:\s+[A-Za-z][A-Za-z-]*){0,2}$/.test(
        text.trim()
      ))
  );
}

function isFleetDieselScope1Request(query: string): boolean {
  return (
    /\b(?:diesel|fuel)\b/i.test(query) &&
    /\bvehicles?\b/i.test(query) &&
    /\b(?:scope\s*1|emissions?)\b/i.test(query) &&
    /\b(?:calculate|compute|work out|how much)\b/i.test(query)
  );
}

function isExplicitScope2CalculationRequest(text: string): boolean {
  return (
    /\bscope\s*2\b/i.test(text) &&
    /\b(?:emissions?|calculate|compute|quantify|recalculate|how much)\b/i.test(
      text
    )
  );
}

function parseValidatedModelJson<T>(
  content: string,
  schema: z.ZodType<T>,
  description: string
): T {
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    throw new Error(`${description} was not valid JSON.`);
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new Error(`${description} did not match the required schema.`);
  }
  return parsed.data;
}

function formatNumber(value: number, decimals = 0): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
}

function calculateScope2Report(
  state: Scope2ConversationState,
  factor: Scope2Factor
): { state: Scope2ConversationState; answer: string } {
  const report = calculateScope2ChatState(state, factor);
  const inputValue = formatNumber(state.electricity.value, 6);
  const inputUnit = state.electricity.unit;
  const normalizedMWh = normalizeElectricityToMWh(
    state.electricity.value,
    state.electricity.unit
  );
  const factorValue = factor.displayValue || formatNumber(factor.value, 6);
  const answer = [
    "## Scope 2 electricity result",
    "",
    `- Electricity: **${inputValue} ${inputUnit}** (user-provided)`,
    `- Normalized electricity: **${formatNumber(normalizedMWh, 6)} MWh** (calculated)`,
    `- Emission factor: **${factorValue} ${factor.unit}** (${factor.userProvided ? "user-provided" : "retrieved"}; ${factor.source}; ${factor.year}; ${factor.version})`,
    `- Calculated emissions: **${formatNumber(report.calculation.totalCo2e.value, 6)} ${report.resultUnit}**`,
    ...(report.state.warning
      ? ["", `**BRSR warning:** ${report.state.warning}`]
      : []),
    ...(factor.notes ? ["", `Factor note: ${factor.notes}`] : []),
  ].join("\n");

  return { state: report.state, answer };
}

async function createStructuredFollowUps(
  client: OpenAI,
  model: string,
  userRequest: string,
  answer: string,
  topicSuggestions = false
): Promise<string[]> {
  const response = await client.chat.completions.create({
    model,
    messages: [
      {
        role: "system",
        content: topicSuggestions
          ? 'Return JSON only with exactly one field: {"followUps":["suggestion 1","suggestion 2","suggestion 3","suggestion 4","suggestion 5","suggestion 6","suggestion 7"]}. Write exactly seven short, contextual topic suggestions as tappable prompts, not questions. Include "Ask a specific question" as the last suggestion. For water management, cover conservation, industrial management, wastewater treatment and reuse, water footprint, agriculture, and water scarcity. For other topics, choose six relevant subtopics. Do not include an answer or other fields.'
          : 'Return JSON only with exactly one field: {"followUps":["question 1","question 2","question 3"]}. Write exactly three concise, relevant follow-up questions. Do not include an answer or any other fields.',
      },
      {
        role: "user",
        content: JSON.stringify({
          userRequest,
          assistantAnswer: answer.slice(-6000),
        }),
      },
    ],
    temperature: 0.2,
    response_format: { type: "json_object" },
  });
  const content = response.choices[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("The follow-up model returned no structured response.");
  }
  return parseValidatedModelJson(
    content,
    topicSuggestions ? TopicSuggestionsSchema : FollowUpsSchema,
    "Follow-up response"
  ).followUps;
}

function createProviderClient(provider: Provider, apiKey: string): OpenAI {
  return new OpenAI({
    apiKey,
    ...(provider === "openrouter"
      ? {
          baseURL: "https://openrouter.ai/api/v1",
          defaultHeaders: {
            "HTTP-Referer": "http://localhost:3000",
            "X-Title": "SustainAI Sustainability Research",
          },
        }
      : provider === "groq"
        ? { baseURL: "https://api.groq.com/openai/v1" }
        : {}),
  });
}

async function generateGeneralKnowledgeFallback(
  provider: Provider,
  apiKey: string,
  model: string,
  messages: ChatMessage[]
): Promise<string> {
  const client = createProviderClient(provider, apiKey);
  const instructions = `${SUSTAINABILITY_SYSTEM_PROMPT}\n\nNo usable research evidence could be verified for this response. Do not cite or imply that sources were checked, and do not provide unsupported numerical sustainability values. The application adds a general-knowledge disclosure. For numerical footprint requests, explain that the value cannot be verified without suitable evidence and list the data or sources needed.`;
  if (provider === "openai") {
    const response = await client.responses.create({
      model,
      input: messages,
      instructions,
      stream: false,
    });
    const answer = response.output_text?.trim();
    if (!answer) {
      throw new Error("The provider returned no fallback answer.");
    }
    return answer;
  }

  const response = await client.chat.completions.create({
    model,
    messages: [{ role: "system", content: instructions }, ...messages],
    temperature: 0.3,
    stream: false,
  });
  const answer = response.choices[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim()) {
    throw new Error("The provider returned no fallback answer.");
  }
  return answer.trim();
}

async function classifyEmissionsRequest(
  client: OpenAI,
  model: string,
  messages: ChatMessage[],
  scope2State?: Scope2ConversationState
): Promise<z.infer<typeof EmissionsIntentSchema>> {
  const response = await client.chat.completions.create({
    model,
    messages: [
      {
        role: "system",
        content:
          'Classify the latest user request. Return JSON only with exactly: {"intent":"none|scope2-electricity|scope1-fleet|other-emissions-calculation","region":"India|European Union|other|unknown"}. Use scope2-electricity when the user asks to quantify greenhouse-gas emissions from electricity/grid power. Use scope1-fleet for vehicle-fuel emissions calculations. Use other-emissions-calculation only for explicit carbon/greenhouse-gas/pollutant emissions calculations. A water footprint or ecological footprint is not an emissions calculation unless the user explicitly asks for greenhouse-gas emissions. Otherwise use none. Infer India when a named place is in India, including a state or city. Do not extract numbers, select factors, perform calculations, or answer the user.',
      },
      {
        role: "user",
        content: JSON.stringify({
          recentMessages: messages.slice(-8),
          hasSavedScope2State: Boolean(scope2State),
        }),
      },
    ],
    temperature: 0,
    response_format: { type: "json_object" },
  });
  const content = response.choices[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("The emissions intent classifier returned no JSON.");
  }
  return parseValidatedModelJson(
    content,
    EmissionsIntentSchema,
    "Emissions intent classification"
  );
}

function fallbackEmissionsIntent(
  text: string,
  hasScope2State: boolean
): z.infer<typeof EmissionsIntentSchema> {
  const mentionsEmissions =
    /\b(?:emissions?|carbon|greenhouse|GHG|CO2e?|pollutants?|combustion)\b/i.test(
      text
    );
  if (
    hasScope2State ||
    isScope2CalculationRequest(text) ||
    (mentionsEmissions && /\b(?:electricity|grid|power)\b/i.test(text))
  ) {
    return {
      intent: "scope2-electricity",
      region: "unknown",
    };
  }
  if (isFleetDieselScope1Request(text)) {
    return {
      intent: "scope1-fleet",
      region: "unknown",
    };
  }
  if (
    /\b(?:emissions?|carbon|greenhouse|GHG|CO2e?|combustion|electricity|grid|pollutants?)\b/i.test(
      text
    )
  ) {
    return {
      intent: "other-emissions-calculation",
      region: "unknown",
    };
  }
  return { intent: "none", region: "unknown" };
}

function looksLikeEmissionsCalculationRequest(text: string): boolean {
  const mentionsEmissions =
    /\b(?:emissions?|carbon|greenhouse|GHG|CO2e?|pollutants?|combustion)\b/i.test(
      text
    );
  const requestsQuantity =
    /\b(?:calculate|compute|estimate|quantify|recalculate|how much|how many|total)\b/i.test(
      text
    ) ||
    /\bwhat\s+(?:is|are)\b[\s\S]{0,100}\b(?:emissions?|carbon|CO2e?|footprint)\b/i.test(
      text
    );
  return mentionsEmissions && requestsQuantity;
}

async function searchWhitelistedGridSources(
  region: string | undefined,
  reportingYear: string
): Promise<{ status: "unavailable" | "no-usable-source" | "source-found"; urls: string[] }> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey || !region || !["India", "European Union"].includes(region)) {
    return { status: "unavailable", urls: [] };
  }

  const hostAllowed =
    region === "India"
      ? (hostname: string) =>
          hostname === "cea.nic.in" || hostname.endsWith(".cea.nic.in")
      : (hostname: string) =>
          hostname === "ember-energy.org" ||
          hostname.endsWith(".ember-energy.org");
  try {
    const client = createProviderClient("openai", apiKey);
    const response = await client.responses.create({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      input: `Search only official ${region === "India" ? "CEA" : "Ember"} sources for an electricity grid emissions factor for ${reportingYear}. Do not provide or estimate a factor value. Return search results with source URLs only.`,
      tools: [{ type: "web_search_preview" }],
      include: ["web_search_call.action.sources"],
      max_tool_calls: 3,
    });
    const outputItems = response.output as unknown as Array<
      Record<string, unknown>
    >;
    const urls = new Set<string>();
    for (const item of outputItems) {
      if (item.type !== "web_search_call" || !item.action) continue;
      const action = item.action as Record<string, unknown>;
      if (!Array.isArray(action.sources)) continue;
      for (const source of action.sources) {
        if (!source || typeof source !== "object") continue;
        const url = (source as Record<string, unknown>).url;
        if (typeof url !== "string") continue;
        try {
          const parsed = new URL(url);
          if (parsed.protocol === "https:" && hostAllowed(parsed.hostname)) {
            urls.add(parsed.toString());
          }
        } catch {
          continue;
        }
      }
    }
    const sourceUrls = Array.from(urls);
    return {
      status: sourceUrls.length > 0 ? "source-found" : "no-usable-source",
      urls: sourceUrls,
    };
  } catch {
    return { status: "unavailable", urls: [] };
  }
}

function getCitedSources(answer: string, sources: WebSource[]): WebSource[] {
  const citedIds = Array.from(
    new Set(Array.from(answer.matchAll(/\[(\d+)\]/g), (match) => Number(match[1])))
  );
  const sourceIds = new Set(sources.map((source) => source.id));

  if (citedIds.length === 0) {
    throw new Error(
      "Web research could not be verified: the response did not cite any retrieved sources."
    );
  }
  if (citedIds.some((id) => !sourceIds.has(id))) {
    throw new Error(
      "Web research could not be verified: the response included a citation that was not retrieved."
    );
  }

  return sources.filter((source) => citedIds.includes(source.id));
}

function removeUnverifiedReferences(text: string): string {
  return text.replace(/\s*\[\^?\d+\]/g, "").replace(/https?:\/\/\S+/gi, "");
}

function buildGeneralResearchQueries(text: string): string[] {
  const locations = Array.from(
    new Set(
      text.match(
        /\b(?:India|Singapore|China|Japan|Canada|Australia|Brazil|Kenya|United Kingdom|United States|European Union)\b/gi
      )?.map((location) => location.toLowerCase()) ?? []
    )
  );
  if (locations.length < 2) return [text];

  const topic = text
    .replace(
      /\b(?:compare|comparison|practices?|between|and|versus|vs\.?|in|across)\b/gi,
      " "
    )
    .replace(
      /\b(?:India|Singapore|China|Japan|Canada|Australia|Brazil|Kenya|United Kingdom|United States|European Union)\b/gi,
      " "
    )
    .replace(/\s+/g, " ")
    .trim();

  return [
    text,
    ...locations.map((location) => `${topic} ${location} government report dataset`),
  ].slice(0, 3);
}

function parseWebUrl(rawUrl: string): URL | null {
  try {
    const url = new URL(rawUrl);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

function createMivesSearchQueries(
  userRequest: string,
  plan: MivesSearchPlan
): string[] {
  const context = userRequest.replace(/\s+/g, " ").trim().slice(0, 180);
  const indicatorTerms = plan.indicators.slice(0, 4).join(" ");
  return [
    `${context} ${plan.queries[0]} ${indicatorTerms} comparative life cycle assessment`,
    `${context} ${plan.queries[1]} environmental product declaration EPD government report LCA database`,
    `${context} ${plan.queries[2] || plan.queries[1]} dataset technical report life cycle inventory ${plan.indicators.slice(0, 2).join(" ")}`,
  ];
}

function citeOpenAIAnnotations(
  answer: string,
  annotations: OpenAIWebAnnotation[],
  sourceDetails: Map<string, { title?: string; snippet?: string }>
): { answer: string; citations: Citation[] } {
  const sortedAnnotations = [...annotations].sort(
    (a, b) => a.start_index - b.start_index
  );
  const citations: Citation[] = [];
  const citationIds = new Map<string, number>();
  const markers: Array<{ position: number; id: number }> = [];

  for (const annotation of sortedAnnotations) {
    const url = parseWebUrl(annotation.url);
    if (!url || annotation.end_index < 0 || annotation.end_index >= answer.length) {
      continue;
    }

    let id = citationIds.get(url.href);
    if (!id) {
      id = citations.length + 1;
      citationIds.set(url.href, id);
      const details = sourceDetails.get(url.href);
      const domain = url.hostname.replace(/^www\./, "");
      citations.push({
        id,
        title: annotation.title || details?.title || domain,
        url: url.href,
        snippet: details?.snippet || "",
        source: domain,
        year: "n.d.",
      });
    }
    markers.push({ position: annotation.end_index + 1, id });
  }

  let citedAnswer = answer;
  for (const marker of markers.sort((a, b) => b.position - a.position)) {
    citedAnswer =
      citedAnswer.slice(0, marker.position) +
      ` [${marker.id}]` +
      citedAnswer.slice(marker.position);
  }

  return { answer: citedAnswer, citations };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as ChatRequestBody;
    const {
      messages,
      enableWebResearch = true,
      scope2State: rawScope2State,
      scope2Action: rawScope2Action,
      clarificationContext: rawClarificationContext,
    } = body;

    if (
      !Array.isArray(messages) ||
      messages.length === 0 ||
      messages.some(
        (message) =>
          !message ||
          !["user", "assistant"].includes(message.role) ||
          typeof message.content !== "string"
      )
    ) {
      return NextResponse.json(
        { error: "INVALID_REQUEST", message: "A valid messages array is required." },
        { status: 400 }
      );
    }

    const parsedScope2State =
      rawScope2State === undefined
        ? undefined
        : Scope2ConversationStateSchema.safeParse(rawScope2State);
    if (parsedScope2State && !parsedScope2State.success) {
      return NextResponse.json(
        { error: "INVALID_SCOPE2_STATE", message: "The saved electricity calculation state is invalid." },
        { status: 400 }
      );
    }
    const parsedState = parsedScope2State?.data;
    if (
      parsedState?.factor?.userProvided &&
      parsedState.factor.id !== "user-provided"
    ) {
      return NextResponse.json(
        { error: "INVALID_SCOPE2_FACTOR", message: "The saved user-provided factor is invalid." },
        { status: 400 }
      );
    }
    const canonicalFactor = parsedState?.factor
      ? parsedState.factor.userProvided
        ? parsedState.factor
        : findGridFactorById(parsedState.factor.id)
      : undefined;
    if (parsedState?.factor && !canonicalFactor) {
      return NextResponse.json(
        { error: "UNKNOWN_SCOPE2_FACTOR", message: "The saved sourced factor is not in the versioned factor table." },
        { status: 400 }
      );
    }
    const scope2State = parsedState
      ? { ...parsedState, ...(canonicalFactor ? { factor: canonicalFactor } : {}) }
      : undefined;
    const parsedScope2Action =
      rawScope2Action === undefined
        ? undefined
        : Scope2ActionSchema.safeParse(rawScope2Action);
    if (parsedScope2Action && !parsedScope2Action.success) {
      return NextResponse.json(
        { error: "INVALID_SCOPE2_ACTION", message: "The electricity calculation action is invalid." },
        { status: 400 }
      );
    }
    const scope2Action = parsedScope2Action?.data;
    const parsedClarificationContext =
      rawClarificationContext === undefined
        ? undefined
        : ClarificationContextSchema.safeParse(rawClarificationContext);
    if (
      parsedClarificationContext &&
      !parsedClarificationContext.success
    ) {
      return NextResponse.json(
        {
          error: "INVALID_CLARIFICATION_CONTEXT",
          message: "The pending clarification context is invalid.",
        },
        { status: 400 }
      );
    }
    const clarificationContext = parsedClarificationContext?.data;

    const recentMessages = messages.slice(-14).map((message) => ({
      role: message.role,
      content: message.content.slice(0, 8000),
    }));
    const lastUserMessage = recentMessages[recentMessages.length - 1];
    if (lastUserMessage.role !== "user") {
      return NextResponse.json(
        { error: "INVALID_REQUEST", message: "Last message must be from user." },
        { status: 400 }
      );
    }
    const mivesGeographyReply =
      clarificationContext?.kind === "mives-geography" &&
      isMivesGeographyReply(lastUserMessage.content);
    const mivesTopicReply =
      clarificationContext?.kind === "mives-topic" &&
      (Boolean(getMivesTopicChoice(lastUserMessage.content)) ||
        (lastUserMessage.content.trim().length <= 180 &&
          !lastUserMessage.content.includes("?")));
    const mivesPrompt =
      mivesTopicReply && clarificationContext?.kind === "mives-topic"
        ? `${clarificationContext.originalRequest}\nAssessment subject or comparison: ${lastUserMessage.content}`
        : mivesGeographyReply &&
            clarificationContext?.kind === "mives-geography"
          ? `${clarificationContext.originalRequest}\nGeography: ${lastUserMessage.content}`
          : lastUserMessage.content;
    const mivesRequest =
      isMivesAssessmentRequest(lastUserMessage.content) ||
      mivesGeographyReply ||
      mivesTopicReply;
    const researchIntent = classifyResearchIntent(lastUserMessage.content);
    const performWebResearch =
      enableWebResearch && researchIntent === "research";
    const topicSuggestions = isBroadTopicRequest(lastUserMessage.content);
    const directVolumeFactorInput = parseUserProvidedVolumeFactor(
      lastUserMessage.content
    );
    const directVolumeFactorRequest =
      Boolean(directVolumeFactorInput) &&
      looksLikeEmissionsCalculationRequest(lastUserMessage.content) &&
      !/\b(?:scope\s*2|electricity|grid|vehicles?)\b/i.test(
        lastUserMessage.content
      );
    const pendingScope2Continuation =
      clarificationContext?.kind === "scope2-electricity" &&
      (Boolean(extractElectricity(lastUserMessage.content)) ||
        Boolean(getScope2ClarificationChoice(lastUserMessage.content)) ||
        (Boolean(clarificationContext.selectedOption) &&
          Boolean(parseBareScope2Electricity(lastUserMessage.content))));
    const explicitScope2Request = isExplicitScope2CalculationRequest(
      lastUserMessage.content
    );
    const userMivesValueFunction = parseUserMivesValueFunction(
      lastUserMessage.content
    );
    const userMivesFullAssessmentRequest =
      isUserMivesFullAssessmentRequest(lastUserMessage.content);

    const configuredProviders: Array<{
      provider: Provider;
      key: string | undefined;
      model: string;
    }> = [
      {
        provider: "openrouter",
        key: process.env.OPENROUTER_API_KEY,
        model:
          process.env.OPENROUTER_MODEL ||
          "meta-llama/llama-3.3-70b-instruct",
      },
      {
        provider: "groq",
        key: process.env.GROQ_API_KEY,
        model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
      },
      {
        provider: "openai",
        key: process.env.OPENAI_API_KEY,
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      },
    ];
    const selectedProvider = configuredProviders.find(({ key }) =>
      Boolean(key?.trim())
    );
    const providerKey = selectedProvider?.key?.trim();

    if (!selectedProvider || !providerKey) {
      return NextResponse.json(
        {
          error: "PROVIDER_KEY_MISSING",
          message:
            "No provider key is configured. Set OPENROUTER_API_KEY, GROQ_API_KEY, or OPENAI_API_KEY in .env.local (checked in that order).",
        },
        { status: 401 }
      );
    }
    const provider = selectedProvider.provider;

    let customInstructions = SUSTAINABILITY_SYSTEM_PROMPT;
    if (!performWebResearch) {
      customInstructions +=
        "\n\nAnswer using general knowledge only. No web research was performed, so clearly label the answer as general knowledge when source verification matters. Do not claim that sources were checked or invent citations. For a broad topic without a specific question, provide a useful introductory explanation instead of failing or requiring research. Do not provide unverified numerical sustainability values.";
    } else {
      customInstructions +=
        "\n\nThis request requires research. Ground claims and numerical values in the retrieved source text only. Cite only supplied source markers. State material assumptions and distinguish verified source data from your explanation. If evidence does not support a numerical answer, say what is missing; never estimate silently.";
    }
    if (topicSuggestions) {
      customInstructions +=
        "\n\nThis is a broad topic request. Keep the introduction concise (about 80-120 words) and let the selectable topic suggestions guide further exploration instead of writing a long report.";
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const sendEvent = (data: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        };
        if (enableWebResearch && !performWebResearch) {
          sendEvent({ type: "research_skipped" });
        }
        const emitClarification = (
          prompt: ClarificationPrompt,
          context: PendingClarification
        ) => {
          sendEvent({ type: "clarification", prompt, context });
        };
        const emitStructuredFollowUps = async (
          client: OpenAI,
          model: string,
          answer: string,
          asTopicSuggestions = false
        ) => {
          try {
            const followUps = await createStructuredFollowUps(
              client,
              model,
              lastUserMessage.content,
              answer,
              asTopicSuggestions
            );
            sendEvent({ type: "follow_ups", followUps });
          } catch {
            console.error("Chat follow-up generation failed", provider);
            sendEvent({
              type: "follow_ups_error",
              message: "The answer is ready, but follow-up suggestions could not be generated.",
            });
          }
        };

        let isEmissionsRequest = false;
        let emissionsTraceWritten = false;
        let emissionsIntentForTrace:
          | z.infer<typeof EmissionsIntentSchema>
          | undefined;
        let intentSourceForTrace: "model" | "safe-fallback" = "model";
        try {
          let emissionsIntent: z.infer<typeof EmissionsIntentSchema>;
          let intentSource: "model" | "safe-fallback" = "model";
          if (mivesRequest) {
            emissionsIntent = { intent: "none", region: "unknown" };
          } else if (directVolumeFactorRequest) {
            emissionsIntent = {
              intent: "other-emissions-calculation",
              region: "unknown",
            };
          } else if (explicitScope2Request || pendingScope2Continuation) {
            emissionsIntent = {
              intent: "scope2-electricity",
              region: "unknown",
            };
          } else {
            try {
              emissionsIntent = await classifyEmissionsRequest(
                createProviderClient(provider, providerKey),
                selectedProvider.model,
                recentMessages,
                scope2State
              );
            } catch {
              intentSource = "safe-fallback";
              emissionsIntent = fallbackEmissionsIntent(
                lastUserMessage.content,
                Boolean(scope2State)
              );
              console.warn(
                "Emissions intent classification unavailable; safe fallback applied.",
                provider
              );
            }
          }
          if (
            !mivesRequest &&
            ((emissionsIntent.intent === "other-emissions-calculation" &&
              !looksLikeEmissionsCalculationRequest(lastUserMessage.content)) ||
              (emissionsIntent.intent === "scope1-fleet" &&
                !isFleetDieselScope1Request(lastUserMessage.content)) ||
              (emissionsIntent.intent === "scope2-electricity" &&
                !explicitScope2Request &&
                !isScope2CalculationRequest(
                  lastUserMessage.content,
                  scope2State
                )))
          ) {
            emissionsIntent = { intent: "none", region: "unknown" };
          }
          if (
            !mivesRequest &&
            emissionsIntent.intent === "none" &&
            looksLikeEmissionsCalculationRequest(lastUserMessage.content)
          ) {
            emissionsIntent = fallbackEmissionsIntent(
              lastUserMessage.content,
              Boolean(scope2State)
            );
            if (emissionsIntent.intent === "none") {
              emissionsIntent = {
                intent: "other-emissions-calculation",
                region: "unknown",
              };
            }
            intentSource = "safe-fallback";
          }
          const scope2CalculationRequest =
            emissionsIntent.intent === "scope2-electricity" ||
            pendingScope2Continuation ||
            (!mivesRequest &&
              isScope2CalculationRequest(
                lastUserMessage.content,
                scope2State
              ));
          const fleetCalculationRequest =
            emissionsIntent.intent === "scope1-fleet" ||
            (intentSource === "safe-fallback" &&
              isFleetDieselScope1Request(lastUserMessage.content));
          const otherEmissionsCalculationRequest =
            emissionsIntent.intent === "other-emissions-calculation";
          emissionsIntentForTrace = emissionsIntent;
          intentSourceForTrace = intentSource;
          isEmissionsRequest =
            scope2CalculationRequest ||
            fleetCalculationRequest ||
            otherEmissionsCalculationRequest;
          const traceEmissions = (trace: Record<string, unknown>) => {
            emissionsTraceWritten = true;
            console.info(
              "[emissions-trace]",
              JSON.stringify({
                intent: emissionsIntent.intent,
                intentSource,
                ...trace,
              })
            );
          };

          const volumeFactorInput = directVolumeFactorInput;
          if (
            volumeFactorInput &&
            isEmissionsRequest &&
            !scope2CalculationRequest &&
            !fleetCalculationRequest &&
            !/\bvehicles?\b/i.test(lastUserMessage.content)
          ) {
            const calculation = calculateUserProvidedVolumeFactor(
              volumeFactorInput
            );
            const massUnit = volumeFactorInput.factorMassUnit;
            const resultUnit =
              calculation.emissionsUnit === "CO2e" ? "CO₂e" : "CO₂";
            const factorLabel = `${formatNumber(volumeFactorInput.factorValue, 6)} ${massUnit} ${resultUnit}/litre`;
            const answer = [
              "## Scope 1 fuel emissions",
              "",
              `- Activity: ${volumeFactorInput.activity} (user-provided)`,
              `- Fuel quantity: ${formatNumber(volumeFactorInput.quantityLitres, 6)} litres (user-provided)`,
              `- Emission factor: ${factorLabel} (user-provided)`,
              `- Calculation: ${formatNumber(volumeFactorInput.quantityLitres, 6)} litres x ${factorLabel} = **${formatNumber(calculation.emissionsKg, 6)} kg ${resultUnit}**`,
              `- Tonnes: **${formatNumber(calculation.emissionsTonnes, 6)} tonnes ${resultUnit}** (calculated)`,
            ].join("\n");
            const validation = validateNumericProvenance(answer, [
              ...recentMessages.map((message) => message.content),
              `${calculation.emissionsKg} ${calculation.emissionsTonnes}`,
            ]);
            traceEmissions({
              branch: validation.valid
                ? "scope1-user-factor-deterministic"
                : "scope1-user-factor-provenance-block",
              extractedInputs: volumeFactorInput,
              resolverResult: { status: "user-provided-factor" },
              validation,
            });
            sendEvent({
              type: "text_delta",
              delta: validation.valid
                ? answer
                : "I could not validate the calculation against the activity and factor you provided, so I did not produce a result. Please restate the quantity and factor with their units.",
            });
            sendEvent({ type: "done" });
            controller.close();
            return;
          }

          if (scope2CalculationRequest) {
            const text = lastUserMessage.content;
            const extractedElectricity = extractElectricity(text);
            const bareQuantity =
              clarificationContext?.kind === "scope2-electricity" &&
              clarificationContext.selectedOption !== undefined &&
              clarificationContext.selectedOption !== "other"
                ? parseBareScope2Electricity(text)
                : undefined;
            const electricity =
              extractedElectricity ??
              bareQuantity ??
              scope2State?.electricity;
            if (!electricity) {
              const selectedOption =
                getScope2ClarificationChoice(text) ||
                (clarificationContext?.kind === "scope2-electricity"
                  ? clarificationContext.selectedOption
                  : undefined);
              const { prompt: clarificationPrompt, context: nextContext } =
                createScope2ConsumptionClarification(
                  clarificationContext?.kind === "scope2-electricity"
                    ? clarificationContext.originalRequest
                    : text,
                  selectedOption
                );
              traceEmissions({
                branch: "scope2-missing-electricity",
                extractedInputs: {
                  electricity: undefined,
                  region:
                    extractRegion(text, emissionsIntent.region) ||
                    extractRegion(nextContext.originalRequest),
                  reportingYear:
                    extractReportingYear(text) ||
                    extractReportingYear(nextContext.originalRequest),
                },
                resolverResult: { status: "not-run" },
              });
              emitClarification(clarificationPrompt, nextContext);
              sendEvent({
                type: "text_delta",
                delta: selectedOption
                  ? "Sure. I’ll continue the same calculation once you share the amount."
                  : "I can calculate this as soon as I have the electricity use.",
              });
              sendEvent({ type: "done" });
              controller.close();
              return;
            }

            const region =
              scope2State?.region ||
              extractRegion(text, emissionsIntent.region) ||
              (clarificationContext?.kind === "scope2-electricity"
                ? extractRegion(clarificationContext.originalRequest)
                : undefined);
            const reportingYear =
              extractReportingYear(text) ||
              scope2State?.reportingYear ||
              (clarificationContext?.kind === "scope2-electricity"
                ? extractReportingYear(clarificationContext.originalRequest)
                : undefined);
            const baseState: Scope2ConversationState = scope2State
              ? {
                  ...scope2State,
                  electricity,
                  ...(region ? { region } : {}),
                  ...(reportingYear ? { reportingYear } : {}),
                  framework: "GHG Protocol",
                }
              : makeInitialScope2State(
                  electricity,
                  region,
                  reportingYear
                );
            const availableOptions = getScope2FactorOptions(
              baseState.region,
              baseState.reportingYear,
              /\bBRSR\b/i.test(
                `${text} ${clarificationContext?.kind === "scope2-electricity" ? clarificationContext.originalRequest : ""}`
              )
            );
            const sourcedOptions = availableOptions.filter(
              (option): option is Scope2Factor => "value" in option
            );
            const selection = buildScope2FactorState(
              baseState,
              text,
              scope2Action,
              sourcedOptions
            );

            if (selection.factor) {
              const report = calculateScope2Report(
                selection.state,
                selection.factor
              );
              const normalizedMWh = normalizeElectricityToMWh(
                electricity.value,
                electricity.unit
              );
              const validation = validateNumericProvenance(report.answer, [
                ...recentMessages.map((message) => message.content),
                `${electricity.value} ${electricity.unit}`,
                `${normalizedMWh} MWh`,
                `${selection.factor.value} ${selection.factor.unit}`,
                `${selection.factor.source} ${selection.factor.year} ${selection.factor.version} ${selection.factor.notes || ""}`,
                `${report.state.result?.value ?? ""} ${report.state.result?.unit ?? ""}`,
              ]);
              const resolverResult = selection.factor.userProvided
                ? { status: "user-provided-factor" }
                : { status: "exact-table-match", factorId: selection.factor.id };
              traceEmissions({
                branch: validation.valid
                  ? "scope2-deterministic"
                  : "scope2-provenance-block",
                extractedInputs: {
                  electricity,
                  normalizedMWh,
                  region,
                  reportingYear,
                  userFactor: extractUserGridFactor(text),
                },
                resolverResult,
                validation,
              });
              if (!validation.valid) {
                const safeState: Scope2ConversationState = {
                  ...selection.state,
                  factor: undefined,
                  result: undefined,
                  status: "awaiting-factor",
                };
                sendEvent({ type: "scope2_state", state: safeState });
                sendEvent({
                  type: "scope2_factor_options",
                  options: availableOptions,
                });
                sendEvent({
                  type: "text_delta",
                  delta: "I could not validate every number in the calculation against the supplied inputs and sourced factor, so I did not produce a result. Please choose or provide a verifiable factor.",
                });
              } else {
                sendEvent({ type: "scope2_state", state: report.state });
                sendEvent({ type: "text_delta", delta: report.answer });
              }
            } else {
              const tableResolution = resolveGridFactor(
                baseState.region,
                baseState.reportingYear
              );
              const sourceSearch =
                tableResolution.status === "search-required" &&
                baseState.region &&
                baseState.reportingYear &&
                !scope2Action
                  ? await searchWhitelistedGridSources(
                      baseState.region,
                      baseState.reportingYear
                    )
                  : undefined;
              const waitingState: Scope2ConversationState = {
                ...selection.state,
                ...(selection.prompt
                  ? {}
                  : { status: "awaiting-factor" as const }),
              };
              sendEvent({ type: "scope2_state", state: waitingState });
              if (waitingState.status === "awaiting-factor") {
                sendEvent({
                  type: "scope2_factor_options",
                  options: availableOptions,
                });
              }
              const unresolvedYear =
                tableResolution.status === "search-required" &&
                Boolean(baseState.reportingYear);
              traceEmissions({
                branch: "scope2-factor-selection-required",
                extractedInputs: {
                  electricity,
                  normalizedMWh: normalizeElectricityToMWh(
                    electricity.value,
                    electricity.unit
                  ),
                  region,
                  reportingYear,
                  userFactor: extractUserGridFactor(text),
                },
                resolverResult: {
                  status: tableResolution.status,
                  search: sourceSearch
                    ? {
                        status: sourceSearch.status,
                        officialSourceUrls: sourceSearch.urls,
                      }
                    : "not-required",
                },
              });
              sendEvent({
                type: "text_delta",
                delta:
                  (unresolvedYear
                    ? sourceSearch?.status === "source-found"
                      ? `I found a potentially relevant official source, but could not verify an exact ${baseState.reportingYear} factor row. Please provide the factor from the source or choose another listed option.`
                      : `I could not verify a sourced electricity factor for ${baseState.reportingYear}. No factor has been assumed; please provide a factor or choose another listed option.`
                    : undefined) ||
                  selection.prompt ||
                  "Choose an electricity emission factor. No factor has been assumed.",
              });
            }
            sendEvent({ type: "done" });
            controller.close();
            return;
          }

          if (otherEmissionsCalculationRequest) {
            traceEmissions({
              branch: "unsupported-emissions-request-ask",
              extractedInputs: { source: "not-extracted" },
              resolverResult: { status: "not-run" },
            });
            sendEvent({
              type: "text_delta",
              delta: "I can’t safely calculate this emissions request from the available deterministic method and sourced factors. Please specify an activity type, its quantity and unit, the reporting period and geography, and a sourced emission factor if one is required.",
            });
            sendEvent({ type: "done" });
            controller.close();
            return;
          }

          if (mivesRequest) {
            if (userMivesValueFunction.kind === "missing") {
              sendEvent({
                type: "text_delta",
                delta: `I can calculate this MIVES value function without web research, but I need: ${userMivesValueFunction.fields.join(", ")}. Please provide those inputs; I will not estimate them.`,
              });
              sendEvent({ type: "done" });
              controller.close();
              return;
            }
            if (userMivesValueFunction.kind === "complete") {
              const result = calculateUserMivesValueFunction(
                userMivesValueFunction.input
              );
              sendEvent({
                type: "text_delta",
                delta: renderUserMivesValueFunction(
                  userMivesValueFunction.input,
                  result
                ),
              });
              sendEvent({ type: "done" });
              controller.close();
              return;
            }

            if (userMivesFullAssessmentRequest) {
              const client = createProviderClient(provider, providerKey);
              const userContext = recentMessages
                .filter((message) => message.role === "user")
                .map((message) => message.content)
                .join("\n");
              const extractionResponse =
                await client.chat.completions.create({
                  model: selectedProvider.model,
                  messages: [
                    {
                      role: "system",
                      content:
                        "Extract a complete MIVES assessment input from user messages only. Return JSON with exactly input and missingFields. input must be null unless every requirement/criterion/indicator, weight, unit, value-function direction and shape, bounds, required C/K/P parameters, at least two alternatives, and each alternative's value for every indicator are explicitly provided by the user. Never invent, calculate, infer, normalize, or source a value. Include a numeric value only if that exact number appears in a user message. Use an empty missingFields array only when input is complete. For nonlinear functions, C, K, and P are required. For linear functions, omit C, K, and P. Structure the criteria as direct indicators or subcriteria, not both.",
                    },
                    { role: "user", content: userContext },
                  ],
                  temperature: 0,
                  response_format: { type: "json_object" },
                });
              const extractionText =
                extractionResponse.choices[0]?.message?.content;
              let extracted:
                | ReturnType<
                    typeof UserMivesAssessmentExtractionSchema.safeParse
                  >
                | null = null;
              if (extractionText) {
                try {
                  extracted = UserMivesAssessmentExtractionSchema.safeParse(
                    JSON.parse(extractionText)
                  );
                } catch {
                  extracted = null;
                }
              }

              if (!extracted?.success || !extracted.data.input) {
                const missing =
                  extracted?.success && extracted.data.missingFields.length
                    ? extracted.data.missingFields
                    : [
                        "all alternatives and their indicator values",
                        "indicator units and value-function direction/shape",
                        "bounds and all required weights and curve parameters",
                      ];
                sendEvent({
                  type: "text_delta",
                  delta: `I can calculate a complete user-supplied MIVES assessment without research, but no score was produced because these inputs are missing or could not be validated: ${missing.join("; ")}. Please provide them explicitly; I will not estimate.`,
                });
                sendEvent({ type: "done" });
                controller.close();
                return;
              }

              const assessmentInput = extracted.data.input;
              const missingFields = [
                ...extracted.data.missingFields,
                ...getMissingUserMivesAssessmentInputs(assessmentInput),
              ];
              if (
                missingFields.length > 0 ||
                !userMivesNumbersAreExplicit(assessmentInput, userContext) ||
                !userMivesLabelsAreExplicit(assessmentInput, userContext)
              ) {
                sendEvent({
                  type: "text_delta",
                  delta: `I can calculate this assessment without research, but no score was produced because some required inputs are missing or could not be matched exactly to your messages${missingFields.length ? `: ${missingFields.join("; ")}` : "."} Please restate the missing values explicitly; I will not estimate.`,
                });
                sendEvent({ type: "done" });
                controller.close();
                return;
              }

              sendEvent({
                type: "text_delta",
                delta: renderUserMivesAssessment(assessmentInput),
              });
              sendEvent({ type: "done" });
              controller.close();
              return;
            }

            const selectedMivesTopicChoice =
              clarificationContext?.kind === "mives-topic"
                ? getMivesTopicChoice(lastUserMessage.content)
                : undefined;
            if (
              clarificationContext?.kind === "mives-topic" &&
              selectedMivesTopicChoice
            ) {
              const clarification = createMivesTopicClarification(
                clarificationContext.originalRequest,
                selectedMivesTopicChoice
              );
              emitClarification(
                clarification.prompt,
                clarification.context
              );
              sendEvent({
                type: "text_delta",
                delta: "I’ll use that to continue the existing assessment.",
              });
              sendEvent({ type: "done" });
              controller.close();
              return;
            }

            const choseOtherMivesLocation =
              clarificationContext?.kind === "mives-geography" &&
              /^other(?:\s+location)?$/i.test(lastUserMessage.content.trim());
            if (choseOtherMivesLocation) {
              const prompt: ClarificationPrompt = {
                question: "Which country or region should I use?",
                options: [
                  {
                    label: "Global average",
                    value: "Global average",
                  },
                  {
                    label: "Other",
                    value: "Other",
                  },
                ],
              };
              emitClarification(prompt, clarificationContext);
              sendEvent({
                type: "text_delta",
                delta: "I’ll use your location to continue the existing assessment.",
              });
              sendEvent({ type: "done" });
              controller.close();
              return;
            }

            if (
              enableWebResearch &&
              isMivesAssessmentTask(mivesPrompt) &&
              !hasMivesComparison(mivesPrompt)
            ) {
              const clarification = createMivesTopicClarification(
                mivesPrompt.slice(0, 8000)
              );
              emitClarification(
                clarification.prompt,
                clarification.context
              );
              sendEvent({
                type: "text_delta",
                delta:
                  "I need the product or alternatives to assess before searching for evidence.",
              });
              sendEvent({ type: "done" });
              controller.close();
              return;
            }

            if (
              enableWebResearch &&
              isMivesAssessmentTask(mivesPrompt) &&
              !hasMivesGeography(mivesPrompt)
            ) {
              const clarification = createMivesGeographyClarification(
                mivesPrompt.slice(0, 8000)
              );
              emitClarification(
                clarification.prompt,
                clarification.context
              );
              sendEvent({
                type: "text_delta",
                delta:
                  "Geography can materially affect the available lifecycle data and comparisons.",
              });
              sendEvent({ type: "done" });
              controller.close();
              return;
            }

            if (!enableWebResearch) {
              throw new Error(
                "MIVES assessment requires web research. Enable research and retry; no score was produced."
              );
            }

            sendEvent({
              type: "research_status",
              step: "searching",
              label: "Planning multi-catalog search",
              detail:
                "Identifying comparison indicators and searches for papers, reports, EPDs, LCA databases, and datasets...",
            });

            const client = createProviderClient(provider, providerKey);
            const planResponse = await client.chat.completions.create({
              model: selectedProvider.model,
              messages: [
                {
                  role: "system",
                  content:
                    "You are a research search planner. Return only valid JSON. Do not provide findings, facts, citations, or numbers from memory.",
                },
                {
                  role: "user",
                  content: createMivesSearchPlanPrompt(mivesPrompt),
                },
              ],
              temperature: 0,
              response_format: { type: "json_object" },
            });
            const planText = planResponse.choices[0]?.message?.content;
            if (typeof planText !== "string" || !planText.trim()) {
              throw new Error("The research model returned no search plan.");
            }
            const plan = parseMivesSearchPlan(planText);
            const queries = createMivesSearchQueries(mivesPrompt, plan);

            for (const query of queries) {
              sendEvent({
                type: "research_status",
                step: "searching",
                label: "Searching research catalogs",
                detail: "Searching scholarly works, open repositories, technical reports, and dataset registries...",
                query,
              });
            }
            const searchResult = await searchResearchSources(
              queries,
              12,
              lastUserMessage.content
            );
            if (searchResult.failures.length > 0) {
              sendEvent({
                type: "research_status",
                step: "searching",
                label: "Catalog availability",
                detail: `Some catalogs were unavailable; continuing with returned results. ${searchResult.failures.slice(0, 3).join("; ")}`,
              });
            }
            if (searchResult.filteredOut > 0) {
              sendEvent({
                type: "research_status",
                step: "searching",
                label: "Relevance screening",
                detail: `Excluded ${searchResult.filteredOut} catalog record(s) that did not match the requested product and comparison topic.`,
              });
            }
            if (searchResult.sources.length === 0) {
              throw new Error(
                "Web research could not be verified: the available research catalogs returned no records relevant to the requested product and comparison."
              );
            }

            sendEvent({
              type: "research_status",
              step: "reading",
              label: "Retrieving open full text and PDFs",
              detail: `Checking ${searchResult.sources.length} discovered records. Openly licensed full text is preferred; restricted and abstract-only records are not treated as full papers.`,
            });
            const retrievedSources = await retrieveResearchSources(
              searchResult.sources
            );
            for (const source of retrievedSources) {
              sendEvent({
                type: "research_source",
                source: {
                  title: source.title,
                  url: source.url,
                  discoverySource: source.discoverySource || "Unknown catalog",
                  status: source.accessStatus || "abstract-only",
                  format: source.accessFormat,
                  pageCount: source.pageCount,
                  tableCount: source.tables?.length ?? 0,
                  note: getSourceAccessSummary(source),
                },
              });
            }
            const sources = retrievedSources
              .sort(
                (a, b) =>
                  Number(b.accessStatus === "full-text") -
                  Number(a.accessStatus === "full-text")
              )
              .slice(0, 8)
              .map((source, index) => ({ ...source, id: index + 1 }));
            const fullTextCount = sources.filter(
              (source) => source.accessStatus === "full-text"
            ).length;
            const tableCount = sources.reduce(
              (total, source) => total + (source.tables?.length ?? 0),
              0
            );
            sendEvent({
              type: "research_status",
              step: "reading",
              label: "Source access results",
              detail: `Selected ${sources.length} sources for evidence extraction: ${fullTextCount} full-text sources and ${tableCount} extracted table(s). Abstract-only records remain clearly marked.`,
            });

            const response = await client.chat.completions.create({
              model: selectedProvider.model,
              messages: [
                {
                  role: "system",
                  content:
                    "You extract source evidence only from the provided retrieved text. Do not use model memory, infer missing metadata, normalize units, or invent source details. Return valid JSON only.",
                },
                {
                  role: "user",
                  content: createMivesResearchPrompt(
                    mivesPrompt,
                    sources
                  ),
                },
              ],
              temperature: 0,
              response_format: { type: "json_object" },
            });
            const researchJson = response.choices[0]?.message?.content;
            if (typeof researchJson !== "string" || !researchJson.trim()) {
              throw new Error(
                "MIVES evidence extraction could not be completed because the model returned no structured data."
              );
            }

            sendEvent({
              type: "research_status",
              step: "analyzing",
              label: "Validating evidence and calculating MIVES",
              detail:
                "Checking extracted values against source text, table locations, units, study context, geography, alternative coverage, and conflicts before calculation...",
            });
            const assessment = buildMivesAssessment(researchJson, sources);
            for (const citation of assessment.citations) {
              sendEvent({ type: "citation", citation });
            }
            for (const finding of assessment.evidenceFindings) {
              sendEvent({ type: "research_evidence", evidence: finding });
            }
            sendEvent({
              type: "research_status",
              step: "preparing",
              label: "Preparing MIVES assessment",
              detail: "Rendering the deterministic score, evidence, assumptions, and gaps.",
              isComplete: true,
            });
            sendEvent({ type: "text_delta", delta: assessment.content });
            await emitStructuredFollowUps(
              client,
              selectedProvider.model,
              assessment.content
            );
            sendEvent({ type: "done" });
            controller.close();
            return;
          }

          if (fleetCalculationRequest) {
            const client = createProviderClient(provider, providerKey);
            const extractionResponse = await client.chat.completions.create({
              model: selectedProvider.model,
              messages: [
                {
                  role: "system",
                  content:
                    "Extract only values explicitly supplied in the conversation. Return a JSON object with exactly these fields: vehicles, kmPerVehicle, kmPerLitre, emissionFactor, emissionFactorUnit. Use numbers for numeric values and null for each missing field. Convert a supplied rate such as 1 litre per 15 km to kmPerLitre: 15. Do not calculate distance, fuel use, or emissions. Copy the emission-factor unit as stated; do not infer one.",
                },
                {
                  role: "user",
                  content: JSON.stringify(recentMessages),
                },
              ],
              temperature: 0,
              response_format: { type: "json_object" },
            });
            const extractionText =
              extractionResponse.choices[0]?.message?.content;
            if (typeof extractionText !== "string" || !extractionText.trim()) {
              throw new Error("The emissions input extractor returned no JSON.");
            }
            const extracted = parseValidatedModelJson(
              extractionText,
              FleetEmissionExtractionSchema,
              "Emissions input extraction"
            );

            const missingFields = [
              ["number of vehicles", extracted.vehicles],
              ["annual kilometres per vehicle", extracted.kmPerVehicle],
              ["kilometres per litre", extracted.kmPerLitre],
              ["emission factor", extracted.emissionFactor],
              ["emission-factor unit", extracted.emissionFactorUnit],
            ]
              .filter(([, value]) => value === null)
              .map(([label]) => label);
            if (missingFields.length > 0) {
              traceEmissions({
                branch: "scope1-missing-inputs",
                extractedInputs: extracted,
                resolverResult: { status: "not-applicable" },
              });
              sendEvent({
                type: "text_delta",
                delta: `To calculate annual Scope 1 emissions, please provide: ${missingFields.join(", ")}.`,
              });
              sendEvent({ type: "done" });
              controller.close();
              return;
            }

            const {
              vehicles,
              kmPerVehicle,
              kmPerLitre,
              emissionFactor,
              emissionFactorUnit,
            } = extracted;
            if (
              vehicles === null ||
              kmPerVehicle === null ||
              kmPerLitre === null ||
              emissionFactor === null ||
              emissionFactorUnit === null
            ) {
              throw new Error("Required emissions inputs are missing.");
            }
            const calculation = calculateFleetDieselScope1({
              vehicles,
              kmPerVehicle,
              kmPerLitre,
              emissionFactor,
              emissionFactorUnit,
            });

            const answer = [
              `**User-provided inputs:** ${formatNumber(vehicles)} vehicles; ${formatNumber(kmPerVehicle, 6)} km per vehicle annually; ${formatNumber(kmPerLitre, 6)} km per litre; ${formatNumber(emissionFactor, 6)} ${emissionFactorUnit}.`,
              "",
              "**Code-calculated steps:**",
              "",
              `- Annual distance: ${formatNumber(vehicles)} vehicles x ${formatNumber(kmPerVehicle, 6)} km/vehicle = ${formatNumber(calculation.annualDistanceKm, 6)} km`,
              `- Annual diesel: ${formatNumber(calculation.annualDistanceKm, 6)} km / ${formatNumber(kmPerLitre, 6)} km/litre = ${formatNumber(calculation.annualFuelLitres, 6)} litres`,
              `- Annual Scope 1 emissions: ${formatNumber(calculation.annualFuelLitres, 6)} litres x ${formatNumber(emissionFactor, 6)} ${emissionFactorUnit} = **${formatNumber(calculation.annualEmissionsKgCO2e, 2)} kg CO2e (${formatNumber(calculation.annualEmissionsTonnesCO2e, 2)} t CO2e)**`,
              "",
              "The result is calculated from the user-provided activity data and emission factor.",
            ].join("\n");
            const validation = validateNumericProvenance(answer, [
              ...recentMessages.map((message) => message.content),
              `${calculation.annualDistanceKm} ${calculation.annualFuelLitres} ${calculation.annualEmissionsKgCO2e} ${calculation.annualEmissionsTonnesCO2e}`,
            ]);
            traceEmissions({
              branch: validation.valid
                ? "scope1-deterministic"
                : "scope1-provenance-block",
              extractedInputs: extracted,
              resolverResult: { status: "user-provided-factor" },
              validation,
            });
            if (validation.valid) {
              sendEvent({ type: "text_delta", delta: answer });
              await emitStructuredFollowUps(client, selectedProvider.model, answer);
            } else {
              sendEvent({
                type: "text_delta",
                delta: "I could not validate every number in the calculation against the conversation, so I did not produce a result. Please restate the activity data and emission factor.",
              });
            }
            sendEvent({ type: "done" });
            controller.close();
            return;
          }

          if (provider === "openrouter" || provider === "groq") {
            let sources: WebSource[] = [];
            let researchFallback = false;
            if (performWebResearch) {
              sendEvent({
                type: "research_status",
                step: "searching",
                label: "Searching research catalogs",
                detail:
                  "Checking Crossref, Europe PMC, OpenAlex, OpenAIRE, and DataCite.",
                query: lastUserMessage.content.slice(0, 80),
              });
              try {
                const searchResult = await searchResearchSources(
                  buildGeneralResearchQueries(lastUserMessage.content),
                  8,
                  lastUserMessage.content
                );
                sendEvent({
                  type: "research_status",
                  step: "reading",
                  label: "Accessing research sources",
                  detail: `Found ${searchResult.sources.length} candidate records; checking accessible source text.`,
                });
                const retrievedSources = await retrieveResearchSources(
                  searchResult.sources
                );
                for (const source of retrievedSources) {
                  sendEvent({
                    type: "research_source",
                    source: {
                      title: source.title,
                      url: source.url,
                      discoverySource:
                        source.discoverySource || source.source,
                      status: source.accessStatus || "failed",
                      format: source.accessFormat,
                      pageCount: source.pageCount,
                      tableCount: source.tables?.length,
                      note: getSourceAccessSummary(source),
                    },
                  });
                }
                sources = retrievedSources.filter(
                  (source) =>
                    Boolean(source.retrievedText?.trim()) &&
                    source.accessStatus !== "restricted" &&
                    source.accessStatus !== "metadata-only"
                );
              } catch {
                console.warn(
                  "Research catalogs unavailable; general-knowledge fallback will be used."
                );
              }
              researchFallback = sources.length === 0;
              if (researchFallback) {
                sendEvent({
                  type: "research_status",
                  step: "preparing",
                  label: "Research could not be verified",
                  detail:
                    "No usable source text was available; providing clearly labelled general knowledge instead.",
                  isComplete: true,
                });
              }
            }

            const sourceContext = sources.length
              ? `\n\nRETRIEVED RESEARCH SOURCES (use only the text below as evidence; cite using the matching [id]):\n${sources
                  .map(
                    (source) =>
                      `[${source.id}] ${source.title}\nPublisher/source: ${source.source} (${source.year})\nURL: ${source.url}\nAccess: ${getSourceAccessSummary(source)}\nRetrieved text:\n${source.retrievedText?.slice(0, 3500) || ""}`
                  )
                  .join("\n\n")}\n\nDo not claim to have read a full paper unless its access status says full-text. Abstract-only sources support only claims in the abstract. If retrieved text does not support a claim, omit it or say evidence is insufficient. For a comparison, inspect all supplied sources and look for evidence about each named geography or alternative. Do not describe a named geography or comparison alternative unless retrieved text contains evidence about it. If only one side of a comparison has evidence, summarize only that side and state the other side is unverified; do not fill gaps from memory or assumptions.`
              : "";
            const fallbackInstructions = researchFallback
              ? "\n\nNo usable research evidence supports a verified answer. The application adds a general-knowledge disclosure, so do not add another disclosure heading. Do not cite anything or give unsupported numerical sustainability values. For a numerical question, explain that the value could not be verified and identify the evidence or inputs needed."
              : "";
            const providerInstructions = `${customInstructions}${sourceContext}${fallbackInstructions}`;
            const client = createProviderClient(provider, providerKey);
            const chatMessages: ChatCompletionMessageParam[] = [
              { role: "system", content: providerInstructions },
              ...recentMessages,
            ];
            const response = await client.chat.completions.create({
              model: selectedProvider.model,
              messages: chatMessages,
              temperature: 0.3,
              stream: true,
            });

            let answer = "";
            for await (const chunk of response) {
              const delta = chunk.choices[0]?.delta?.content;
              if (typeof delta !== "string" || !delta) continue;
              answer += delta;
              if (!performWebResearch) {
                sendEvent({ type: "text_delta", delta });
              }
            }

            if (performWebResearch && !researchFallback) {
              const citedSources = getCitedSources(answer, sources);
              sendEvent({
                type: "research_status",
                step: "analyzing",
                label: "Validating citations",
                detail: `The response cites ${citedSources.length} retrieved sources.`,
                isComplete: true,
              });
              for (const source of citedSources) {
                sendEvent({ type: "citation", citation: source });
              }
              sendEvent({ type: "text_delta", delta: answer });
            } else if (researchFallback) {
              const generalAnswer = removeUnverifiedReferences(answer).trim();
              sendEvent({
                type: "text_delta",
                delta:
                  "**General knowledge (not web-verified):** I could not verify usable research evidence for this request, so any background information below is not a sourced research finding.\n\n",
              });
              sendEvent({ type: "text_delta", delta: generalAnswer });
              answer = generalAnswer;
            }

            await emitStructuredFollowUps(
              client,
              selectedProvider.model,
              answer,
              topicSuggestions
            );
            sendEvent({ type: "done" });
            controller.close();
            return;
          }

          const client = createProviderClient(provider, providerKey);
          const openAIInstructions = performWebResearch
            ? `${customInstructions}\n\nUse the web search tool. Ground factual claims in sources actually opened or cited by that tool. Do not invent citation markers; the application will link returned source citations to the relevant text.`
            : customInstructions;
          const responseStream = await client.responses.create({
            model: selectedProvider.model,
            input: recentMessages,
            instructions: openAIInstructions,
            tools: performWebResearch ? [{ type: "web_search_preview" }] : undefined,
            include: performWebResearch
              ? ["web_search_call.action.sources"]
              : undefined,
            stream: true,
            max_tool_calls: 5,
          });

          let answer = "";
          let responseCompleted = false;
          let webSearchCompleted = false;
          const annotations: OpenAIWebAnnotation[] = [];
          const sourceDetails = new Map<
            string,
            { title?: string; snippet?: string }
          >();

          for await (const event of responseStream) {
            const eventData = event as unknown as {
              type?: string;
              delta?: unknown;
              annotation?: Partial<OpenAIWebAnnotation> & { type?: string };
              item?: {
                type?: string;
                action?: { sources?: unknown };
              };
            };
            const eventType = eventData.type;

            if (eventType === "response.web_search_call.searching") {
              sendEvent({
                type: "research_status",
                step: "searching",
                label: "Searching web sources",
                detail: "Searching for relevant sustainability evidence...",
              });
            } else if (eventType === "response.web_search_call.in_progress") {
              sendEvent({
                type: "research_status",
                step: "reading",
                label: "Reading web sources",
                detail: "Reviewing source material returned by web search...",
              });
            } else if (eventType === "response.web_search_call.completed") {
              webSearchCompleted = true;
              sendEvent({
                type: "research_status",
                step: "analyzing",
                label: "Analyzing evidence",
                detail: "Matching cited claims to the sources returned by web search...",
              });
            }

            if (eventType === "response.output_item.done") {
              const item = eventData.item;
              const sources = item?.action?.sources;
              if (item?.type === "web_search_call" && Array.isArray(sources)) {
                for (const source of sources) {
                  if (!source || typeof source !== "object") continue;
                  const sourceRecord = source as Record<string, unknown>;
                  const sourceUrl =
                    typeof sourceRecord.url === "string"
                      ? sourceRecord.url
                      : "";
                  const url = sourceUrl ? parseWebUrl(sourceUrl) : null;
                  if (url) {
                    sourceDetails.set(url.href, {
                      title:
                        typeof sourceRecord.title === "string"
                          ? sourceRecord.title
                          : undefined,
                      snippet:
                        typeof sourceRecord.snippet === "string"
                          ? sourceRecord.snippet
                          : undefined,
                    });
                  }
                }
              }
            }

            if (eventType === "response.output_text.annotation.added") {
              const annotation = eventData.annotation;
              if (
                annotation?.type === "url_citation" &&
                typeof annotation.url === "string" &&
                typeof annotation.start_index === "number" &&
                typeof annotation.end_index === "number"
              ) {
                annotations.push({
                  start_index: annotation.start_index,
                  end_index: annotation.end_index,
                  title:
                    typeof annotation.title === "string"
                      ? annotation.title
                      : undefined,
                  url: annotation.url,
                });
              }
            }

            if (eventType === "response.output_text.delta") {
              const delta = eventData.delta;
              if (typeof delta === "string") {
                answer += delta;
                if (!performWebResearch) sendEvent({ type: "text_delta", delta });
              }
            }

            if (eventType === "response.failed") {
              throw new Error("The AI provider could not complete the response.");
            }
            if (eventType === "response.completed") {
              responseCompleted = true;
            }
          }

          if (!responseCompleted) {
            throw new Error("The AI provider ended the response unexpectedly.");
          }

          if (performWebResearch) {
            if (!webSearchCompleted) {
              throw new Error(
                "Web research could not be verified: the web search did not complete."
              );
            }
            const cited = citeOpenAIAnnotations(answer, annotations, sourceDetails);
            if (cited.citations.length === 0) {
              throw new Error(
                "Web research could not be verified: the response contained no citations from web search."
              );
            }
            sendEvent({
              type: "research_status",
              step: "preparing",
              label: "Preparing cited response",
              detail: "Linking cited claims to the sources actually used...",
              isComplete: true,
            });
            for (const citation of cited.citations) {
              sendEvent({ type: "citation", citation });
            }
            sendEvent({ type: "text_delta", delta: cited.answer });
          }

          await emitStructuredFollowUps(
            client,
            selectedProvider.model,
            answer,
            topicSuggestions
          );
          sendEvent({ type: "done" });
          controller.close();
        } catch (error) {
          const rawMessage =
            error instanceof Error ? error.message : "The request failed.";
          if (isEmissionsRequest && !emissionsTraceWritten) {
            console.info(
              "[emissions-trace]",
              JSON.stringify({
                intent: emissionsIntentForTrace?.intent,
                intentSource: intentSourceForTrace,
                branch: "emissions-request-error",
                extractedInputs: {
                  electricity: extractElectricity(lastUserMessage.content),
                  region: extractRegion(
                    lastUserMessage.content,
                    emissionsIntentForTrace?.region
                  ),
                  reportingYear: extractReportingYear(lastUserMessage.content),
                },
                resolverResult: { status: "request-failed" },
              })
            );
          }
          if (
            performWebResearch &&
            !mivesRequest &&
            !isEmissionsRequest &&
            providerKey
          ) {
            try {
              const fallbackAnswer = removeUnverifiedReferences(
                await generateGeneralKnowledgeFallback(
                  provider,
                  providerKey,
                  selectedProvider.model,
                  recentMessages
                )
              ).trim();
              sendEvent({
                type: "research_status",
                step: "preparing",
                label: "Research could not be verified",
                detail:
                  "No verified citations will be shown; the response is general knowledge.",
                isComplete: true,
              });
              sendEvent({
                type: "text_delta",
                delta:
                  "**General knowledge (not web-verified):** I could not verify usable research evidence for this request. The background below is not a sourced research finding.\n\n",
              });
              sendEvent({ type: "text_delta", delta: fallbackAnswer });
              const fallbackClient = createProviderClient(provider, providerKey);
              await emitStructuredFollowUps(
                fallbackClient,
                selectedProvider.model,
                fallbackAnswer,
                topicSuggestions
              );
              sendEvent({ type: "done" });
              controller.close();
              return;
            } catch {
              console.error("Chat research fallback failed", provider);
              sendEvent({
                type: "error",
                message:
                  "I couldn't verify research sources or generate a general-knowledge fallback. Please retry.",
              });
              controller.close();
              return;
            }
          }
          const backendResearchFailure =
            /^(?:Web research could not be verified|All research catalogs failed|Crossref|Europe PMC|OpenAlex|OpenAIRE|DataCite)/i.test(
              rawMessage
            );
          const message = mivesRequest
            ? backendResearchFailure
              ? "I couldn't access verifiable research sources to complete this MIVES assessment. No assessment score was produced."
              : `${rawMessage}${/no assessment score|no score/i.test(rawMessage) ? "" : " No assessment score was produced."}`
            : isEmissionsRequest
              ? "The emissions calculation could not be validated or completed. No result was produced; please check the inputs and try again."
              : performWebResearch
                ? "I couldn't verify research sources and the AI provider could not complete the response. No research-based answer was generated."
                : "The AI provider could not complete the response. Please retry.";
          console.error("Chat API streaming failed", provider);
          sendEvent({ type: "error", message });
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch {
    console.error("Chat API request failed.");
    return NextResponse.json(
      {
        error: "INTERNAL_SERVER_ERROR",
        message: "Failed to process chat request.",
      },
      { status: 500 }
    );
  }
}
