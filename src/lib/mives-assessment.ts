import {
  AlternativeData,
  CurveShape,
  executeMivesScore,
  IndicatorDirection,
  MivesCriterion,
  MivesSubcriterion,
} from "./mives";
import { ExtractedResearchTable, WebSource } from "./search";
import { Citation, ResearchEvidenceEvent } from "../types/chat";
import type { ClarificationPrompt, PendingClarification } from "../types/chat";

export function createMivesGeographyClarification(
  originalRequest: string
): { prompt: ClarificationPrompt; context: PendingClarification } {
  return {
    prompt: {
      question: "Which region should the research focus on?",
      options: [
        { label: "India", value: "India" },
        { label: "Global average", value: "Global average" },
        { label: "Other location", value: "Other location" },
      ],
    },
    context: {
      kind: "mives-geography",
      originalRequest,
    },
  };
}

export function createMivesTopicClarification(
  originalRequest: string,
  selectedOption?: "alternatives" | "single-baseline" | "other"
): { prompt: ClarificationPrompt; context: PendingClarification } {
  const question = selectedOption
    ? selectedOption === "alternatives"
      ? "Which two alternatives should I compare?"
      : selectedOption === "single-baseline"
        ? "Which product should I assess, and what baseline should I compare it with?"
        : "What should I assess or compare?"
    : "What should I assess or compare?";

  return {
    prompt: {
      question,
      options: selectedOption
        ? []
        : [
            { label: "I'll name two alternatives", value: "alternatives" },
            {
              label: "Assess one product against a baseline",
              value: "single-baseline",
            },
            { label: "Other", value: "other" },
          ],
    },
    context: {
      kind: "mives-topic",
      originalRequest,
      ...(selectedOption ? { selectedOption } : {}),
    },
  };
}

interface ProposedIndicator {
  id: string;
  name: string;
  unit: string;
  direction: IndicatorDirection;
  whyItMatters: string;
}

interface ProposedCriterion {
  id: string;
  name: string;
  indicators: ProposedIndicator[];
}

interface ProposedRequirement {
  id: string;
  name: string;
  criteria: ProposedCriterion[];
}

interface ResearchObservation {
  alternative: string;
  indicatorId: string;
  value: number;
  unit: string;
  sourceUrl: string;
  quote: string;
  evidenceKind: "table" | "text";
  context: string;
  reportedFunctionalUnit: string;
  reportedSystemBoundary: string;
  reportedGeography: string;
  conditions: string;
  pageNumber?: number;
  tableTitle?: string;
  tableHeaders: string[];
}

interface MivesResearchData {
  title: string;
  functionalUnit: string;
  systemBoundary: string;
  geography: string;
  alternatives: string[];
  requirements: ProposedRequirement[];
  observations: ResearchObservation[];
  missingInformation: string[];
  assumptions: string[];
}

export interface MivesAssessmentResult {
  content: string;
  citations: Citation[];
  evidenceFindings: ResearchEvidenceEvent[];
}

export interface MivesSearchPlan {
  queries: string[];
  indicators: string[];
}

export function isMivesAssessmentRequest(query: string): boolean {
  return (
    /\bmives\b/i.test(query) ||
    /\bsustainability\s+(?:score|assessment|ranking)\b/i.test(query)
  );
}

const MAX_REQUIREMENTS = 5;
const MAX_CRITERIA_PER_REQUIREMENT = 5;
const MAX_INDICATORS = 12;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredString(
  value: unknown,
  field: string,
  maximumLength = 500
): string {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.length > maximumLength
  ) {
    throw new Error(`MIVES research returned an invalid ${field}.`);
  }
  return value.trim();
}

function parseMivesResearchData(raw: string): MivesResearchData {
  const json = raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "");
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error(
      "MIVES assessment could not be completed because the research result was not valid JSON."
    );
  }
  if (!isRecord(value)) {
    throw new Error("MIVES research returned an invalid assessment object.");
  }

  const alternatives = value.alternatives;
  if (
    !Array.isArray(alternatives) ||
    alternatives.length < 2 ||
    alternatives.length > 4
  ) {
    throw new Error("MIVES research must define between two and four alternatives.");
  }
  const parsedAlternatives = alternatives.map((alternative, index) =>
    requiredString(alternative, `alternative ${index + 1}`, 100)
  );
  if (new Set(parsedAlternatives.map((name) => name.toLowerCase())).size !== parsedAlternatives.length) {
    throw new Error("MIVES alternative names must be unique.");
  }

  if (!Array.isArray(value.requirements) || value.requirements.length === 0) {
    throw new Error("MIVES research did not define a requirements hierarchy.");
  }
  if (value.requirements.length > MAX_REQUIREMENTS) {
    throw new Error("MIVES research defined too many requirements.");
  }

  let indicatorCount = 0;
  const seenIds = new Set<string>();
  const requirements = value.requirements.map((requirement, requirementIndex) => {
    if (!isRecord(requirement) || !Array.isArray(requirement.criteria)) {
      throw new Error(`MIVES requirement ${requirementIndex + 1} is invalid.`);
    }
    if (
      requirement.criteria.length === 0 ||
      requirement.criteria.length > MAX_CRITERIA_PER_REQUIREMENT
    ) {
      throw new Error(`MIVES requirement ${requirementIndex + 1} has an invalid criteria list.`);
    }
    const criteria = requirement.criteria.map((criterion, criterionIndex) => {
      if (!isRecord(criterion) || !Array.isArray(criterion.indicators)) {
        throw new Error(`MIVES criterion ${criterionIndex + 1} is invalid.`);
      }
      if (criterion.indicators.length === 0) {
        throw new Error(`MIVES criterion ${criterionIndex + 1} has no indicators.`);
      }
      const indicators = criterion.indicators.map((indicator, indicatorIndex) => {
        if (!isRecord(indicator)) {
          throw new Error(`MIVES indicator ${indicatorIndex + 1} is invalid.`);
        }
        indicatorCount += 1;
        const id = requiredString(indicator.id, "indicator ID", 80);
        if (seenIds.has(id)) {
          throw new Error(`MIVES indicator IDs must be unique: "${id}".`);
        }
        seenIds.add(id);
        const direction = indicator.direction;
        if (direction !== "increasing" && direction !== "decreasing") {
          throw new Error(`MIVES indicator "${id}" has an invalid direction.`);
        }
        return {
          id,
          name: requiredString(indicator.name, `indicator ${id} name`, 120),
          unit: requiredString(indicator.unit, `indicator ${id} unit`, 80),
          direction: direction as IndicatorDirection,
          whyItMatters: requiredString(
            indicator.whyItMatters,
            `indicator ${id} rationale`,
            300
          ),
        };
      });
      return {
        id: requiredString(criterion.id, "criterion ID", 80),
        name: requiredString(criterion.name, "criterion name", 120),
        indicators,
      };
    });
    return {
      id: requiredString(requirement.id, "requirement ID", 80),
      name: requiredString(requirement.name, "requirement name", 120),
      criteria,
    };
  });
  if (indicatorCount > MAX_INDICATORS) {
    throw new Error("MIVES research defined too many indicators.");
  }

  if (!Array.isArray(value.observations)) {
    throw new Error("MIVES research returned an invalid evidence list.");
  }
  const observations = value.observations.map((observation, index) => {
    if (!isRecord(observation) || typeof observation.value !== "number") {
      throw new Error(`MIVES evidence record ${index + 1} is invalid.`);
    }
    if (!Number.isFinite(observation.value)) {
      throw new Error(`MIVES evidence record ${index + 1} has a non-finite value.`);
    }
    return {
      alternative: requiredString(observation.alternative, "evidence alternative", 100),
      indicatorId: requiredString(observation.indicatorId, "evidence indicator ID", 80),
      value: observation.value,
      unit: requiredString(observation.unit, "evidence unit", 80),
      sourceUrl: requiredString(observation.sourceUrl, "evidence source URL", 2000),
      quote: requiredString(observation.quote, "verbatim evidence quote", 800),
      evidenceKind:
        observation.evidenceKind === "table" || observation.evidenceKind === "text"
          ? (observation.evidenceKind as ResearchObservation["evidenceKind"])
          : (() => {
              throw new Error(`MIVES evidence record ${index + 1} has an invalid evidence kind.`);
            })(),
      context: requiredString(observation.context, "surrounding source context", 1000),
      reportedFunctionalUnit: requiredString(
        observation.reportedFunctionalUnit,
        "reported study functional unit",
        300
      ),
      reportedSystemBoundary: requiredString(
        observation.reportedSystemBoundary,
        "reported study boundary",
        300
      ),
      reportedGeography: requiredString(
        observation.reportedGeography,
        "reported study geography",
        160
      ),
      conditions: requiredString(observation.conditions, "study conditions", 300),
      pageNumber:
        observation.pageNumber === null || observation.pageNumber === undefined
          ? undefined
          : typeof observation.pageNumber === "number" &&
              Number.isInteger(observation.pageNumber) &&
              observation.pageNumber > 0
            ? observation.pageNumber
            : (() => {
                throw new Error(`MIVES evidence record ${index + 1} has an invalid page number.`);
              })(),
      tableTitle:
        observation.tableTitle === null || observation.tableTitle === undefined
          ? undefined
          : requiredString(observation.tableTitle, "source table title", 300),
      tableHeaders:
        Array.isArray(observation.tableHeaders)
          ? observation.tableHeaders.map((header, headerIndex) =>
              requiredString(header, `table header ${headerIndex + 1}`, 160)
            )
          : observation.tableHeaders === null || observation.tableHeaders === undefined
            ? []
          : (() => {
              throw new Error(`MIVES evidence record ${index + 1} has invalid table headers.`);
            })(),
    };
  });

  const parseTextList = (field: unknown, name: string): string[] => {
    if (!Array.isArray(field)) {
      throw new Error(`MIVES research returned an invalid ${name} list.`);
    }
    return field.map((item, index) => requiredString(item, `${name} ${index + 1}`, 300));
  };

  return {
    title: requiredString(value.title, "assessment title", 160),
    functionalUnit: requiredString(value.functionalUnit, "functional unit", 300),
    systemBoundary: requiredString(value.systemBoundary, "system boundary", 300),
    geography: requiredString(value.geography, "assessment geography", 160),
    alternatives: parsedAlternatives,
    requirements,
    observations,
    missingInformation: parseTextList(value.missingInformation, "missing-information"),
    assumptions: parseTextList(value.assumptions, "assumption"),
  };
}

export function createMivesSearchPlanPrompt(userRequest: string): string {
  return `Plan a source search for the user's sustainability comparison. Do not answer the question or provide numerical facts.

User request:
${userRequest}

Return JSON only:
{
  "queries": [string, string, string],
  "indicators": [string, string, string]
}

Search-query requirements:
- Include a comparative research-paper/LCA query, an official report/EPD/LCA-database query, and a dataset or technical-report query.
- Preserve the requested material/product, geography, alternatives, and lifecycle scope.
- Use concise search terms that can be sent to scholarly and open-repository catalogs.
- Indicators should be decision-relevant measurable quantities (for example climate impact, energy, water, cost, health); do not suggest values.
- Do not use prior knowledge to assert findings, sources, factors, or numbers.`;
}

export function parseMivesSearchPlan(raw: string): MivesSearchPlan {
  const json = raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "");
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error("The research model returned an invalid search plan.");
  }
  if (!isRecord(value) || !Array.isArray(value.queries) || !Array.isArray(value.indicators)) {
    throw new Error("The research model returned an invalid search plan.");
  }
  const queries = value.queries.map((item, index) =>
    requiredString(item, `search query ${index + 1}`, 240)
  );
  const indicators = value.indicators.map((item, index) =>
    requiredString(item, `search indicator ${index + 1}`, 120)
  );
  if (queries.length < 2 || queries.length > 6 || indicators.length < 3 || indicators.length > 10) {
    throw new Error("The research model returned an out-of-range search plan.");
  }
  return {
    queries: Array.from(new Set(queries)).slice(0, 6),
    indicators: Array.from(new Set(indicators)).slice(0, 10),
  };
}

function normalizeText(text: string): string {
  return text.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

function normalizeSourceUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return `${url.protocol}//${url.hostname.toLowerCase()}${url.pathname}${url.search}`;
  } catch {
    return "";
  }
}

function valueAppearsInQuote(value: number, quote: string): boolean {
  const normalizedQuote = quote.replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, "");
  const numbers = normalizedQuote.match(/[-+]?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi) ?? [];
  return numbers.some((number) => Number(number) === value);
}

function quoteIsSourceBacked(
  observation: ResearchObservation,
  source: WebSource
): boolean {
  const quote = normalizeText(observation.quote);
  const context = normalizeText(observation.context);
  const canUseSourceText =
    source.accessStatus === "full-text" ||
    (source.accessFormat === "abstract" && Boolean(source.snippet));
  const sourceText = normalizeText(
    canUseSourceText
      ? source.accessStatus === "full-text"
        ? source.retrievedText || source.snippet
        : source.snippet
      : ""
  );
  const evidenceText = `${quote} ${context}`;
  const tableMatches =
    observation.evidenceKind !== "table" ||
    (observation.pageNumber !== undefined &&
      Boolean(observation.tableTitle) &&
      observation.tableHeaders.length > 0 &&
      source.tables?.some(
        (table) =>
          table.pageNumber === observation.pageNumber &&
          normalizeText(table.title).includes(normalizeText(observation.tableTitle || "")) &&
          observation.tableHeaders.every((header) =>
            table.headers.some(
              (sourceHeader) => normalizeText(sourceHeader) === normalizeText(header)
            )
          )
      ) === true);
  return (
    quote.length >= 20 &&
    sourceText.includes(quote) &&
    context.length >= 20 &&
    sourceText.includes(context) &&
    evidenceText.includes(normalizeText(observation.unit)) &&
    evidenceText.includes(normalizeText(observation.reportedFunctionalUnit)) &&
    evidenceText.includes(normalizeText(observation.reportedSystemBoundary)) &&
    evidenceText.includes(normalizeText(observation.reportedGeography)) &&
    evidenceText.includes(normalizeText(observation.conditions)) &&
    valueAppearsInQuote(observation.value, evidenceText) &&
    tableMatches
  );
}

function buildCriteriaTree(
  data: MivesResearchData,
  sourcesByUrl: Map<string, WebSource>,
  missing: string[]
): {
  criteriaTree: MivesCriterion[];
  alternatives: AlternativeData[];
  usedObservations: Array<ResearchObservation & { sourceId: number }>;
  evidenceFindings: ResearchEvidenceEvent[];
} {
  const indicatorNames = new Map(
    data.requirements.flatMap((requirement) =>
      requirement.criteria.flatMap((criterion) =>
        criterion.indicators.map((indicator) => [indicator.id, indicator.name] as const)
      )
    )
  );
  const evidenceFindings: ResearchEvidenceEvent[] = [];
  const validObservations = data.observations.filter((observation) => {
    const source = sourcesByUrl.get(normalizeSourceUrl(observation.sourceUrl));
    const indicatorExists = data.requirements.some((requirement) =>
      requirement.criteria.some((criterion) =>
        criterion.indicators.some((indicator) => indicator.id === observation.indicatorId)
      )
    );
    let reason = "";
    if (!source) reason = "The observation URL was not among the retrieved sources.";
    else if (!data.alternatives.includes(observation.alternative)) {
      reason = "The observation refers to an alternative outside this assessment.";
    } else if (!indicatorExists) {
      reason = "The observation refers to an indicator outside the proposed hierarchy.";
    } else if (
      observation.evidenceKind === "table" &&
      (!observation.pageNumber ||
        !observation.tableTitle ||
        observation.tableHeaders.length === 0)
    ) {
      reason = "Table evidence omitted a verified PDF page, table title, or matching headers.";
    } else if (!quoteIsSourceBacked(observation, source)) {
      reason =
        observation.evidenceKind === "table" && observation.pageNumber === undefined
          ? "Table evidence did not include a verified PDF page number and matching extracted headers."
          : "The quoted value, unit, context, geography, functional unit, or boundary did not match retrieved source text.";
    }
    if (reason) {
      missing.push(
        `Unverified numerical evidence for ${observation.alternative} / ${observation.indicatorId}; it was excluded from scoring. ${reason}`
      );
      evidenceFindings.push({
        indicator: indicatorNames.get(observation.indicatorId) || observation.indicatorId,
        alternative: observation.alternative,
        value: observation.value,
        unit: observation.unit,
        sourceTitle: source?.title || "Unretrieved source",
        sourceUrl: source?.url || "",
        location: observation.tableTitle
          ? `${observation.tableTitle}${observation.pageNumber ? `, PDF page ${observation.pageNumber}` : ""}`
          : observation.pageNumber
            ? `PDF page ${observation.pageNumber}`
            : "Body text",
        status: "rejected",
        reason,
        excerpt: observation.quote.slice(0, 360),
      });
      return false;
    }
    return true;
  });

  const acceptedByIndicator = new Map<string, ResearchObservation[]>();
  for (const observation of validObservations) {
    const observations = acceptedByIndicator.get(observation.indicatorId) ?? [];
    observations.push(observation);
    acceptedByIndicator.set(observation.indicatorId, observations);
  }

  const completeByIndicator = new Map<string, ResearchObservation[]>();
  const acceptedForScoring = new Set<ResearchObservation>();
  const addEvidenceFinding = (
    observation: ResearchObservation,
    status: ResearchEvidenceEvent["status"],
    reason: string,
    indicatorName: string
  ) => {
    const source = sourcesByUrl.get(normalizeSourceUrl(observation.sourceUrl))!;
    evidenceFindings.push({
      indicator: indicatorName,
      alternative: observation.alternative,
      value: observation.value,
      unit: observation.unit,
      sourceTitle: source.title,
      sourceUrl: source.url,
      location: observation.tableTitle
        ? `${observation.tableTitle}${observation.pageNumber ? `, PDF page ${observation.pageNumber}` : ""}`
        : observation.pageNumber
          ? `PDF page ${observation.pageNumber}`
          : "Body text",
      status,
      reason,
      excerpt: observation.quote.slice(0, 360),
    });
  };

  for (const requirement of data.requirements) {
    for (const criterion of requirement.criteria) {
      for (const indicator of criterion.indicators) {
        const observations = acceptedByIndicator.get(indicator.id) ?? [];
        const bySource = new Map<string, ResearchObservation[]>();
        for (const observation of observations) {
          const sourceKey = normalizeSourceUrl(observation.sourceUrl);
          const current = bySource.get(sourceKey) ?? [];
          current.push(observation);
          bySource.set(sourceKey, current);
        }
        const completeComparisons: ResearchObservation[][] = [];
        const rejectedGroups: Array<{
          observations: ResearchObservation[];
          status: "rejected" | "conflict";
          reason: string;
        }> = [];

        for (const sourceObservations of Array.from(bySource.values())) {
          const byAlternative = new Map<string, ResearchObservation[]>();
          for (const observation of sourceObservations) {
            const current = byAlternative.get(observation.alternative) ?? [];
            current.push(observation);
            byAlternative.set(observation.alternative, current);
          }
          const duplicateValueConflict = Array.from(byAlternative.values()).some(
            (group) => new Set(group.map((item) => item.value)).size > 1
          );
          if (duplicateValueConflict) {
            rejectedGroups.push({
              observations: sourceObservations,
              status: "conflict",
              reason:
                "The same source reports conflicting values for an alternative and indicator; no value was selected or averaged.",
            });
            continue;
          }

          const unitSet = new Set(sourceObservations.map((item) => normalizeText(item.unit)));
          const functionalUnitSet = new Set(
            sourceObservations.map((item) => normalizeText(item.reportedFunctionalUnit))
          );
          const boundarySet = new Set(
            sourceObservations.map((item) => normalizeText(item.reportedSystemBoundary))
          );
          const geographySet = new Set(
            sourceObservations.map((item) => normalizeText(item.reportedGeography))
          );
          const conditionsSet = new Set(
            sourceObservations.map((item) => normalizeText(item.conditions))
          );
          const pair = data.alternatives.flatMap((alternative) =>
            byAlternative.get(alternative)?.[0]
              ? [byAlternative.get(alternative)![0]]
              : []
          );
          const complete =
            pair.length === data.alternatives.length &&
            unitSet.size === 1 &&
            unitSet.has(normalizeText(indicator.unit)) &&
            functionalUnitSet.size === 1 &&
            functionalUnitSet.has(normalizeText(data.functionalUnit)) &&
            boundarySet.size === 1 &&
            boundarySet.has(normalizeText(data.systemBoundary)) &&
            geographySet.size === 1 &&
            geographySet.has(normalizeText(data.geography)) &&
            conditionsSet.size === 1;
          if (complete) {
            completeComparisons.push(pair);
          } else {
            rejectedGroups.push({
              observations: sourceObservations,
              status: "rejected",
              reason:
                "This source did not contain a complete comparison under matching units, functional unit, lifecycle boundary, geography, and conditions.",
            });
          }
        }

        const valuesDisagreeAcrossSources = data.alternatives.some((alternative) => {
          const values = completeComparisons.flatMap((pair) =>
            pair
              .filter((item) => item.alternative === alternative)
              .map((item) => item.value)
          );
          return new Set(values).size > 1;
        });

        if (valuesDisagreeAcrossSources) {
          const reason =
            "Comparable complete studies report conflicting values; no source was preferred and no values were averaged.";
          missing.push(`${indicator.name}: ${reason}`);
          for (const comparison of completeComparisons) {
            for (const observation of comparison) {
              addEvidenceFinding(observation, "conflict", reason, indicator.name);
            }
          }
        } else if (completeComparisons.length > 0) {
          completeByIndicator.set(indicator.id, completeComparisons[0]);
          const reason =
            completeComparisons.length > 1
              ? "A complete source-backed comparison was verified; other comparable sources reported matching values."
              : "A complete source-backed comparison was verified; other source records were assessed separately.";
          for (const comparison of completeComparisons) {
            for (const observation of comparison) {
              acceptedForScoring.add(observation);
              addEvidenceFinding(observation, "accepted", reason, indicator.name);
            }
          }
        } else {
          missing.push(
            `${indicator.name}: no single retrieved source provided complete, comparable values for all alternatives.`
          );
        }

        for (const group of rejectedGroups) {
          if (
            valuesDisagreeAcrossSources &&
            group.status === "conflict"
          ) {
            continue;
          }
          for (const observation of group.observations) {
            addEvidenceFinding(
              observation,
              group.status,
              group.reason,
              indicator.name
            );
          }
        }
      }
    }
  }

  const completeRequirements: MivesCriterion[] = [];
  for (const requirement of data.requirements) {
    const completeCriteria: MivesSubcriterion[] = requirement.criteria
      .map((criterion) => {
        const indicators = criterion.indicators
          .filter((indicator) => completeByIndicator.has(indicator.id))
          .map((indicator) => {
            const observations = completeByIndicator.get(indicator.id)!;
            const values = observations.map((item) => item.value);
            return {
              id: indicator.id,
              name: indicator.name,
              unit: indicator.unit,
              direction: indicator.direction,
              xMin: Math.min(...values),
              xMax: Math.max(...values),
              curveShape: "linear" as CurveShape,
              weight: 1 / Math.max(1, criterion.indicators.filter((item) => completeByIndicator.has(item.id)).length),
              source: "Verified retrieved evidence",
              whyItMatters: indicator.whyItMatters,
            };
          });
        return {
          id: criterion.id,
          name: criterion.name,
          weight: 0,
          indicators,
        };
      })
      .filter((criterion) => criterion.indicators.length > 0);

    if (completeCriteria.length > 0) {
      for (const criterion of completeCriteria) {
        criterion.weight = 1 / completeCriteria.length;
      }
      completeRequirements.push({
        id: requirement.id,
        name: requirement.name,
        weight: 1 / data.requirements.filter((item) =>
          item.criteria.some((criterion) =>
            criterion.indicators.some((indicator) => completeByIndicator.has(indicator.id))
          )
        ).length,
        subcriteria: completeCriteria,
      });
    }
  }

  const includedIndicatorIds = new Set(
    completeRequirements.flatMap((requirement) =>
      (requirement.subcriteria ?? []).flatMap((criterion) =>
        criterion.indicators.map((indicator) => indicator.id)
      )
    )
  );
  const alternatives = data.alternatives.map((name) => ({
    name,
    indicatorValues: Object.fromEntries(
      Array.from(includedIndicatorIds).map((indicatorId) => [
        indicatorId,
        completeByIndicator
          .get(indicatorId)!
          .find((item) => item.alternative === name)!.value,
      ])
    ),
  }));
  const usedObservations = validObservations
    .filter(
      (observation) =>
        includedIndicatorIds.has(observation.indicatorId) &&
        acceptedForScoring.has(observation)
    )
    .map((observation) => ({
      ...observation,
      sourceId: sourcesByUrl.get(normalizeSourceUrl(observation.sourceUrl))!.id,
    }));

  return {
    criteriaTree: completeRequirements,
    alternatives,
    usedObservations,
    evidenceFindings,
  };
}

function formatScore(value: number): string {
  return value.toFixed(3);
}

export function createMivesResearchPrompt(
  userRequest: string,
  sources: WebSource[],
  useWebSearch = false
): string {
  const sourceContext = sources
    .map(
      (source) =>
        `[SOURCE ${source.id}] ${source.title}\nPublisher: ${source.source} (${source.year})\nDiscovery catalog: ${source.discoverySource || "unknown"}\nOpen-access retrieval status: ${source.accessStatus || "not checked"}${source.accessFormat ? ` (${source.accessFormat})` : ""}\nURL: ${source.url}\nAccess note: ${source.accessNote || "not recorded"}\nRetrieved source text: ${source.retrievedText || source.snippet}`
    )
    .join("\n\n");
  const searchInstructions = useWebSearch
    ? "Use the available web search tool to search for sources and open the primary source pages. For each observation, return the exact source URL that the tool retrieved."
    : "";

  return `Prepare a context-specific, evidence-only MIVES sustainability assessment from the user's request and the retrieved sources.

User request:
${userRequest}

Retrieved sources:
${sourceContext || (useWebSearch ? "Use the web search tool to retrieve sources." : "No sources were retrieved.")}

${searchInstructions}

Return only one JSON object with exactly these fields:
{
  "title": string,
  "functionalUnit": string,
  "systemBoundary": string,
  "geography": string,
  "alternatives": string[],
  "requirements": [{
    "id": string, "name": string,
    "criteria": [{
      "id": string, "name": string,
      "indicators": [{
        "id": string, "name": string, "unit": string,
        "direction": "increasing" | "decreasing",
        "whyItMatters": string
      }]
    }]
  }],
  "observations": [{
    "alternative": string, "indicatorId": string,
    "value": number, "unit": string, "sourceUrl": string,
    "quote": string, "context": string,
    "evidenceKind": "table" | "text",
    "pageNumber": number | null, "tableTitle": string | null,
    "tableHeaders": string[],
    "reportedFunctionalUnit": string,
    "reportedSystemBoundary": string,
    "reportedGeography": string,
    "conditions": string
  }],
  "missingInformation": string[],
  "assumptions": string[]
}

Rules:
- Build requirements, criteria and indicators for this exact product, geography and lifecycle. Use a cradle-to-grave boundary if the user requests the entire lifecycle. Define one functional unit that can be compared consistently.
- Treat the geography named in the user request as the assessment target and preserve it in the report; distinguish it from the geography of retrieved studies. If the user requested India, do not report the requested geography as unspecified.
- Extract observations only when the exact numeric value and its unit appear in the retrieved text. Each quote and context must be verbatim excerpts copied from that source's retrieved text. Preserve source URL, page, table title, headers, unit, functional unit, geography, lifecycle boundary, and conditions; use null pageNumber only when retrieved HTML/XML has no page pagination.
- For table evidence, set evidenceKind to "table", copy the extracted table title and headers exactly, and use the PDF page number when one exists. For body evidence use evidenceKind "text".
- State study geography only when explicit in the retrieved source. Do not equate global or unspecified evidence with the user's target geography.
- Return multiple source observations for important indicators when sources exist. Do not suppress conflicting values; return them separately so the validator can flag conflicts.
- Do not use catalog metadata, titles, DOI records, or dataset descriptions as measurement evidence. Publisher abstracts and retrieved full text are evidence only for statements and numbers they actually contain. If a PDF/HTML/XML retrieval failed, use only a separately identified publisher abstract, or omit the observation.
- Never invent or estimate measurements, study boundaries, functional units, geography, conditions, indicator bounds, weights, citations or scores.
- Include an observation only if the source identifies which alternative it measures and gives a comparable reported functional unit, lifecycle boundary, geography, and conditions. Use the same unit, study functional unit, boundary, geography, and conditions for all alternatives under an indicator. Do not convert unlike units or mix non-comparable studies.
- If an indicator lacks comparable numeric values for every alternative, omit those values and explain the gap in missingInformation. Do not fill missing values.
- Define enough relevant indicators to represent the request, but do not exceed five requirements, five criteria per requirement, or twelve indicators. Keep non-quantifiable social or technical indicators in the hierarchy and list them as missing unless retrieved sources provide comparable numeric evidence.
- The calculator will use linear MIVES value functions with bounds derived from the verified alternatives and equal weights at each hierarchy level. Do not output weights, bounds, C, K, P, scores, or sensitivity scenarios. State equal weighting and observed-value bounds as explicit assumptions.
- Recommendations and assumptions must not introduce unsupported measurements or claim a complete assessment if evidence is partial.`;
}

export function buildMivesAssessment(
  raw: string,
  sources: WebSource[]
): MivesAssessmentResult {
  const data = parseMivesResearchData(raw);
  const sourcesByUrl = new Map(
    sources.map((source) => [normalizeSourceUrl(source.url), source])
  );
  const missing = [...data.missingInformation];
  if (data.requirements.length < 3) {
    missing.push(
      "The proposed hierarchy covers fewer than three sustainability requirements; the score cannot represent a balanced sustainability assessment."
    );
  }
  const { criteriaTree, alternatives, usedObservations, evidenceFindings } = buildCriteriaTree(
    data,
    sourcesByUrl,
    missing
  );
  const usedSourceIds = new Set(usedObservations.map((observation) => observation.sourceId));
  const citedSources = sources.filter(
    (source) =>
      usedSourceIds.has(source.id) ||
      evidenceFindings.some(
        (finding) => normalizeSourceUrl(finding.sourceUrl) === normalizeSourceUrl(source.url)
      ) ||
      usedObservations.length === 0
  );
  const citationIds = new Map<number, number>();
  const citations = citedSources.map((source, index) => {
    const id = index + 1;
    citationIds.set(source.id, id);
    return {
      id,
      title: source.title,
      url: source.url,
      snippet: source.snippet,
      source: source.source,
      year: source.year,
      type: source.type,
      doi: source.doi,
      accessStatus: source.accessStatus,
      accessFormat: source.accessFormat,
      accessNote: source.accessNote,
      pageCount: source.pageCount,
      tableCount: source.tables?.length ?? 0,
    };
  });

  const lines = [
    `## ${data.title}`,
    "",
    `**Functional unit (proposed assumption):** ${data.functionalUnit}`,
    `**System boundary (proposed assumption):** ${data.systemBoundary}`,
    `**Geography requested:** ${data.geography}`,
    "",
    "### MIVES hierarchy",
    "",
  ];

  for (const requirement of data.requirements) {
    lines.push(`- **${requirement.name}**`);
    for (const criterion of requirement.criteria) {
      lines.push(`  - ${criterion.name}`);
      for (const indicator of criterion.indicators) {
        lines.push(`    - ${indicator.name} (${indicator.unit}): ${indicator.whyItMatters}`);
      }
    }
  }
  lines.push("");

  if (evidenceFindings.length > 0) {
    lines.push("### Evidence extraction and validation");
    lines.push("");
    for (const finding of evidenceFindings) {
      const citationId = citations.find(
        (citation) => normalizeSourceUrl(citation.url) === normalizeSourceUrl(finding.sourceUrl)
      )?.id;
      const value =
        finding.value !== undefined
          ? ` ${finding.value}${finding.unit ? ` ${finding.unit}` : ""}`
          : "";
      const sourceLink = citationId ? ` [${citationId}]` : "";
      lines.push(
        `- **${finding.status.toUpperCase()}** — ${finding.alternative} / ${finding.indicator}:${value}; ${finding.sourceTitle}${sourceLink}; ${finding.location}. ${finding.reason} Evidence: “${finding.excerpt}”`
      );
    }
    lines.push("");
  }

  let leadingAlternative: string | undefined;
  if (criteriaTree.length > 0) {
    const result = executeMivesScore({
      title: data.title,
      functionalUnit: data.functionalUnit,
      systemBoundary: data.systemBoundary,
      criteriaTree,
      alternatives,
    });
    leadingAlternative = result.rankedAlternatives[0]?.name;
    const scoredIndicators = result.indicatorTable;
    const scoredRequirements = new Set(scoredIndicators.map((indicator) => indicator.parentCriterion));
    const isPartial =
      missing.length > 0 ||
      data.requirements.length < 3 ||
      scoredRequirements.size < data.requirements.length ||
      scoredIndicators.length < data.requirements.reduce(
        (total, requirement) =>
          total + requirement.criteria.reduce((criteriaTotal, criterion) => criteriaTotal + criterion.indicators.length, 0),
        0
      );

    lines.push(
      `**${isPartial ? "Evidence-limited MIVES score" : "MIVES score"}:** calculated on a 0–1 scale using only the verified indicators below.`
    );
    lines.push("");
    lines.push("| Rank | Alternative | Score |");
    lines.push("|---:|---|---:|");
    for (const alternative of result.rankedAlternatives) {
      lines.push(
        `| ${alternative.rank} | ${alternative.name} | ${formatScore(alternative.sustainabilityIndex)} |`
      );
    }
    lines.push("");
    lines.push(
      `**Interpretation:** ${isPartial ? "This is a partial comparison, not a complete sustainability score." : "This relative index applies only to the stated alternatives, hierarchy, and evidence."} Higher indicates greater satisfaction under the stated MIVES value functions and weights.`
    );
    lines.push("");
    lines.push("### Indicator breakdown");
    lines.push("");
    lines.push("| Requirement | Criterion | Indicator | Alternative | Value (retrieved) | Bounds (calculated) | V(x) (calculated) | Weight | Source |");
    lines.push("|---|---|---|---|---:|---:|---:|---:|---|");
    for (const indicator of scoredIndicators) {
      for (const alternative of result.rankedAlternatives) {
        const observation = usedObservations.find(
          (item) =>
            item.indicatorId === indicator.id && item.alternative === alternative.name
        );
        if (!observation) continue;
        const sourceId = citationIds.get(observation.sourceId);
        const satisfaction =
          indicator.values[alternative.name]?.satisfaction;
        const bounds =
          indicator.xMin === indicator.xMax
            ? `${indicator.xMin} ${indicator.unit}`
            : `${indicator.xMin}–${indicator.xMax} ${indicator.unit}`;
        lines.push(
          `| ${indicator.parentCriterion} | ${indicator.parentSubcriterion || "—"} | ${indicator.name} | ${alternative.name} | ${observation.value} ${observation.unit} | ${bounds} | ${satisfaction?.toFixed(3) ?? "missing"} | ${indicator.weight.toFixed(1)}% | [${sourceId}] |`
        );
      }
    }
    lines.push("");
    lines.push(
      "Indicator bounds are the observed minimum and maximum among the compared alternatives; the value functions are linear. Weights are equal at each requirement, criterion, and indicator level because no stakeholder AHP pairwise judgments were provided. Equal observed values receive equal satisfaction."
    );
    lines.push(
      "Calculation follows the MIVES additive hierarchy: each linear indicator satisfaction V(x) is multiplied by its normalized hierarchy weight and aggregated."
    );
    lines.push("");
    lines.push("### Assumptions and limitations");
    lines.push("");
    for (const assumption of data.assumptions) lines.push(`- ${assumption}`);
    lines.push("- The functional unit is proposed for this comparison and is not inferred as user-provided.");
    lines.push("- The lifecycle boundary is proposed for this comparison and is not inferred as user-provided.");
    lines.push("- Equal weighting is a provisional neutral assumption, not an AHP result from stakeholders.");
    lines.push("- Values not found as source-backed quotes, or not comparable across alternatives, are not scored.");
    lines.push(
      "- The MIVES score is relative to this comparison and the retrieved indicators; it is not an absolute sustainability certification."
    );
    if (isPartial) {
      lines.push(
        "- Unmeasured requirements and indicators were excluded rather than assigned default or estimated values."
      );
    }
    lines.push("");
    lines.push("### Uncertainty");
    lines.push("");
    lines.push(
      "No statistical uncertainty interval is calculated. The ranking depends on the retrieved evidence, comparability decisions, chosen hierarchy, observed-value bounds, and equal-weight assumption."
    );
  } else {
    lines.push(
      "**No score calculated.** The retrieved sources did not provide source-verifiable, comparable numeric values for both alternatives. A sustainability score would require unsupported values."
    );
    lines.push("");
    lines.push("### Assessment design");
    lines.push("");
    lines.push(
      `Alternatives: ${data.alternatives.join(" vs. ")}. The proposed hierarchy contains ${data.requirements.length} requirements, but none had complete comparable data.`
    );
    lines.push("");
    lines.push("### Assumptions");
    lines.push("");
    for (const assumption of data.assumptions) lines.push(`- ${assumption}`);
    lines.push("- The functional unit is proposed for this comparison and is not inferred as user-provided.");
    lines.push("- The lifecycle boundary is proposed for this comparison and is not inferred as user-provided.");
    lines.push("- Equal weighting is a provisional neutral assumption, not an AHP result from stakeholders.");
    lines.push("");
    lines.push("### Uncertainty");
    lines.push("");
    lines.push(
      "No numerical uncertainty interval or score is reported because comparable source-backed observations were not verified."
    );
  }

  lines.push("");
  lines.push("### Missing information");
  lines.push("");
  if (missing.length === 0) {
    lines.push("- None identified in the retrieved material.");
  } else {
    for (const item of Array.from(new Set(missing))) lines.push(`- ${item}`);
  }

  lines.push("");
  lines.push("### Recommendation");
  lines.push("");
  if (leadingAlternative) {
    lines.push(
      `Within the measured indicators, ${leadingAlternative} ranks highest. Treat this as a provisional research signal, not a procurement recommendation, because the score remains conditional on its evidence coverage, proposed functional unit and boundary, and equal-weight assumption.`
    );
  } else {
    lines.push(
      "Do not select a packaging alternative from this evidence alone. Obtain comparable source-backed values for the missing indicators and lifecycle stages before calculating a complete score."
    );
  }

  if (citations.length > 0) {
    lines.push("");
    lines.push("### Retrieved sources");
    lines.push("");
    citations.forEach((citation) => {
      lines.push(`- [${citation.id}] ${citation.title} (${citation.year})`);
      lines.push(
        `  - Access: ${citation.accessStatus || "not checked"}${citation.accessFormat ? ` (${citation.accessFormat})` : ""}; ${citation.accessNote || "no access note"}`
      );
    });
  }

  return { content: lines.join("\n"), citations, evidenceFindings };
}
