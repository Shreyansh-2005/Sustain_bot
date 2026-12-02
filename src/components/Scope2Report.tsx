"use client";

import React, { useState } from "react";
import gwpTable from "@/data/gwp-factors.v1.json";
import {
  Scope2Action,
  Scope2ConversationState,
  Scope2FactorOption,
} from "@/types/chat";

interface Scope2ReportProps {
  state?: Scope2ConversationState;
  factorOptions?: Scope2FactorOption[];
  onAction: (action: Scope2Action) => void;
  disabled?: boolean;
}

const CUSTOM_FACTOR_UNITS = [
  "tCO2/MWh",
  "kg CO2/kWh",
  "g CO2/kWh",
  "tCO2e/MWh",
  "kg CO2e/kWh",
  "g CO2e/kWh",
];

export function Scope2Report({
  state,
  factorOptions,
  onAction,
  disabled,
}: Scope2ReportProps) {
  const [customFactorOpen, setCustomFactorOpen] = useState(false);
  const [customFactorValue, setCustomFactorValue] = useState("");
  const [customFactorUnit, setCustomFactorUnit] = useState(CUSTOM_FACTOR_UNITS[0]);
  const gwpSource = state ? gwpTable.editions[state.gwpEdition] : undefined;

  const submitCustomFactor = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = Number(customFactorValue);
    if (!Number.isFinite(value) || value <= 0) return;
    onAction({
      type: "provide-own-factor",
      value,
      unit: customFactorUnit,
    });
    setCustomFactorOpen(false);
    setCustomFactorValue("");
  };

  return (
    <>
      {factorOptions && factorOptions.length > 0 && (
        <section className="mt-4 rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/50 dark:bg-emerald-950/20 p-4">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Choose an electricity factor
          </h3>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            No factor is assumed. Choose a sourced row, provide your own factor, or type the plant&apos;s region and reporting year if you need another source checked.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {factorOptions.map((option) => {
              if (!("value" in option)) {
                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setCustomFactorOpen((open) => !open)}
                    className="rounded-lg border border-dashed border-zinc-400 dark:border-zinc-600 px-3 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:border-emerald-500 disabled:opacity-50"
                  >
                    {option.label}
                  </button>
                );
              }
              return (
                <button
                  key={option.id}
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    onAction({ type: "select-factor", factorId: option.id })
                  }
                  className="min-w-[220px] max-w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-left text-xs hover:border-emerald-500 disabled:opacity-50"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {option.label}
                    </span>
                    {option.recommended && (
                      <span className="rounded-full bg-emerald-100 dark:bg-emerald-900/60 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-200">
                        Recommended
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block font-mono text-zinc-800 dark:text-zinc-200">
                    {option.displayValue || option.value} {option.unit}
                  </span>
                  <span className="mt-1 block text-zinc-500 dark:text-zinc-400">
                    {option.source} · {option.year} · {option.version}
                  </span>
                </button>
              );
            })}
          </div>
          {customFactorOpen && (
            <form
              onSubmit={submitCustomFactor}
              className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-3"
            >
              <label className="flex flex-col gap-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                Your factor value
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={customFactorValue}
                  onChange={(event) => setCustomFactorValue(event.target.value)}
                  className="w-36 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2 py-1.5 text-xs text-zinc-900 dark:text-zinc-100"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                Unit
                <select
                  value={customFactorUnit}
                  onChange={(event) => setCustomFactorUnit(event.target.value)}
                  className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2 py-1.5 text-xs text-zinc-900 dark:text-zinc-100"
                >
                  {CUSTOM_FACTOR_UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                disabled={disabled}
                className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                Calculate with my value
              </button>
            </form>
          )}
        </section>
      )}

      {state && (
        <section className="mt-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Assumptions
            </h3>
            {state.status === "complete" && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onAction({ type: "change-factor" })}
                className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline disabled:opacity-50"
              >
                Change factor
              </button>
            )}
          </div>
          <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">Electricity</dt>
              <dd className="font-medium text-zinc-800 dark:text-zinc-200">
                {state.electricity.value.toLocaleString("en-US")} {state.electricity.unit} · user-provided
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">Grid region</dt>
              <dd className="font-medium text-zinc-800 dark:text-zinc-200">
                {state.region || "Not specified"}
              </dd>
            </div>
            {state.reportingYear && (
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">Reporting year</dt>
                <dd className="font-medium text-zinc-800 dark:text-zinc-200">
                  {state.reportingYear} · user-provided
                </dd>
              </div>
            )}
            {state.factor && (
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">Emission factor</dt>
                <dd className="font-medium text-zinc-800 dark:text-zinc-200">
                  {state.factor.displayValue || state.factor.value} {state.factor.unit} · {state.factor.userProvided ? "user-provided" : "retrieved"}
                  <br />
                  {state.factor.sourceUrl ? (
                    <a
                      href={state.factor.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="underline underline-offset-2"
                    >
                      {state.factor.source}
                    </a>
                  ) : (
                    state.factor.source
                  )}
                  {" · "}{state.factor.year} · {state.factor.version}
                </dd>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">GWP, 100-year horizon</dt>
                <dd className="font-medium text-zinc-800 dark:text-zinc-200">
                  {state.gwpEdition} ·{" "}
                  {gwpSource && (
                    <>
                      <a
                        href={gwpSource.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="underline underline-offset-2"
                      >
                        {gwpSource.source}
                      </a>
                      {" · "}{gwpSource.year} · {gwpSource.version}
                    </>
                  )}
                  <br />
                  {state.factor?.unit === "tCO2e/MWh"
                    ? "Grid factor is already expressed as CO2e; GWP does not change this result."
                    : "CO2-only factor; GWP does not change this Scope 2 result."}
                </dd>
              </div>
              {state.status === "complete" && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onAction({ type: "change-gwp" })}
                  className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline disabled:opacity-50"
                >
                  Change
                </button>
              )}
            </div>
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">Framework</dt>
              <dd className="font-medium text-zinc-800 dark:text-zinc-200">
                {state.framework} · default
              </dd>
            </div>
          </dl>
          {state.status === "choosing-gwp" && (
            <div className="mt-3 flex gap-2">
              {(["AR5", "AR6"] as const).map((edition) => (
                <button
                  key={edition}
                  type="button"
                  disabled={disabled}
                  onClick={() => onAction({ type: "select-gwp", edition })}
                  className="rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs hover:border-emerald-500 disabled:opacity-50"
                >
                  {edition} · 100-year
                </button>
              ))}
            </div>
          )}
          {state.warning && (
            <p className="mt-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
              {state.warning}
            </p>
          )}
          {state.status === "awaiting-factor" && (
            <p className="mt-3 text-xs text-amber-700 dark:text-amber-400">
              Factor selection is required before calculating; no default was substituted.
            </p>
          )}
        </section>
      )}
    </>
  );
}
