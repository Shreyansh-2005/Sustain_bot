"use client";

import React, { useRef, useState, useEffect } from "react";
import {
  ArrowUp,
  Square,
  Globe,
  Paperclip,
} from "lucide-react";
import { UploadedFile } from "@/types/chat";

interface ChatInputProps {
  onSendMessage: (message: string, attachments: UploadedFile[], enableWebResearch: boolean) => void;
  isStreaming: boolean;
  onStopStreaming?: () => void;
  disabled?: boolean;
}

export function ChatInput({
  onSendMessage,
  isStreaming,
  onStopStreaming,
  disabled,
}: ChatInputProps) {
  const [input, setInput] = useState("");
  const [enableWebResearch, setEnableWebResearch] = useState(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea height
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  }, [input]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isStreaming) {
      onStopStreaming?.();
      return;
    }
    if (!input.trim()) return;

    onSendMessage(input.trim(), [], enableWebResearch);
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto px-4 pb-4 pt-2">
      <form
        onSubmit={handleSubmit}
        className="relative rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 shadow-sm focus-within:ring-2 focus-within:ring-emerald-500/20 focus-within:border-emerald-500/80 transition-all duration-200"
      >
        {/* Text Area */}
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask anything about lifecycle emissions, circular materials, or climate science..."
          disabled={disabled}
          rows={1}
          className="w-full resize-none bg-transparent px-4 py-3 text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none min-h-[52px] max-h-[220px]"
        />

        {/* Bottom Actions Row */}
        <div className="flex items-center justify-between px-3 pb-2.5 pt-1 border-t border-zinc-100/70 dark:border-zinc-800/50">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled
              title="File uploads are disabled; paste relevant text into your question."
              className="flex items-center gap-1.5 px-2 py-1.5 text-xs text-zinc-400 dark:text-zinc-500 rounded-lg cursor-not-allowed"
            >
              <Paperclip className="w-3.5 h-3.5" />
              <span className="text-[11px] font-medium">Uploads disabled</span>
            </button>

            {/* Web Research toggle / indicator */}
            <button
              type="button"
              onClick={() => setEnableWebResearch(!enableWebResearch)}
              className={`flex items-center gap-1.5 px-2 py-1.5 text-xs rounded-lg transition-colors border ${
                enableWebResearch
                  ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200/80 dark:border-emerald-800/80"
                  : "bg-zinc-50 dark:bg-zinc-850 text-zinc-500 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:text-zinc-700"
              }`}
              title="Toggle web research; if verification fails, no researched answer is generated."
            >
              <Globe className={`w-3.5 h-3.5 ${enableWebResearch ? "text-emerald-600 dark:text-emerald-400" : ""}`} />
              <span className="text-[11px] font-medium">
                {enableWebResearch ? "Research Active" : "Fast Mode"}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-zinc-400 hidden md:inline font-mono">
              Press Enter ↵ to search
            </span>

            {/* Submit or Stop Button */}
            {isStreaming ? (
              <button
                type="button"
                onClick={onStopStreaming}
                className="flex items-center justify-center w-8 h-8 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:bg-zinc-800 transition-colors shadow-sm"
                title="Stop generation"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="flex items-center justify-center w-8 h-8 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-zinc-200 dark:disabled:bg-zinc-800 text-white disabled:text-zinc-400 dark:disabled:text-zinc-600 transition-all shadow-sm active:scale-95 disabled:scale-100 disabled:pointer-events-none"
                title="Send query"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </form>

      <p className="text-center text-[11px] text-zinc-400 dark:text-zinc-500 mt-2">
        File analysis is disabled; paste relevant text. Web research is only reported as verified when sources are returned.
      </p>
    </div>
  );
}
