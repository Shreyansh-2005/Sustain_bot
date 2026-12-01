import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { searchScientificSources, WebSource } from "@/lib/search";

export const runtime = "nodejs";

const SUSTAINABILITY_SYSTEM_PROMPT = `You are SustainAI, an advanced AI research assistant specialized in sustainability, Environmental Science, Life Cycle Assessment (LCA), carbon accounting, and circular engineering.

Core Mandate:
1. Objectivity, Nuance & Life Cycle Perspective:
   - Never make superficial or blanket declarations that a product, technology, or material is purely "green", "clean", "sustainable", or "unsustainable".
   - Evaluate multi-criteria trade-offs across all lifecycle stages: raw material extraction, refining/processing, manufacturing, freight logistics, operational use phase, and end-of-life (reuse, mechanical recycling, chemical recycling, landfill, incineration).
   - Consider multiple environmental dimensions: Global Warming Potential (GWP in kg CO2eq), freshwater consumption, soil acidification, aquatic eutrophication, ecotoxicity, and abiotic mineral depletion.

2. Rigorous Scientific Grounding:
   - Draw upon established scientific frameworks: ISO 14040/14044 (LCA), GHG Protocol (Scopes 1, 2, and 3), and IPCC AR6 Assessment Reports.
   - Reference real publications, peer-reviewed journals (e.g. Nature, Science, Journal of Industrial Ecology), institutional bodies (IEA, UNEP, EPA), or life cycle inventory databases (Ecoinvent, GREET).
   - NEVER fabricate statistics, phantom citations, or broken URLs. If data is limited or regional estimates vary, explicitly communicate the uncertainty, assumptions, and boundary limits.

3. Grid & Regional Sensitivity:
   - Remind the user when environmental performance depends critically on the regional electricity grid carbon intensity (g CO2/kWh), supply chain geography, or local municipal waste infrastructure.

4. Formatting & Presentation:
   - Use clean, structured Markdown with clear headings (###), bold emphasis, bullet points, and concise comparative tables when comparing two or more materials, technologies, or lifecycles.
   - When citing web search sources provided in context, embed in-text citation markers like [1], [2] corresponding to the sources.
   - At the very end of your response, always provide exactly 3 suggested follow-up research questions formatted as a JSON block:
\`\`\`follow_ups
[
  "First insightful follow-up question?",
  "Second insightful follow-up question?",
  "Third insightful follow-up question?"
]
\`\`\``;

interface ChatRequestBody {
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  enableWebResearch?: boolean;
  lcaStandard?: string;
  gridCarbonIntensity?: string;
  apiKey?: string;
  apiProvider?: "auto" | "openrouter" | "groq" | "openai";
  customModel?: string;
}

export async function POST(req: NextRequest) {
  try {
    const body: ChatRequestBody = await req.json();
    const {
      messages,
      enableWebResearch = true,
      lcaStandard,
      gridCarbonIntensity,
      apiKey,
      apiProvider = "auto",
      customModel,
    } = body;

    // 1. Resolve API key and detect provider (OpenRouter, Groq, or OpenAI)
    let resolvedKey = apiKey?.trim();
    let provider: "openrouter" | "groq" | "openai" = "openai";

    if (apiProvider && apiProvider !== "auto") {
      provider = apiProvider;
      if (!resolvedKey) {
        if (provider === "openrouter") resolvedKey = process.env.OPENROUTER_API_KEY?.trim();
        else if (provider === "groq") resolvedKey = process.env.GROQ_API_KEY?.trim();
        else if (provider === "openai") resolvedKey = process.env.OPENAI_API_KEY?.trim();
      }
    } else {
      // Auto-detect based on key prefix or environment variables
      if (resolvedKey) {
        if (resolvedKey.startsWith("sk-or-")) {
          provider = "openrouter";
        } else if (resolvedKey.startsWith("gsk_")) {
          provider = "groq";
        } else {
          provider = "openai";
        }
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
    }

    if (!resolvedKey) {
      return NextResponse.json(
        {
          error: "API_KEY_MISSING",
          message:
            "No API key found. Please provide an OpenRouter key (sk-or-v1-...), Groq key (gsk_...), or OpenAI key in Settings or .env.local.",
        },
        { status: 401 }
      );
    }

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json(
        { error: "INVALID_REQUEST", message: "Messages array is required." },
        { status: 400 }
      );
    }

    // Limit messages history
    const recentMessages = messages.slice(-14).map((m) => ({
      role: m.role,
      content: m.content.slice(0, 8000),
    }));

    const lastUserMessage = recentMessages[recentMessages.length - 1];
    if (lastUserMessage.role !== "user") {
      return NextResponse.json(
        { error: "INVALID_REQUEST", message: "Last message must be from user." },
        { status: 400 }
      );
    }

    // Context instructions
    let customInstructions = SUSTAINABILITY_SYSTEM_PROMPT;
    if (lcaStandard) {
      customInstructions += `\n\nUser Preferred LCA Standard: ${lcaStandard}. Apply its boundary and allocation rules.`;
    }
    if (gridCarbonIntensity) {
      customInstructions += `\nUser Baseline Grid Intensity: ${gridCarbonIntensity}. Use this when computing operational emissions.`;
    }

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        const sendEvent = (data: Record<string, any>) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        };

        try {
          // ==========================================
          // A. OPENROUTER PROVIDER EXECUTION
          // ==========================================
          if (provider === "openrouter") {
            const orModel =
              customModel ||
              process.env.OPENROUTER_MODEL ||
              "meta-llama/llama-3.3-70b-instruct";

            const orClient = new OpenAI({
              apiKey: resolvedKey,
              baseURL: "https://openrouter.ai/api/v1",
              defaultHeaders: {
                "HTTP-Referer": "http://localhost:3000",
                "X-Title": "SustainAI Sustainability Research",
              },
            });

            let discoveredSources: WebSource[] = [];

            if (enableWebResearch) {
              sendEvent({
                type: "research_status",
                step: "searching",
                label: "Querying scientific databases",
                detail: `Searching CrossRef, scientific journals & databases for "${lastUserMessage.content.slice(0, 45)}"...`,
                query: lastUserMessage.content.slice(0, 50),
              });

              discoveredSources = await searchScientificSources(lastUserMessage.content, 4);

              if (discoveredSources.length > 0) {
                sendEvent({
                  type: "research_status",
                  step: "reading",
                  label: "Reading research data",
                  detail: `Retrieved ${discoveredSources.length} peer-reviewed publications and environmental datasets.`,
                });

                for (const src of discoveredSources) {
                  sendEvent({ type: "citation", citation: src });
                }

                sendEvent({
                  type: "research_status",
                  step: "analyzing",
                  label: "Synthesizing evidence",
                  detail: "Analyzing life-cycle boundaries, carbon intensity, and trade-offs...",
                });
              }
            }

            let systemPromptWithSources = customInstructions;
            if (discoveredSources.length > 0) {
              const sourcesText = discoveredSources
                .map(
                  (s) =>
                    `[${s.id}] Title: ${s.title}\nSource/Journal: ${s.source} (${s.year})\nURL: ${s.url}\nSummary: ${s.snippet}`
                )
                .join("\n\n");

              systemPromptWithSources += `\n\nREAL RETRIEVED SCIENTIFIC SOURCES:\n${sourcesText}\n\nIMPORTANT: Use these verified sources to ground your answer and cite them using in-text markers like [1], [2] matching the numbers above.`;
            }

            const orMessages: any[] = [
              { role: "system", content: systemPromptWithSources },
              ...recentMessages,
            ];

            sendEvent({
              type: "research_status",
              step: "preparing",
              label: "Preparing response",
              detail: "Synthesizing evidence and life-cycle benchmarks...",
              isComplete: true,
            });

            const chatStream = await orClient.chat.completions.create({
              model: orModel,
              messages: orMessages,
              temperature: 0.3,
              stream: true,
            });

            for await (const chunk of chatStream) {
              const deltaText = chunk.choices[0]?.delta?.content;
              if (deltaText) {
                sendEvent({ type: "text_delta", delta: deltaText });
              }
            }

            sendEvent({ type: "done", citations: discoveredSources });
            controller.close();
            return;
          }

          // ==========================================
          // B. GROQ PROVIDER EXECUTION
          // ==========================================
          if (provider === "groq") {
            const groqModel =
              customModel || process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
            const groqClient = new OpenAI({
              apiKey: resolvedKey,
              baseURL: "https://api.groq.com/openai/v1",
            });

            let discoveredSources: WebSource[] = [];

            if (enableWebResearch) {
              sendEvent({
                type: "research_status",
                step: "searching",
                label: "Querying scientific databases",
                detail: `Searching CrossRef, scientific journals & databases for "${lastUserMessage.content.slice(0, 45)}"...`,
                query: lastUserMessage.content.slice(0, 50),
              });

              discoveredSources = await searchScientificSources(lastUserMessage.content, 4);

              if (discoveredSources.length > 0) {
                sendEvent({
                  type: "research_status",
                  step: "reading",
                  label: "Reading research data",
                  detail: `Retrieved ${discoveredSources.length} peer-reviewed publications and environmental datasets.`,
                });

                for (const src of discoveredSources) {
                  sendEvent({ type: "citation", citation: src });
                }

                sendEvent({
                  type: "research_status",
                  step: "analyzing",
                  label: "Synthesizing evidence",
                  detail: "Analyzing life-cycle boundaries, carbon intensity, and trade-offs...",
                });
              }
            }

            let groqSystemPrompt = customInstructions;
            if (discoveredSources.length > 0) {
              const sourcesText = discoveredSources
                .map(
                  (s) =>
                    `[${s.id}] Title: ${s.title}\nSource/Journal: ${s.source} (${s.year})\nURL: ${s.url}\nSummary: ${s.snippet}`
                )
                .join("\n\n");

              groqSystemPrompt += `\n\nREAL RETRIEVED SCIENTIFIC SOURCES:\n${sourcesText}\n\nIMPORTANT: Use these verified sources to ground your answer and cite them using in-text markers like [1], [2] matching the numbers above.`;
            }

            const groqMessages: any[] = [
              { role: "system", content: groqSystemPrompt },
              ...recentMessages,
            ];

            sendEvent({
              type: "research_status",
              step: "preparing",
              label: "Preparing response",
              detail: "Synthesizing evidence and life-cycle benchmarks...",
              isComplete: true,
            });

            const chatStream = await groqClient.chat.completions.create({
              model: groqModel,
              messages: groqMessages,
              temperature: 0.3,
              stream: true,
            });

            for await (const chunk of chatStream) {
              const deltaText = chunk.choices[0]?.delta?.content;
              if (deltaText) {
                sendEvent({ type: "text_delta", delta: deltaText });
              }
            }

            sendEvent({ type: "done", citations: discoveredSources });
            controller.close();
            return;
          }

          // ==========================================
          // C. OPENAI RESPONSES API EXECUTION
          // ==========================================
          const modelName = customModel || process.env.OPENAI_MODEL || "gpt-4o-mini";
          const openai = new OpenAI({ apiKey: resolvedKey });

          const responseInput = recentMessages.map((m) => ({
            role: m.role as "user" | "assistant",
            content: m.content,
          }));

          const tools: any[] = enableWebResearch ? [{ type: "web_search_preview" }] : [];

          let responseStream;
          try {
            responseStream = await openai.responses.create({
              model: modelName,
              input: responseInput,
              instructions: customInstructions,
              tools: tools.length > 0 ? tools : undefined,
              include: enableWebResearch ? ["web_search_call.action.sources"] : undefined,
              stream: true,
              max_tool_calls: 5,
            });
          } catch (initErr: any) {
            responseStream = await openai.responses.create({
              model: modelName,
              input: responseInput,
              instructions: customInstructions,
              stream: true,
            });
          }

          const discoveredCitations: any[] = [];
          const citationUrls = new Set<string>();
          let citationCounter = 1;

          for await (const event of responseStream) {
            const evType = (event as any).type;

            if (evType === "response.web_search_call.searching") {
              const query = (event as any)?.query || "environmental research";
              sendEvent({
                type: "research_status",
                step: "searching",
                label: "Searching scientific sources",
                detail: `Querying literature for "${query}"...`,
                query,
              });
            } else if (evType === "response.web_search_call.in_progress") {
              sendEvent({
                type: "research_status",
                step: "reading",
                label: "Reading research data",
                detail: "Examining environmental benchmarks and LCA reports...",
              });
            } else if (evType === "response.web_search_call.completed") {
              sendEvent({
                type: "research_status",
                step: "analyzing",
                label: "Analyzing evidence",
                detail: "Cross-checking emissions metrics and trade-offs...",
              });
            }

            if (evType === "response.output_item.done") {
              const item = (event as any)?.item;
              if (item?.type === "web_search_call" && item?.action?.sources) {
                const sources = item.action.sources;
                if (Array.isArray(sources)) {
                  for (const src of sources) {
                    if (src.url && !citationUrls.has(src.url)) {
                      citationUrls.add(src.url);
                      const domain = new URL(src.url).hostname.replace(/^www\./, "");
                      const citeObj = {
                        id: citationCounter++,
                        title: src.title || domain,
                        url: src.url,
                        snippet: src.snippet || `Source data from ${domain}`,
                        source: domain,
                        year: new Date().getFullYear().toString(),
                      };
                      discoveredCitations.push(citeObj);
                      sendEvent({ type: "citation", citation: citeObj });
                    }
                  }
                }
              }
            }

            if (evType === "response.output_text_annotation.added") {
              const annotation = (event as any)?.annotation;
              if (annotation?.type === "url_citation" && annotation?.url) {
                if (!citationUrls.has(annotation.url)) {
                  citationUrls.add(annotation.url);
                  let domain = "Web Source";
                  try {
                    domain = new URL(annotation.url).hostname.replace(/^www\./, "");
                  } catch {}
                  const citeObj = {
                    id: citationCounter++,
                    title: annotation.title || domain,
                    url: annotation.url,
                    snippet: `Verified citation from ${domain}`,
                    source: domain,
                    year: new Date().getFullYear().toString(),
                  };
                  discoveredCitations.push(citeObj);
                  sendEvent({ type: "citation", citation: citeObj });
                }
              }
            }

            if (evType === "response.text.delta") {
              const delta = (event as any)?.delta;
              if (delta) {
                sendEvent({ type: "text_delta", delta });
              }
            }

            if (evType === "response.completed") {
              sendEvent({
                type: "research_status",
                step: "preparing",
                label: "Preparing synthesis",
                detail: "Finalizing response structure and citations...",
                isComplete: true,
              });
            }
          }

          sendEvent({ type: "done", citations: discoveredCitations });
          controller.close();
        } catch (streamErr: any) {
          console.error("Chat API streaming error:", streamErr);
          const errorMsg = streamErr?.message || "An error occurred while streaming response.";
          sendEvent({ type: "error", message: errorMsg });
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
  } catch (err: any) {
    console.error("Chat API route error:", err);
    return NextResponse.json(
      {
        error: "INTERNAL_SERVER_ERROR",
        message: err?.message || "Failed to process chat request.",
      },
      { status: 500 }
    );
  }
}
