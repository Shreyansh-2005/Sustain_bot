import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { Citation } from "@/types/chat";
import { searchScientificSources, WebSource } from "@/lib/search";

export const runtime = "nodejs";

const SUSTAINABILITY_SYSTEM_PROMPT = `You are SustainAI, an AI research assistant specializing in sustainability, environmental science, life-cycle assessment (LCA), carbon accounting, and circular engineering.

Core mandate:
1. Evaluate trade-offs across life-cycle stages and environmental dimensions. Avoid blanket claims that a product or material is simply "green" or "sustainable".
2. Never fabricate statistics, publications, citations, or URLs. Explain uncertainty, assumptions, and system boundaries.
3. Consider regional electricity carbon intensity, supply-chain geography, and local waste infrastructure where relevant.
4. Use clear Markdown and concise comparative tables where useful.
5. End with exactly three suggested follow-up questions in this format:
\`\`\`follow_ups
[
  "First insightful follow-up question?",
  "Second insightful follow-up question?",
  "Third insightful follow-up question?"
]
\`\`\``;

type Provider = "openrouter" | "groq" | "openai";
type ChatMessage = { role: "user" | "assistant"; content: string };

interface ChatRequestBody {
  messages: ChatMessage[];
  enableWebResearch?: boolean;
  lcaStandard?: string;
  gridCarbonIntensity?: string;
  apiKey?: string;
  apiProvider?: "auto" | Provider;
  customModel?: string;
}

interface OpenAIWebAnnotation {
  start_index: number;
  end_index: number;
  title?: string;
  url: string;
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

function parseWebUrl(rawUrl: string): URL | null {
  try {
    const url = new URL(rawUrl);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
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
      lcaStandard,
      gridCarbonIntensity,
      apiKey,
      apiProvider = "auto",
      customModel,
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

    let resolvedKey = apiKey?.trim();
    let provider: Provider = "openai";

    if (apiProvider !== "auto") {
      provider = apiProvider;
      if (!resolvedKey) {
        resolvedKey =
          provider === "openrouter"
            ? process.env.OPENROUTER_API_KEY?.trim()
            : provider === "groq"
            ? process.env.GROQ_API_KEY?.trim()
            : process.env.OPENAI_API_KEY?.trim();
      }
    } else if (resolvedKey) {
      provider = resolvedKey.startsWith("sk-or-")
        ? "openrouter"
        : resolvedKey.startsWith("gsk_")
        ? "groq"
        : "openai";
    } else if (process.env.OPENROUTER_API_KEY?.trim()) {
      resolvedKey = process.env.OPENROUTER_API_KEY.trim();
      provider = "openrouter";
    } else if (process.env.GROQ_API_KEY?.trim()) {
      resolvedKey = process.env.GROQ_API_KEY.trim();
      provider = "groq";
    } else if (process.env.OPENAI_API_KEY?.trim()) {
      resolvedKey = process.env.OPENAI_API_KEY.trim();
      provider = "openai";
    }

    if (!resolvedKey) {
      return NextResponse.json(
        {
          error: "API_KEY_MISSING",
          message:
            "No API key found. Add a provider key in Settings or configure it in the local .env.local file.",
        },
        { status: 401 }
      );
    }

    let customInstructions = SUSTAINABILITY_SYSTEM_PROMPT;
    if (lcaStandard) {
      customInstructions += `\n\nPreferred LCA standard: ${lcaStandard}. Apply its relevant boundaries and allocation rules.`;
    }
    if (gridCarbonIntensity) {
      customInstructions += `\nBaseline grid intensity: ${gridCarbonIntensity}. Use this when estimating operational emissions.`;
    }
    if (!enableWebResearch) {
      customInstructions +=
        "\n\nNo web research is being performed. Do not claim that sources were verified, and do not invent citations.";
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const sendEvent = (data: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        };

        try {
          if (provider === "openrouter" || provider === "groq") {
            const sources = enableWebResearch
              ? await (async () => {
                  sendEvent({
                    type: "research_status",
                    step: "searching",
                    label: "Searching Crossref",
                    detail: "Finding journal articles with accessible abstracts...",
                    query: lastUserMessage.content.slice(0, 80),
                  });
                  const results = await searchScientificSources(
                    lastUserMessage.content,
                    4
                  );
                  sendEvent({
                    type: "research_status",
                    step: "reading",
                    label: "Reading article abstracts",
                    detail: `Retrieved ${results.length} journal article abstracts.`,
                  });
                  return results;
                })()
              : [];

            const sourceContext =
              sources.length > 0
                ? `\n\nRETRIEVED JOURNAL ARTICLE ABSTRACTS:\n${sources
                    .map(
                      (source) =>
                        `[${source.id}] ${source.title}\nJournal: ${source.source} (${source.year})\nDOI link: ${source.url}\nAbstract: ${source.snippet}`
                    )
                    .join("\n\n")}\n\nUse these abstracts as your research evidence. Cite only these sources with their matching numeric markers. Do not claim to have read the full articles. If they do not support a claim, say so.`
                : "";
            const providerInstructions = `${customInstructions}${sourceContext}`;
            const client = new OpenAI({
              apiKey: resolvedKey,
              ...(provider === "openrouter"
                ? {
                    baseURL: "https://openrouter.ai/api/v1",
                    defaultHeaders: {
                      "HTTP-Referer": "http://localhost:3000",
                      "X-Title": "SustainAI Sustainability Research",
                    },
                  }
                : { baseURL: "https://api.groq.com/openai/v1" }),
            });
            const model =
              customModel ||
              (provider === "openrouter"
                ? process.env.OPENROUTER_MODEL || "meta-llama/llama-3.3-70b-instruct"
                : process.env.GROQ_MODEL || "llama-3.3-70b-versatile");
            const chatMessages: ChatCompletionMessageParam[] = [
              { role: "system", content: providerInstructions },
              ...recentMessages,
            ];
            const response = await client.chat.completions.create({
              model,
              messages: chatMessages,
              temperature: 0.3,
              stream: true,
            });

            let answer = "";
            for await (const chunk of response) {
              const delta = chunk.choices[0]?.delta?.content;
              if (typeof delta !== "string" || !delta) continue;
              if (enableWebResearch) answer += delta;
              else sendEvent({ type: "text_delta", delta });
            }

            if (enableWebResearch) {
              const citedSources = getCitedSources(answer, sources);
              sendEvent({
                type: "research_status",
                step: "analyzing",
                label: "Sources cited in response",
                detail: `The response cites ${citedSources.length} retrieved abstracts.`,
              });
              for (const source of citedSources) {
                sendEvent({ type: "citation", citation: source });
              }
              sendEvent({ type: "text_delta", delta: answer });
            }

            sendEvent({ type: "done" });
            controller.close();
            return;
          }

          const client = new OpenAI({ apiKey: resolvedKey });
          const openAIInstructions = enableWebResearch
            ? `${customInstructions}\n\nUse the web search tool. Ground factual claims in sources actually opened or cited by that tool. Do not invent citation markers; the application will link returned source citations to the relevant text.`
            : customInstructions;
          const responseStream = await client.responses.create({
            model: customModel || process.env.OPENAI_MODEL || "gpt-4o-mini",
            input: recentMessages,
            instructions: openAIInstructions,
            tools: enableWebResearch ? [{ type: "web_search_preview" }] : undefined,
            include: enableWebResearch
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
                if (enableWebResearch) answer += delta;
                else sendEvent({ type: "text_delta", delta });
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

          if (enableWebResearch) {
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

          sendEvent({ type: "done" });
          controller.close();
        } catch (error) {
          const rawMessage =
            error instanceof Error ? error.message : "The request failed.";
          const message = enableWebResearch
            ? rawMessage.startsWith("Web research could not be verified")
              ? rawMessage
              : "Web research could not be verified because the AI or search provider failed. No answer was generated."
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
