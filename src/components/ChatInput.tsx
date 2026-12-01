"use client";

import React, { useRef, useState, useEffect } from "react";
import {
  ArrowUp,
  Square,
  Globe,
  Paperclip,
  X,
  FileText,
  Sparkles,
  HelpCircle,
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
  const [attachments, setAttachments] = useState<UploadedFile[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
    if (!input.trim() && attachments.length === 0) return;

    onSendMessage(input.trim(), attachments, enableWebResearch);
    setInput("");
    setAttachments([]);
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

  // Mock file selection (e.g. Environmental Product Declaration PDF, LCA dataset CSV)
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const newFiles: UploadedFile[] = Array.from(e.target.files).map((f) => ({
        id: `file-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        name: f.name,
        size: `${(f.size / 1024).toFixed(1)} KB`,
        type: f.type || "application/pdf",
      }));
      setAttachments((prev) => [...prev, ...newFiles]);
    }
  };

  const removeAttachment = (fileId: string) => {
    setAttachments((prev) => prev.filter((f) => f.id !== fileId));
  };

  return (
    <div className="w-full max-w-3xl mx-auto px-4 pb-4 pt-2">
      <form
        onSubmit={handleSubmit}
        className="relative rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 shadow-sm focus-within:ring-2 focus-within:ring-emerald-500/20 focus-within:border-emerald-500/80 transition-all duration-200"
      >
        {/* Attachment chips */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-3.5 pt-3 pb-1 border-b border-zinc-100 dark:border-zinc-800/80">
            {attachments.map((file) => (
              <div
                key={file.id}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-zinc-800 text-xs text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700/80"
              >
                <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="font-medium truncate max-w-[150px]">{file.name}</span>
                <span className="text-[10px] text-zinc-400 font-mono">({file.size})</span>
                <button
                  type="button"
                  onClick={() => removeAttachment(file.id)}
                  className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 ml-1 p-0.5 rounded"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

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
            {/* File upload hidden input and button */}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.csv,.json,.xlsx,.txt"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Upload EPD, LCA dataset, or research report"
              className="flex items-center gap-1.5 px-2 py-1.5 text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
            >
              <Paperclip className="w-3.5 h-3.5" />
              <span className="hidden sm:inline text-[11px] font-medium">Attach EPD / Data</span>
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
              title="Toggle Live Web Research & LCA Database verification"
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
                disabled={!input.trim() && attachments.length === 0}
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
        SustainAI synthesizes verified scientific literature & ISO 14040 lifecycle assessments. Always verify critical emissions data.
      </p>
    </div>
  );
}
