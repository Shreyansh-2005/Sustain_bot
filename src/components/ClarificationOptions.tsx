"use client";

import React from "react";
import { ArrowRight, MessageCircle } from "lucide-react";
import { ClarificationPrompt } from "@/types/chat";

interface ClarificationOptionsProps {
  prompt: ClarificationPrompt;
  onSelect: (value: string) => void;
  disabled?: boolean;
}

export function ClarificationOptions({
  prompt,
  onSelect,
  disabled,
}: ClarificationOptionsProps) {
  return (
    <section
      aria-label="Clarification options"
      className="mt-4 rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/50 dark:bg-emerald-950/20 p-3"
    >
      <div className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-200">
        <MessageCircle className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        <span>{prompt.question}</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {prompt.options.map((option) => (
          <button
            key={`${option.label}-${option.value}`}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(option.value)}
            className="group inline-flex min-h-10 items-center gap-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors hover:border-emerald-500 hover:text-emerald-800 dark:hover:text-emerald-300 disabled:pointer-events-none disabled:opacity-50"
          >
            <span>{option.label}</span>
            <ArrowRight className="h-3 w-3 shrink-0 text-zinc-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400" />
          </button>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
        You can also type a different answer below.
      </p>
    </section>
  );
}
