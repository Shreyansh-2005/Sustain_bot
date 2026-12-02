"use client";

import React from "react";
import { UserSettings } from "@/types/chat";
import { X, Sliders, Moon, Sun, Laptop, Trash2 } from "lucide-react";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: UserSettings;
  onUpdateSettings: (newSettings: Partial<UserSettings>) => void;
  onClearHistory: () => void;
}

export function SettingsModal({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onClearHistory,
}: SettingsModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="w-full max-w-md bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xl overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-100 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
              SustainAI Settings
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 p-1 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content body */}
        <div className="p-5 space-y-5 text-xs text-zinc-700 dark:text-zinc-300 max-h-[75vh] overflow-y-auto">
          {/* AI Provider */}
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/80 space-y-2.5">
            <label className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                AI Provider
            </label>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Provider credentials are read only by the server from{" "}
              <code className="font-mono text-[10px]">.env.local</code>. Priority:
              OpenRouter, then Groq, then OpenAI.
            </p>
          </div>

          {/* Appearance / Theme */}
          <div>
            <label className="font-semibold text-zinc-900 dark:text-zinc-100 block mb-2">
              Appearance Theme
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: "light", label: "Light", icon: Sun },
                { id: "dark", label: "Dark", icon: Moon },
                { id: "system", label: "System", icon: Laptop },
              ].map((themeOption) => {
                const Icon = themeOption.icon;
                const isSelected = settings.theme === themeOption.id;
                return (
                  <button
                    key={themeOption.id}
                    type="button"
                    onClick={() => onUpdateSettings({ theme: themeOption.id as any })}
                    className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg border text-xs font-medium transition-colors ${
                      isSelected
                        ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold"
                        : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{themeOption.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Deep Research Toggle */}
          <div className="flex items-center justify-between py-2 border-t border-zinc-100 dark:border-zinc-800">
            <div>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100 block">
                Deep Evidence Synthesis
              </span>
              <span className="text-[11px] text-zinc-500">
                Uses configured web search or Crossref abstracts when available.
              </span>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings({ enableDeepResearch: !settings.enableDeepResearch })}
              className={`w-10 h-6 flex items-center rounded-full p-1 transition-colors ${
                settings.enableDeepResearch ? "bg-emerald-600 justify-end" : "bg-zinc-300 dark:bg-zinc-700 justify-start"
              }`}
            >
              <div className="w-4 h-4 rounded-full bg-white shadow-sm" />
            </button>
          </div>

          {/* Data Management */}
          <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800">
            <span className="font-semibold text-zinc-900 dark:text-zinc-100 block mb-1">
              Data & Conversations
            </span>
            <button
              type="button"
              onClick={() => {
                if (confirm("Are you sure you want to clear all research conversation history?")) {
                  onClearHistory();
                  onClose();
                }
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 border border-red-200 dark:border-red-900/60 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear all chat history</span>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-zinc-50 dark:bg-zinc-950/60 border-t border-zinc-100 dark:border-zinc-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium hover:bg-zinc-800 transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
