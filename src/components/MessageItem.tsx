"use client";

import React, { useState } from "react";
import { Message, Scope2Action } from "@/types/chat";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { ClarificationOptions } from "./ClarificationOptions";
import { ResearchPanel } from "./ResearchPanel";
import { CitationList } from "./CitationList";
import { FollowUpQuestions } from "./FollowUpQuestions";
import { Scope2Report } from "./Scope2Report";
import {
  Copy,
  Check,
  RotateCcw,
  Leaf,
  User,
  FileText,
  Share2,
  Sparkles,
} from "lucide-react";

interface MessageItemProps {
  message: Message;
  onFollowUpSelect?: (question: string) => void;
  onClarificationSelect?: (value: string) => void;
  onScope2Action?: (action: Scope2Action) => void;
  onRegenerate?: () => void;
  isStreamingThisMessage?: boolean;
}

export function MessageItem({
  message,
  onFollowUpSelect,
  onClarificationSelect,
  onScope2Action,
  onRegenerate,
  isStreamingThisMessage,
}: MessageItemProps) {
  const [copied, setCopied] = useState(false);
  const [activeCitationId, setActiveCitationId] = useState<number | null>(null);

  const isUser = message.role === "user";

  const handleCopy = () => {
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCitationClick = (citationId: number) => {
    setActiveCitationId((prev) => (prev === citationId ? null : citationId));
    // Smooth scroll to citation card if available
    const el = document.getElementById(`citation-card-${citationId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  if (isUser) {
    return (
      <div className="py-4 px-4 sm:px-6 flex justify-end">
        <div className="max-w-2xl bg-zinc-100 dark:bg-zinc-800/90 text-zinc-900 dark:text-zinc-100 rounded-2xl px-4 py-3 border border-zinc-200/80 dark:border-zinc-700/70 shadow-sm">
          {/* User message text */}
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{message.content}</p>

          {/* User attachments if any */}
          {message.attachments && message.attachments.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2.5 pt-2 border-t border-zinc-200/70 dark:border-zinc-700/70">
              {message.attachments.map((file) => (
                <div
                  key={file.id}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white dark:bg-zinc-900 text-xs font-mono text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700"
                >
                  <FileText className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  <span className="truncate max-w-[140px]">{file.name}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Assistant Message
  return (
    <div className="py-6 px-4 sm:px-6 border-b border-zinc-100/80 dark:border-zinc-900/60 bg-transparent">
      <div className="max-w-3xl mx-auto">
        {/* Assistant Header Avatar & Label */}
        <div className="flex items-center justify-between mb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-lg bg-emerald-600 flex items-center justify-center text-white shadow-sm flex-shrink-0">
              <Leaf className="w-3.5 h-3.5" />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                SustainAI
              </span>
              <span className="text-[10px] font-mono font-medium px-1.5 py-0.2 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-700">
                LCA Science
              </span>
            </div>
          </div>

          {/* Action buttons (Copy, Regenerate) */}
          {!isStreamingThisMessage && message.content && (
            <div className="flex items-center gap-1 opacity-80 hover:opacity-100 transition-opacity">
              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center gap-1 px-2 py-1 text-[11px] text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-md transition-colors"
                title="Copy markdown content"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span className="hidden sm:inline">Copy</span>
                  </>
                )}
              </button>

              {onRegenerate && (
                <button
                  type="button"
                  onClick={onRegenerate}
                  className="flex items-center gap-1 px-2 py-1 text-[11px] text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-md transition-colors"
                  title="Regenerate response"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span className="hidden sm:inline">Regenerate</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* 1. Research activity panel (if research was performed) */}
        {message.research && (
          <ResearchPanel
            research={message.research}
            isStreaming={isStreamingThisMessage}
          />
        )}

        {/* 2. Main Markdown Content */}
        <div className="prose prose-sm dark:prose-invert max-w-none text-zinc-800 dark:text-zinc-200 leading-relaxed">
          <MarkdownRenderer
            content={message.content}
            onCitationClick={handleCitationClick}
            activeCitationId={activeCitationId}
          />

          {/* Streaming blinking cursor */}
          {isStreamingThisMessage && (
            <span className="inline-block w-2 h-4 ml-1 bg-emerald-500 animate-pulse align-middle" />
          )}
        </div>

        {message.clarification && (
          <ClarificationOptions
            prompt={message.clarification}
            onSelect={(value) => onClarificationSelect?.(value)}
            disabled={isStreamingThisMessage}
          />
        )}

        <Scope2Report
          state={message.scope2State}
          factorOptions={message.scope2FactorOptions}
          onAction={(action) => onScope2Action?.(action)}
          disabled={isStreamingThisMessage}
        />

        {/* 3. Citations & Sources Grid */}
        {message.citations && message.citations.length > 0 && !isStreamingThisMessage && (
          <CitationList
            citations={message.citations}
            activeCitationId={activeCitationId}
            onCitationSelect={handleCitationClick}
          />
        )}

        {/* 4. Follow-up research queries */}
        {message.followUps && message.followUps.length > 0 && !isStreamingThisMessage && (
          <FollowUpQuestions
            questions={message.followUps}
            onSelect={(q) => onFollowUpSelect?.(q)}
          />
        )}
        {message.followUpError && !isStreamingThisMessage && (
          <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
            {message.followUpError}
          </p>
        )}
      </div>
    </div>
  );
}
