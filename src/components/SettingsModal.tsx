"use client";

import React from "react";
import { UserSettings } from "@/types/chat";
import { X, Check, Sliders, Moon, Sun, Laptop, ShieldCheck, Database, Trash2 } from "lucide-react";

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
              SustainAI Settings & Standards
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
          {/* AI Provider Key (OpenRouter, Groq, or OpenAI) */}
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/80 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                AI Provider & API Key
              </label>
              {settings.apiKey?.startsWith("sk-or-") ? (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 border border-purple-300 dark:border-purple-800 font-semibold">
                  🌐 OpenRouter
                </span>
              ) : settings.apiKey?.startsWith("gsk_") ? (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 font-semibold">
                  ⚡ Groq (Llama 3.3 70B)
                </span>
              ) : settings.apiKey?.startsWith("sk-") ? (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-300 dark:border-blue-800 font-semibold">
                  🌿 OpenAI (GPT-4o)
                </span>
              ) : (
                <span className="text-[10px] text-zinc-400 font-mono">OpenRouter / Groq / OpenAI</span>
              )}
            </div>

            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Paste your key below (auto-detects <strong>OpenRouter</strong> <code className="text-purple-600 font-mono text-[10px]">sk-or-v1-...</code>, <strong>Groq</strong> <code className="text-emerald-600 font-mono text-[10px]">gsk_...</code>, or <strong>OpenAI</strong> <code className="text-blue-600 font-mono text-[10px]">sk-...</code>):
            </p>

            <input
              type="password"
              placeholder="Paste your key here (sk-or-v1-..., gsk_..., or sk-...)"
              value={settings.apiKey || ""}
              onChange={(e) => onUpdateSettings({ apiKey: e.target.value })}
              className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg px-3 py-2 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-emerald-500"
            />
            <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
              Local-only prototype: keys entered here stay in memory until reload and are sent to the configured AI provider. Do not expose this server through a LAN, tunnel, or shared device.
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

          {/* LCA Standard */}
          <div>
            <label className="font-semibold text-zinc-900 dark:text-zinc-100 block mb-1">
              Preferred LCA & Accounting Standard
            </label>
            <p className="text-[11px] text-zinc-500 mb-2">
              Configures boundaries for cradle-to-grave, cradle-to-gate, and cut-off rules.
            </p>
            <select
              value={settings.lcaStandard}
              onChange={(e) => onUpdateSettings({ lcaStandard: e.target.value as any })}
              className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="ISO 14040/44">ISO 14040/14044 (Comparative LCA Framework)</option>
              <option value="GHG Protocol">GHG Protocol (Corporate Standard Scopes 1-3)</option>
              <option value="EN 15804">EN 15804+A2 (Construction Products EPDs)</option>
              <option value="IPCC AR6">IPCC AR6 (GWP-100 Climate Metrics)</option>
            </select>
          </div>

          {/* Regional Grid Carbon Intensity */}
          <div>
            <label className="font-semibold text-zinc-900 dark:text-zinc-100 block mb-1">
              Electricity Grid Emissions Baseline
            </label>
            <p className="text-[11px] text-zinc-500 mb-2">
              Used when calculating operational phase emissions for electric mobility and manufacturing.
            </p>
            <select
              value={settings.gridCarbonIntensity}
              onChange={(e) => onUpdateSettings({ gridCarbonIntensity: e.target.value as any })}
              className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="Global (440g CO2/kWh)">Global Average (440g CO2/kWh)</option>
              <option value="EU Grid (230g CO2/kWh)">European Union Grid Average (230g CO2/kWh)</option>
              <option value="US Grid (380g CO2/kWh)">United States Grid Average (380g CO2/kWh)</option>
              <option value="Clean/Renewable (25g CO2/kWh)">100% Clean / Hydro-Wind-Solar (25g CO2/kWh)</option>
            </select>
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
