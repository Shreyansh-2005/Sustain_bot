"use client";

import React from "react";
import { Citation } from "@/types/chat";
import { ExternalLink, BookOpen, FileSpreadsheet, FileText, CheckCircle2 } from "lucide-react";

interface CitationListProps {
  citations: Citation[];
  activeCitationId?: number | null;
  onCitationSelect?: (citationId: number) => void;
}

export function CitationList({
  citations,
  activeCitationId,
  onCitationSelect,
}: CitationListProps) {
  if (!citations || citations.length === 0) return null;

  const getSourceIcon = (type?: Citation["type"]) => {
    switch (type) {
      case "journal":
        return <BookOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />;
      case "report":
        return <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />;
      case "lca-database":
      case "dataset":
        return <FileSpreadsheet className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />;
      case "epd":
      case "standard":
        return <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />;
      default:
        return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />;
    }
  };

  const getSourceTypeBadge = (type?: Citation["type"]) => {
    switch (type) {
      case "journal":
        return "Journal Article";
      case "report":
        return "Report";
      case "lca-database":
        return "LCI Database";
      case "dataset":
        return "Dataset";
      case "epd":
        return "EPD";
      case "standard":
        return "Standard";
      default:
        return "Web Source";
    }
  };

  return (
    <div className="mt-5 pt-4 border-t border-zinc-200 dark:border-zinc-800">
      <div className="flex items-center justify-between mb-3">
        <h4 className="text-xs font-semibold tracking-wide text-zinc-500 dark:text-zinc-400 uppercase flex items-center gap-1.5">
          <BookOpen className="w-3.5 h-3.5" />
          <span>Sources & Citations</span>
          <span className="font-mono text-[10px] text-zinc-400">({citations.length})</span>
        </h4>
        <span className="text-[11px] text-zinc-400 dark:text-zinc-500 hidden sm:inline">
          Click citation badge or card to inspect
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {citations.map((cite) => {
          const isActive = activeCitationId === cite.id;

          return (
            <div
              key={`citation-${cite.id}`}
              id={`citation-card-${cite.id}`}
              onClick={() => onCitationSelect?.(cite.id)}
              className={`group flex flex-col justify-between p-3 rounded-lg border text-left transition-all duration-200 cursor-pointer ${
                isActive
                  ? "border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40 shadow-sm ring-1 ring-emerald-500"
                  : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 hover:border-zinc-300 dark:hover:border-zinc-700 hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40"
              }`}
            >
              <div>
                {/* Header with index, type badge, and external link */}
                <div className="flex items-center justify-between gap-1.5 mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center justify-center w-4 h-4 rounded text-[10px] font-mono font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">
                      {cite.id}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                      {getSourceIcon(cite.type)}
                      <span>{getSourceTypeBadge(cite.type)}</span>
                    </span>
                  </div>

                  <a
                    href={cite.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="text-zinc-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors p-0.5"
                    title="Open external publication"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                {/* Title */}
                <h5 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2 leading-snug group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                  {cite.title}
                </h5>

                {/* Source & Year */}
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 truncate">
                  {cite.source} • <span className="font-mono">{cite.year}</span>
                </p>
                {cite.accessStatus && (
                  <p className="text-[10px] text-zinc-400 dark:text-zinc-500 mt-1">
                    Accessed: {cite.accessStatus}
                    {cite.accessFormat ? ` (${cite.accessFormat})` : ""}
                    {cite.pageCount ? ` · ${cite.pageCount} pages` : ""}
                    {cite.tableCount ? ` · ${cite.tableCount} tables` : ""}
                  </p>
                )}

                {/* Key Findings Snippet */}
                {cite.snippet && (
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-2 line-clamp-2 leading-relaxed bg-zinc-50 dark:bg-zinc-950/50 p-1.5 rounded border border-zinc-100 dark:border-zinc-800/60">
                    &ldquo;{cite.snippet}&rdquo;
                  </p>
                )}
              </div>

              {cite.doi && (
                <div className="mt-2 pt-1.5 border-t border-zinc-100 dark:border-zinc-800/60 flex items-center justify-between text-[10px] text-zinc-400 font-mono">
                  <span>DOI: {cite.doi}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
