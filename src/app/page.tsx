"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Conversation,
  Message,
  ResearchData,
  UploadedFile,
  UserSettings,
  Citation,
} from "@/types/chat";
import { Sidebar } from "@/components/Sidebar";
import { WelcomeScreen } from "@/components/WelcomeScreen";
import { MessageItem } from "@/components/MessageItem";
import { ChatInput } from "@/components/ChatInput";
import { SettingsModal } from "@/components/SettingsModal";
import {
  Menu,
  Plus,
  Share2,
  Download,
  Sun,
  Moon,
  Leaf,
  Check,
  AlertCircle,
} from "lucide-react";

const STORAGE_KEY_CONVERSATIONS = "sustainai_conversations_v1";
const STORAGE_KEY_SETTINGS = "sustainai_settings_v1";

export default function Home() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [hasInitialized, setHasInitialized] = useState(false);

  // User Settings state
  const [settings, setSettings] = useState<UserSettings>({
    theme: "light",
    lcaStandard: "ISO 14040/44",
    gridCarbonIntensity: "EU Grid (230g CO2/kWh)",
    enableDeepResearch: true,
    citationStyle: "academic",
    apiKey: "",
  });

  // Streaming abort controller ref
  const abortControllerRef = useRef<AbortController | null>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  // 1. Load persisted conversations and settings on initial mount
  useEffect(() => {
    try {
      const savedConvs = localStorage.getItem(STORAGE_KEY_CONVERSATIONS);
      if (savedConvs) {
        const parsed = JSON.parse(savedConvs);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setConversations(parsed);
          setActiveConversationId(parsed[0].id);
        }
      }

      const savedSettings = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (savedSettings) {
        const parsedSettings = JSON.parse(savedSettings);
        if (parsedSettings && typeof parsedSettings === "object") {
          delete parsedSettings.apiKey;
          setSettings((prev) => ({ ...prev, ...parsedSettings, apiKey: "" }));
        }
      }
    } catch (e) {
      console.error("Failed to load local storage data:", e);
    } finally {
      setHasInitialized(true);
    }
  }, []);

  // 2. Persist conversations to localStorage whenever they change
  useEffect(() => {
    if (!hasInitialized) return;
    try {
      localStorage.setItem(STORAGE_KEY_CONVERSATIONS, JSON.stringify(conversations));
    } catch (e) {
      console.error("Failed to save conversations to local storage:", e);
    }
  }, [conversations, hasInitialized]);

  // 3. Persist settings to localStorage
  useEffect(() => {
    if (!hasInitialized) return;
    try {
      const persistedSettings = { ...settings };
      delete persistedSettings.apiKey;
      localStorage.setItem(
        STORAGE_KEY_SETTINGS,
        JSON.stringify(persistedSettings)
      );
    } catch (e) {
      console.error("Failed to save settings to local storage:", e);
    }
  }, [settings, hasInitialized]);

  // 4. Apply dark mode class to html element based on settings
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [settings.theme]);

  // 5. Global keyboard shortcut: ⌘K or Ctrl+K for new chat
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        handleNewChat();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Auto-scroll to bottom of chat
  const scrollToBottom = () => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const activeConversation = conversations.find(
    (c) => c.id === activeConversationId
  );

  // Create or switch to fresh chat
  const handleNewChat = () => {
    if (isStreaming) {
      handleStopStreaming();
    }
    setActiveConversationId(null);
    setIsMobileSidebarOpen(false);
  };

  const handleSelectConversation = (id: string) => {
    if (isStreaming) {
      handleStopStreaming();
    }
    setActiveConversationId(id);
    setIsMobileSidebarOpen(false);
  };

  const handleDeleteConversation = (id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeConversationId === id) {
      setActiveConversationId(null);
    }
  };

  const handleRenameConversation = (id: string, newTitle: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title: newTitle } : c))
    );
  };

  const handleUpdateSettings = (newSettings: Partial<UserSettings>) => {
    setSettings((prev) => ({ ...prev, ...newSettings }));
  };

  const handleClearHistory = () => {
    setConversations([]);
    setActiveConversationId(null);
    localStorage.removeItem(STORAGE_KEY_CONVERSATIONS);
  };

  // Export current conversation as Markdown file
  const handleExportMarkdown = () => {
    if (!activeConversation) return;

    let mdText = `# ${activeConversation.title}\n*Exported from SustainAI Research Assistant*\n\n`;
    activeConversation.messages.forEach((msg) => {
      if (msg.role === "user") {
        mdText += `### 👤 User (${msg.timestamp}):\n${msg.content}\n\n`;
      } else {
        mdText += `### 🌿 SustainAI (${msg.timestamp}):\n${msg.content}\n\n`;
        if (msg.citations && msg.citations.length > 0) {
          mdText += `#### Sources & Citations:\n`;
          msg.citations.forEach((c) => {
            mdText += `- [${c.id}] ${c.title} — ${c.source || "Source"} (${c.year || "2024"}) <${c.url}>\n`;
          });
          mdText += `\n`;
        }
      }
    });

    const blob = new Blob([mdText], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeConversation.title.replace(/[^a-zA-Z0-9-_]/g, "_")}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Share conversation simulation
  const handleShare = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 2000);
  };

  // Stop active streaming fetch
  const handleStopStreaming = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
  };

  // Main prompt submission: Real OpenAI Responses API streaming pipeline
  const handleSendMessage = async (
    userText: string,
    attachments: UploadedFile[] = [],
    enableWebResearch: boolean = true,
    regenerateLastResponse = false
  ) => {
    if (!userText.trim() && attachments.length === 0) return;
    if (isStreaming) {
      handleStopStreaming();
    }

    const timeStr = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    const userMessage: Message = {
      id: `usr-${Date.now()}`,
      role: "user",
      content: userText,
      timestamp: timeStr,
      attachments: attachments.length > 0 ? attachments : undefined,
    };

    // 1. Determine conversation container
    let convId = activeConversationId;
    let updatedConvs: Conversation[];

    if (!convId) {
      convId = `conv-${Date.now()}`;
      const newConv: Conversation = {
        id: convId,
        title: userText.slice(0, 40) + (userText.length > 40 ? "..." : ""),
        preview: userText,
        createdAt: "Just now",
        updatedAt: new Date().toISOString(),
        messages: [userMessage],
      };
      updatedConvs = [newConv, ...conversations];
      setActiveConversationId(convId);
    } else {
      updatedConvs = conversations.map((c) =>
        c.id === convId
          ? {
              ...c,
              messages: regenerateLastResponse
                ? c.messages.slice(
                    0,
                    c.messages[c.messages.length - 1]?.role === "assistant"
                      ? -1
                      : c.messages.length
                  )
                : [...c.messages, userMessage],
              updatedAt: new Date().toISOString(),
            }
          : c
      );
    }

    // 2. Prepare assistant placeholder with initial research state
    const assistantMsgId = `ast-${Date.now()}`;
    const initialResearch: ResearchData = {
      searchQueries: [],
      steps: [
        {
          id: "step-1",
          label: "Searching scientific sources",
          detail: "Waiting for the configured research provider...",
          status: "active",
        },
        {
          id: "step-2",
          label: "Reading research data",
          detail: "Reviewing source material returned by search...",
          status: "pending",
        },
        {
          id: "step-3",
          label: "Analyzing evidence",
          detail: "Checking which sources support the response...",
          status: "pending",
        },
        {
          id: "step-4",
          label: "Preparing answer",
          detail: "Structuring findings and comparative analysis...",
          status: "pending",
        },
      ],
      sourcesAnalyzedCount: 0,
      totalTimeSeconds: 0,
      isComplete: false,
    };

    const initialAssistantMessage: Message = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
      timestamp: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
      research: enableWebResearch ? initialResearch : undefined,
      citations: [],
      followUps: [],
      isStreaming: true,
    };

    // Append placeholder assistant message
    const withAssistantConvs = updatedConvs.map((c) =>
      c.id === convId
        ? {
            ...c,
            messages: [...c.messages, initialAssistantMessage],
          }
        : c
    );

    setConversations(withAssistantConvs);
    setIsStreaming(true);
    setTimeout(scrollToBottom, 50);

    // 3. Connect to /api/chat with streaming
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    const startTime = Date.now();

    try {
      // Gather conversation history for context
      const targetConv = withAssistantConvs.find((c) => c.id === convId);
      const apiMessages = (targetConv?.messages || [])
        .filter((m) => m.id !== assistantMsgId)
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abortController.signal,
        body: JSON.stringify({
          messages: apiMessages,
          enableWebResearch,
          lcaStandard: settings.lcaStandard,
          gridCarbonIntensity: settings.gridCarbonIntensity,
          apiKey: settings.apiKey,
          apiProvider: settings.apiProvider,
          customModel: settings.customModel,
        }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        let errorMessage = errorData.message || `Server error (${res.status})`;

        if (errorData.error === "API_KEY_MISSING" || errorData.error === "OPENAI_API_KEY_MISSING") {
          errorMessage = `### ⚠️ API Key Missing\n\nAdd your provider key in **Settings** or configure it in the local \`.env.local\` file. Live research is only reported when the provider returns verifiable sources.`;
        }

        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== convId) return c;
            return {
              ...c,
              messages: c.messages.map((m) => {
                if (m.id !== assistantMsgId) return m;
                return {
                  ...m,
                  content: errorMessage,
                  isStreaming: false,
                  research: undefined,
                };
              }),
            };
          })
        );
        setIsStreaming(false);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        throw new Error("Unable to initialize response stream.");
      }

      const decoder = new TextDecoder();
      let accumulatedText = "";
      let accumulatedCitations: Citation[] = [];
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data: ")) continue;

          try {
            const data = JSON.parse(trimmed.slice(6));

            // A. Research status updates
            if (data.type === "research_status") {
              setConversations((prev) =>
                prev.map((c) => {
                  if (c.id !== convId) return c;
                  return {
                    ...c,
                    messages: c.messages.map((m) => {
                      if (m.id !== assistantMsgId || !m.research) return m;

                      const stepIndex =
                        data.step === "searching"
                          ? 0
                          : data.step === "reading"
                          ? 1
                          : data.step === "analyzing"
                          ? 2
                          : 3;

                      const updatedSteps = m.research.steps.map((st, idx) => {
                        if (idx < stepIndex) return { ...st, status: "completed" as const };
                        if (idx === stepIndex) {
                          return {
                            ...st,
                            label: data.label || st.label,
                            detail: data.detail || st.detail,
                            status: data.isComplete ? ("completed" as const) : ("active" as const),
                          };
                        }
                        return st;
                      });

                      const newQueries = data.query
                        ? Array.from(new Set([...m.research.searchQueries, data.query]))
                        : m.research.searchQueries;

                      return {
                        ...m,
                        research: {
                          ...m.research,
                          searchQueries: newQueries,
                          steps: updatedSteps,
                          isComplete: data.isComplete ?? m.research.isComplete,
                          totalTimeSeconds: (Date.now() - startTime) / 1000,
                        },
                      };
                    }),
                  };
                })
              );
            }

            // B. Live Citation / Source discovered
            if (data.type === "citation" && data.citation) {
              const newCite: Citation = data.citation;
              accumulatedCitations.push(newCite);

              setConversations((prev) =>
                prev.map((c) => {
                  if (c.id !== convId) return c;
                  return {
                    ...c,
                    messages: c.messages.map((m) => {
                      if (m.id !== assistantMsgId) return m;
                      const existingCites = m.citations || [];
                      if (existingCites.some((c) => c.url === newCite.url)) return m;
                      return {
                        ...m,
                        citations: [...existingCites, newCite],
                        research: m.research
                          ? {
                              ...m.research,
                              sourcesAnalyzedCount: existingCites.length + 1,
                            }
                          : undefined,
                      };
                    }),
                  };
                })
              );
            }

            // C. Text delta
            if (data.type === "text_delta" && data.delta) {
              accumulatedText += data.delta;

              // Parse and separate any follow_ups block
              let displayText = accumulatedText;
              let parsedFollowUps: string[] = [];

              const followUpMatch = accumulatedText.match(/```follow_ups\s*([\s\S]*?)```/);
              if (followUpMatch) {
                try {
                  parsedFollowUps = JSON.parse(followUpMatch[1].trim());
                  displayText = accumulatedText.replace(/```follow_ups\s*[\s\S]*?```/, "").trim();
                } catch {}
              }

              setConversations((prev) =>
                prev.map((c) => {
                  if (c.id !== convId) return c;
                  return {
                    ...c,
                    messages: c.messages.map((m) => {
                      if (m.id !== assistantMsgId) return m;
                      return {
                        ...m,
                        content: displayText,
                        followUps: parsedFollowUps.length > 0 ? parsedFollowUps : m.followUps,
                        isStreaming: true,
                      };
                    }),
                  };
                })
              );
              scrollToBottom();
            }

            // D. Completion
            if (data.type === "done") {
              let finalText = accumulatedText;
              let finalFollowUps: string[] = [];

              const followUpMatch = accumulatedText.match(/```follow_ups\s*([\s\S]*?)```/);
              if (followUpMatch) {
                try {
                  finalFollowUps = JSON.parse(followUpMatch[1].trim());
                  finalText = accumulatedText.replace(/```follow_ups\s*[\s\S]*?```/, "").trim();
                } catch {}
              }

              // Finalize message state
              setConversations((prev) =>
                prev.map((c) => {
                  if (c.id !== convId) return c;
                  return {
                    ...c,
                    messages: c.messages.map((m) => {
                      if (m.id !== assistantMsgId) return m;

                      const completedSteps = m.research
                        ? m.research.steps.map((st) => ({
                            ...st,
                            status: "completed" as const,
                          }))
                        : [];

                      return {
                        ...m,
                        content: finalText,
                        followUps: finalFollowUps.length > 0 ? finalFollowUps : m.followUps,
                        isStreaming: false,
                        research: m.research
                          ? {
                              ...m.research,
                              steps: completedSteps,
                              isComplete: true,
                              totalTimeSeconds: (Date.now() - startTime) / 1000,
                            }
                          : undefined,
                      };
                    }),
                  };
                })
              );
            }

            // E. Error from stream
            if (data.type === "error") {
              setConversations((prev) =>
                prev.map((c) => {
                  if (c.id !== convId) return c;
                  return {
                    ...c,
                    messages: c.messages.map((m) => {
                      if (m.id !== assistantMsgId) return m;
                      return {
                        ...m,
                        content:
                          (m.content ? m.content + "\n\n" : "") +
                          `⚠️ **Error during generation:** ${data.message}`,
                        isStreaming: false,
                        research: undefined,
                      };
                    }),
                  };
                })
              );
            }
          } catch (jsonErr) {
            console.error("Error parsing stream chunk:", jsonErr);
          }
        }
      }
    } catch (fetchErr: any) {
      if (fetchErr.name !== "AbortError") {
        console.error(
          "Fetch streaming error:",
          fetchErr instanceof Error ? fetchErr.message : "Unknown request error"
        );
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== convId) return c;
            return {
              ...c,
              messages: c.messages.map((m) => {
                if (m.id !== assistantMsgId) return m;
                return {
                  ...m,
                  content:
                    (m.content ? m.content + "\n\n" : "") +
                    `⚠️ **Connection interrupted:** ${fetchErr.message || "Failed to reach AI service."}`,
                  isStreaming: false,
                };
              }),
            };
          })
        );
      }
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  const handleRegenerateLast = () => {
    if (!activeConversation || activeConversation.messages.length === 0) return;
    const lastUserMsg = [...activeConversation.messages]
      .reverse()
      .find((m) => m.role === "user");
    if (lastUserMsg) {
      handleSendMessage(
        lastUserMsg.content,
        lastUserMsg.attachments,
        settings.enableDeepResearch,
        true
      );
    }
  };

  const hasMessages =
    activeConversation && activeConversation.messages.length > 0;

  return (
    <div className="flex h-screen w-full bg-white dark:bg-zinc-950 overflow-hidden">
      {/* 1. Desktop Sidebar */}
      <div className="hidden md:flex h-full flex-shrink-0">
        <Sidebar
          conversations={conversations}
          activeConversationId={activeConversationId}
          onSelectConversation={handleSelectConversation}
          onNewChat={handleNewChat}
          onDeleteConversation={handleDeleteConversation}
          onRenameConversation={handleRenameConversation}
          onOpenSettings={() => setIsSettingsOpen(true)}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        />
      </div>

      {/* 2. Mobile Sidebar Drawer */}
      {isMobileSidebarOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setIsMobileSidebarOpen(false)}
          />
          <div className="relative w-72 max-w-[80vw] h-full bg-zinc-50 dark:bg-zinc-950 z-10 shadow-2xl">
            <Sidebar
              conversations={conversations}
              activeConversationId={activeConversationId}
              onSelectConversation={handleSelectConversation}
              onNewChat={handleNewChat}
              onDeleteConversation={handleDeleteConversation}
              onRenameConversation={handleRenameConversation}
              onOpenSettings={() => {
                setIsMobileSidebarOpen(false);
                setIsSettingsOpen(true);
              }}
              isCollapsed={false}
              onToggleCollapse={() => setIsMobileSidebarOpen(false)}
            />
          </div>
        </div>
      )}

      {/* 3. Main Center Workspace */}
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-white dark:bg-zinc-950">
        {/* Top Navbar */}
        <header className="h-12 border-b border-zinc-200/80 dark:border-zinc-800/80 px-4 flex items-center justify-between flex-shrink-0 bg-white/80 dark:bg-zinc-950/80 backdrop-blur-md z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Mobile menu trigger */}
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              className="p-1.5 md:hidden rounded-lg text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              title="Open Navigation"
            >
              <Menu className="w-4 h-4" />
            </button>

            {/* Conversation Title & Topic badge */}
            <div className="flex items-center gap-2 truncate">
              <span className="font-medium text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 truncate">
                {activeConversation ? activeConversation.title : "SustainAI Research Assistant"}
              </span>

              {activeConversation?.category && (
                <span className="hidden sm:inline-block font-mono text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/80">
                  {activeConversation.category}
                </span>
              )}
            </div>
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-1.5">
            {/* Active Provider / Configure Key pill */}
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono rounded-lg border transition-colors shadow-sm"
              title="Click to configure API Key & Provider"
            >
              {settings.apiKey?.startsWith("sk-or-") ? (
                <span className="text-purple-700 dark:text-purple-300 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-purple-500" />
                  OpenRouter
                </span>
              ) : settings.apiKey?.startsWith("gsk_") ? (
                <span className="text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Groq LPU
                </span>
              ) : settings.apiKey?.startsWith("sk-") ? (
                <span className="text-blue-700 dark:text-blue-300 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                  OpenAI
                </span>
              ) : (
                <span className="text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Set Key (OpenRouter/Groq/OpenAI)
                </span>
              )}
            </button>

            {/* Quick theme switcher */}
            <button
              type="button"
              onClick={() =>
                handleUpdateSettings({
                  theme: settings.theme === "dark" ? "light" : "dark",
                })
              }
              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              title={`Switch to ${settings.theme === "dark" ? "Light" : "Dark"} mode`}
            >
              {settings.theme === "dark" ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-zinc-600" />
              )}
            </button>

            {/* Export Markdown */}
            {hasMessages && (
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 text-xs text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors border border-zinc-200/80 dark:border-zinc-800"
                title="Export conversation as Markdown"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
              </button>
            )}

            {/* Share conversation button */}
            <button
              type="button"
              onClick={handleShare}
              className="flex items-center gap-1.5 px-2.5 py-1 text-xs text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors border border-zinc-200/80 dark:border-zinc-800"
              title="Copy share link"
            >
              {copiedShare ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-600">Copied</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Share</span>
                </>
              )}
            </button>

            {/* New chat button in navbar */}
            <button
              type="button"
              onClick={handleNewChat}
              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              title="Start New Chat (⌘K)"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Chat Scroll Container */}
        <div className="flex-1 overflow-y-auto">
          {!hasMessages ? (
            <WelcomeScreen
              onSelectQuestion={(q) =>
                handleSendMessage(q, [], settings.enableDeepResearch)
              }
            />
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-900">
              {activeConversation.messages.map((msg, index) => {
                const isLastAssistantMessage =
                  index === activeConversation.messages.length - 1 &&
                  msg.role === "assistant";

                return (
                  <MessageItem
                    key={msg.id}
                    message={msg}
                    onFollowUpSelect={(q) =>
                      handleSendMessage(q, [], settings.enableDeepResearch)
                    }
                    onRegenerate={
                      isLastAssistantMessage ? handleRegenerateLast : undefined
                    }
                    isStreamingThisMessage={isLastAssistantMessage && isStreaming}
                  />
                );
              })}
              <div ref={chatBottomRef} className="h-4" />
            </div>
          )}
        </div>

        {/* Bottom Chat Input Dock */}
        <div className="flex-shrink-0 bg-gradient-to-t from-white via-white dark:from-zinc-950 dark:via-zinc-950 to-transparent pt-2">
          <ChatInput
            onSendMessage={handleSendMessage}
            isStreaming={isStreaming}
            onStopStreaming={handleStopStreaming}
          />
        </div>
      </div>

      {/* 4. Settings & Standards Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        onClearHistory={handleClearHistory}
      />
    </div>
  );
}
