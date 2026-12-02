"use client";

import React, { useState } from "react";
import { ResearchData, ResearchStep } from "@/types/chat";
import {
  Search,
  BookOpen,
  Scale,
  Sparkles,
  ChevronDown,
  CheckCircle2,
  Loader2,
  Compass,
  ExternalLink,
} from "lucide-react";

interface ResearchPanelProps {
  research: ResearchData;
  isStreaming?: boolean;
}

export function ResearchPanel({ research, isStreaming }: ResearchPanelProps) {
  // Default expanded if still streaming or if newly rendered, can be collapsed
  const [isExpanded, setIsExpanded] = useState<boolean>(!research.isComplete);

  const getStepIcon = (label: string, status: ResearchStep["status"]) => {
    if (status === "active") {
      return <Loader2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 animate-spin flex-shrink-0" />;
    }
    if (status === "completed") {
      return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />;
    }

    switch (label.toLowerCase()) {
      case "searching sources":
        return <Search className="w-3.5 h-3.5 text-zinc-400 flex-shrink-0" />;
      case "reading research":
        return <BookOpen className="w-3.5 h-3.5 text-zinc-400 flex-shrink-0" />;
      case "analyzing evidence":
        return <Scale className="w-3.5 h-3.5 text-zinc-400 flex-shrink-0" />;
      case "preparing answer":
        return <Sparkles className="w-3.5 h-3.5 text-zinc-400 flex-shrink-0" />;
      default:
        return <Compass className="w-3.5 h-3.5 text-zinc-400 flex-shrink-0" />;
    }
  };

  const activeStep = research.steps.find((s) => s.status === "active");
  const isAllComplete = research.isComplete && !isStreaming;

  return (
    <div className="mb-4 rounded-xl border border-zinc-200/90 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-zinc-900/50 backdrop-blur-sm overflow-hidden transition-all duration-200">
      {/* Header bar */}
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-between px-3.5 py-2.5 text-left hover:bg-zinc-100/50 dark:hover:bg-zinc-800/40 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center justify-center w-5 h-5 rounded-md bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
            {isAllComplete ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            )}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium text-zinc-800 dark:text-zinc-200">
              {isAllComplete ? "Sustainability Research Completed" : "Synthesizing Evidence..."}
            </span>
            <span className="text-zinc-400">•</span>
            <span className="text-zinc-500 dark:text-zinc-400 font-mono text-[11px]">
              {research.sourcesAnalyzedCount} sources reviewed
            </span>
            {research.totalTimeSeconds > 0 && (
              <>
                <span className="text-zinc-400 hidden sm:inline">•</span>
                <span className="text-zinc-500 dark:text-zinc-400 font-mono text-[11px] hidden sm:inline">
                  {research.totalTimeSeconds.toFixed(1)}s
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-zinc-400">
          <ChevronDown
            className={`w-4 h-4 transition-transform duration-200 ${
              isExpanded ? "transform rotate-180" : ""
            }`}
          />
        </div>
      </button>

      {/* Expanded content */}
      {isExpanded && (
        <div className="px-3.5 pb-3 pt-1 border-t border-zinc-200/50 dark:border-zinc-800/50 space-y-3">
          {/* Active status or step progression */}
          <div className="space-y-2 pt-1">
            {research.steps.map((step) => {
              const isActive = step.status === "active";
              const isCompleted = step.status === "completed";

              return (
                <div
                  key={step.id}
                  className={`flex items-start gap-2.5 text-xs transition-opacity ${
                    isActive
                      ? "opacity-100 font-medium text-zinc-900 dark:text-zinc-100"
                      : isCompleted
                      ? "opacity-85 text-zinc-700 dark:text-zinc-300"
                      : "opacity-40 text-zinc-500"
                  }`}
                >
                  <div className="mt-0.5">{getStepIcon(step.label, step.status)}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px]">{step.label}</span>
                      {step.durationMs && (
                        <span className="font-mono text-[10px] text-zinc-400">
                          {(step.durationMs / 1000).toFixed(2)}s
                        </span>
                      )}
                    </div>
                    {step.detail && (
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-normal truncate">
                        {step.detail}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Search Queries Executed */}
          {research.searchQueries && research.searchQueries.length > 0 && (
            <div className="pt-2 border-t border-zinc-200/60 dark:border-zinc-800/60">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block mb-1.5">
                Databases & Literature Queried
              </span>
              <div className="flex flex-wrap gap-1.5">
                {research.searchQueries.map((query, qIdx) => (
                  <span
                    key={`sq-${qIdx}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-zinc-800/90 border border-zinc-200/80 dark:border-zinc-700/80 text-[11px] text-zinc-600 dark:text-zinc-300 font-mono"
                  >
                    <Search className="w-2.5 h-2.5 text-zinc-400" />
                    <span className="truncate max-w-[260px]">{query}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {research.sourceAccessEvents && research.sourceAccessEvents.length > 0 && (
            <div className="pt-2 border-t border-zinc-200/60 dark:border-zinc-800/60">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block mb-1.5">
                Sources accessed
              </span>
              <div className="space-y-1.5">
                {research.sourceAccessEvents.map((source) => (
                  <div
                    key={source.url}
                    className="rounded-md border border-zinc-200/70 dark:border-zinc-800 px-2 py-1.5 text-[11px]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-zinc-700 dark:text-zinc-300">
                        {source.title}
                      </span>
                      <a
                        href={source.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-zinc-400 hover:text-emerald-600 dark:hover:text-emerald-400"
                        aria-label={`Open ${source.title}`}
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <p className="mt-0.5 text-zinc-500 dark:text-zinc-400">
                      {source.discoverySource} · {source.status}
                      {source.format ? ` (${source.format})` : ""}
                      {source.pageCount ? ` · ${source.pageCount} pages` : ""}
                      {source.tableCount ? ` · ${source.tableCount} tables` : ""}
                    </p>
                    <p className="mt-0.5 text-zinc-500 dark:text-zinc-400">
                      {source.note}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {research.evidenceEvents && research.evidenceEvents.length > 0 && (
            <div className="pt-2 border-t border-zinc-200/60 dark:border-zinc-800/60">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block mb-1.5">
                Extracted evidence decisions
              </span>
              <div className="space-y-1.5">
                {research.evidenceEvents.map((evidence, index) => (
                  <div
                    key={`${evidence.sourceUrl}-${evidence.indicator}-${evidence.alternative}-${index}`}
                    className="rounded-md border border-zinc-200/70 dark:border-zinc-800 px-2 py-1.5 text-[11px]"
                  >
                    <p className="text-zinc-700 dark:text-zinc-300">
                      <span className="font-semibold uppercase">{evidence.status}</span>
                      {" · "}{evidence.alternative} / {evidence.indicator}
                      {evidence.value !== undefined
                        ? `: ${evidence.value}${evidence.unit ? ` ${evidence.unit}` : ""}`
                        : ""}
                    </p>
                    <p className="mt-0.5 text-zinc-500 dark:text-zinc-400">
                      {evidence.sourceTitle} · {evidence.location}
                    </p>
                    <p className="mt-0.5 text-zinc-500 dark:text-zinc-400">
                      {evidence.reason}
                    </p>
                    {evidence.excerpt && (
                      <p className="mt-0.5 italic text-zinc-500 dark:text-zinc-400 line-clamp-2">
                        “{evidence.excerpt}”
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
