"use client";

import React from "react";
import { SUGGESTED_QUESTIONS } from "@/lib/mockData";
import {
  Leaf,
  Layers,
  ArrowRight,
  Flame,
  Zap,
  Package,
  Recycle,
  Factory,
  ShieldCheck,
} from "lucide-react";

interface WelcomeScreenProps {
  onSelectQuestion: (questionText: string) => void;
}

export function WelcomeScreen({ onSelectQuestion }: WelcomeScreenProps) {
  const getQuestionIcon = (idx: number) => {
    switch (idx) {
      case 0:
        return <Zap className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 1:
        return <Package className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 2:
        return <Factory className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 3:
        return <Recycle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      default:
        return <Leaf className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
    }
  };

  return (
    <div className="flex-1 flex flex-col items-center justify-center max-w-3xl mx-auto px-4 py-8 sm:py-12 w-full animate-in fade-in duration-300">
      {/* Brand Header */}
      <div className="text-center mb-8 sm:mb-10">
        <div className="inline-flex items-center justify-center p-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/80 mb-4 shadow-sm">
          <Leaf className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />
        </div>

        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 flex items-center justify-center gap-2">
          <span>SustainAI</span>
          <span className="text-xs font-mono font-medium px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            Research v2.4
          </span>
        </h1>

        <p className="mt-2.5 text-sm sm:text-base text-zinc-600 dark:text-zinc-400 max-w-lg mx-auto leading-relaxed">
          Specialized intelligence for lifecycle assessment (LCA), supply chain emissions, circular materials, and environmental impact science.
        </p>

        {/* Subtle trust badge pills */}
        <div className="flex flex-wrap items-center justify-center gap-2 mt-4 text-xs text-zinc-500 dark:text-zinc-400 font-mono">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/80">
            <ShieldCheck className="w-3 h-3 text-emerald-600" />
            ISO 14040/44 Compliant
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/80">
            GHG Protocol Scopes 1-3
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/80">
            Peer-Reviewed Citations
          </span>
        </div>
      </div>

      {/* Suggested Questions Grid */}
      <div className="w-full">
        <div className="flex items-center justify-between mb-3 px-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
            Suggested Research Questions
          </span>
          <span className="text-[11px] text-zinc-400 font-mono hidden sm:inline">
            Click any prompt to start analysis
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
          {SUGGESTED_QUESTIONS.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectQuestion(item.question)}
              className="group flex flex-col justify-between p-3.5 sm:p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-left hover:border-emerald-500/70 hover:bg-emerald-50/20 dark:hover:bg-emerald-950/10 transition-all duration-200 shadow-sm active:scale-[0.99]"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 font-mono">
                    {getQuestionIcon(idx)}
                    <span>{item.tag}</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-zinc-300 dark:text-zinc-600 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-all" />
                </div>
                <h3 className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 leading-snug group-hover:text-emerald-800 dark:group-hover:text-emerald-300 transition-colors">
                  {item.question}
                </h3>
              </div>

              <p className="text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 mt-2 leading-relaxed">
                {item.description}
              </p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
