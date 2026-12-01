"use client";

import React from "react";
import { ArrowUpRight, Sparkles } from "lucide-react";

interface FollowUpQuestionsProps {
  questions?: string[];
  onSelect: (question: string) => void;
  disabled?: boolean;
}

export function FollowUpQuestions({
  questions,
  onSelect,
  disabled,
}: FollowUpQuestionsProps) {
  if (!questions || questions.length === 0) return null;

  return (
    <div className="mt-4 pt-3 border-t border-zinc-100 dark:border-zinc-800/60">
      <div className="flex items-center gap-1.5 mb-2.5">
        <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Explore Follow-Up Research
        </span>
      </div>

      <div className="flex flex-col sm:flex-row flex-wrap gap-2">
        {questions.map((q, idx) => (
          <button
            key={`followup-${idx}`}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(q)}
            className="group inline-flex items-center justify-between gap-2 px-3 py-2 text-xs text-left rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:border-emerald-500/60 hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 transition-all shadow-sm active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none"
          >
            <span className="flex-1 font-medium">{q}</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 flex-shrink-0" />
          </button>
        ))}
      </div>
    </div>
  );
}
