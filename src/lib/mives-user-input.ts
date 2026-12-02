import {
  calculateValueFunction,
  executeMivesScore,
  MivesCalculationInput,
} from "./mives";

export interface UserMivesValueFunctionInput {
  indicatorName: string;
  unit?: string;
  value: number;
  direction: "increasing" | "decreasing";
  curveShape: "convex" | "concave" | "linear" | "s-shaped";
  xMax: number;
  xMin: number;
  C?: number;
  K?: number;
  P?: number;
}

export type ParsedUserMivesValueFunction =
  | { kind: "not-requested" }
  | { kind: "missing"; fields: string[] }
  | { kind: "complete"; input: UserMivesValueFunctionInput };

export function isUserMivesFullAssessmentRequest(text: string): boolean {
  return (
    /\b(?:full|complete|entire)\s+(?:MIVES\s+)?assessment\b/i.test(text) ||
    (/\bMIVES\b/i.test(text) &&
      /\b(?:alternatives?|options?)\b/i.test(text) &&
      /\bweights?\b/i.test(text) &&
      /\bX\s*max\b/i.test(text) &&
      /\bX\s*min\b/i.test(text))
  );
}

function parseNumber(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value.replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parameter(text: string, name: string): number | undefined {
  const parameterPattern =
    name.toLowerCase() === "xmax"
      ? "X\\s*max"
      : name.toLowerCase() === "xmin"
        ? "X\\s*min"
        : name;
  const match = text.match(
    new RegExp(`\\b${parameterPattern}\\s*[:=]\\s*(-?\\d[\\d,]*(?:\\.\\d+)?)`, "i")
  );
  return parseNumber(match?.[1]);
}

export function parseUserMivesValueFunction(
  text: string
): ParsedUserMivesValueFunction {
  if (
    !/\bMIVES\b/i.test(text) ||
    !/\b(?:value\s*function|V\s*\(\s*x\s*\))/i.test(text) ||
    !/\b(?:calculate|compute|evaluate|work\s+out)\b/i.test(text)
  ) {
    return { kind: "not-requested" };
  }

  const direction = text.match(/\b(increasing|decreasing)\b/i)?.[1]?.toLowerCase();
  const curve = text.match(/\b(s[- ]shaped|convex|concave|linear)\b/i)?.[1]?.toLowerCase().replace(" ", "-");
  const xMax = parameter(text, "Xmax");
  const xMin = parameter(text, "Xmin");
  const C = parameter(text, "C");
  const K = parameter(text, "K");
  const P = parameter(text, "P");

  const firstParameterIndex = text.search(/\b(?:X\s*max|X\s*min|C|K|P)\s*[:=]/i);
  const valuePrefix = firstParameterIndex >= 0 ? text.slice(0, firstParameterIndex) : text;
  const namedValue = valuePrefix.match(
    /\b(?:cost|value|AP)\b(?:\s+(?:is|of|=|:))?\s*(?:Rs\.?|INR|₹)?\s*(-?\d[\d,]*(?:\.\d+)?)/i
  );
  const fallbackValue = valuePrefix.match(/-?\d[\d,]*(?:\.\d+)?/);
  const value = parseNumber(namedValue?.[1] || fallbackValue?.[0]);
  const unit = valuePrefix.match(/\b(Rs\.?|INR)\b/i)?.[1]?.replace(/\.$/, "");
  const nameMatch = valuePrefix.match(/\bfor\s+(?:a|an)\s+(.+?)\s+of\s+(?:Rs\.?|INR)\b/i);
  const indicatorName =
    nameMatch?.[1]?.trim() ||
    valuePrefix.match(/\b(AP)\b/i)?.[1] ||
    "Indicator";

  const missingFields: string[] = [];
  if (value === undefined) missingFields.push("indicator value");
  if (!direction) missingFields.push("direction (increasing or decreasing)");
  if (!curve) missingFields.push("curve shape");
  if (xMax === undefined) missingFields.push("Xmax");
  if (xMin === undefined) missingFields.push("Xmin");
  if (curve && curve !== "linear") {
    if (C === undefined) missingFields.push("C");
    else if (C <= 0) missingFields.push("C (must be positive)");
    if (K === undefined) missingFields.push("K");
    else if (K <= 0) missingFields.push("K (must be positive)");
    if (P === undefined) missingFields.push("P");
    else if (P <= 0) missingFields.push("P (must be positive)");
  }
  if (missingFields.length > 0) {
    return { kind: "missing", fields: missingFields };
  }

  return {
    kind: "complete",
    input: {
      indicatorName,
      ...(unit ? { unit } : {}),
      value: value!,
      direction: direction as "increasing" | "decreasing",
      curveShape: curve as UserMivesValueFunctionInput["curveShape"],
      xMax: xMax!,
      xMin: xMin!,
      ...(C !== undefined ? { C } : {}),
      ...(K !== undefined ? { K } : {}),
      ...(P !== undefined ? { P } : {}),
    },
  };
}

export function calculateUserMivesValueFunction(
  input: UserMivesValueFunctionInput
): number {
  return Math.max(
    0,
    Math.min(
      1,
      calculateValueFunction(
        input.value,
        Math.min(input.xMin, input.xMax),
        Math.max(input.xMin, input.xMax),
        input.direction,
        input.curveShape,
        input.C,
        input.K,
        input.P
      )
    )
  );
}

function displayNumber(value: number, precision = 12): string {
  return value.toLocaleString("en-US", {
    maximumFractionDigits: precision,
  });
}

export function renderUserMivesValueFunction(
  input: UserMivesValueFunctionInput,
  result: number
): string {
  const value = displayNumber(input.value);
  const xMax = displayNumber(input.xMax);
  const xMin = displayNumber(input.xMin);
  const lower = displayNumber(Math.min(input.xMin, input.xMax));
  const upper = displayNumber(Math.max(input.xMin, input.xMax));
  const unit = input.unit ? ` ${input.unit}` : "";
  const nonlinearInputs =
    input.curveShape === "linear"
      ? []
      : [
          `- C: **${displayNumber(input.C!)}** (user-provided)`,
          `- K: **${displayNumber(input.K!)}** (user-provided)`,
          `- P: **${displayNumber(input.P!)}** (user-provided)`,
        ];
  const formula =
    input.curveShape === "linear"
      ? input.direction === "decreasing"
        ? "V(x) = (xMax − x) / (xMax − xMin)"
        : "V(x) = (x − xMin) / (xMax − xMin)"
      : "V(x) = [1 − exp(−K × (d/C)^P)] / [1 − exp(−K × (R/C)^P)]";

  return [
    `## MIVES value function — ${input.indicatorName}`,
    "",
    `- Indicator value: **${value}${unit}** (user-provided)`,
    `- Direction: **${input.direction}** (user-provided)`,
    `- Curve shape: **${input.curveShape}** (user-provided)`,
    `- Xmax: **${xMax}${unit}** (user-provided)`,
    `- Xmin: **${xMin}${unit}** (user-provided)`,
    ...nonlinearInputs,
    "",
    `**Formula:** ${formula}`,
    ...(input.curveShape === "linear"
      ? []
      : [
          "Here, d is the distance from the preferred bound for the selected direction, and R is the numeric range between bounds.",
        ]),
    `**Calculation bounds:** ${lower}${unit} to ${upper}${unit}; bounds were ordered numerically for the calculation.`,
    `**Calculated value:** **${result.toFixed(2)}** (calculated; capped to the range 0–1)`,
  ].join("\n");
}

export function normalizeUserMivesBounds(
  input: MivesCalculationInput
): MivesCalculationInput {
  const normalizeIndicator = <T extends { xMin: number; xMax: number }>(
    indicator: T
  ): T => ({
    ...indicator,
    xMin: Math.min(indicator.xMin, indicator.xMax),
    xMax: Math.max(indicator.xMin, indicator.xMax),
  });

  return {
    ...input,
    criteriaTree: input.criteriaTree.map((criterion) => ({
      ...criterion,
      indicators: criterion.indicators?.map(normalizeIndicator),
      subcriteria: criterion.subcriteria?.map((subcriterion) => ({
        ...subcriterion,
        indicators: subcriterion.indicators.map(normalizeIndicator),
      })),
    })),
  };
}

export function getMissingUserMivesAssessmentInputs(
  input: MivesCalculationInput
): string[] {
  const missing: string[] = [];
  const indicators = input.criteriaTree.flatMap((criterion) => [
    ...(criterion.indicators || []),
    ...(criterion.subcriteria || []).flatMap(
      (subcriterion) => subcriterion.indicators
    ),
  ]);
  const indicatorIds = new Set(indicators.map((indicator) => indicator.id));

  for (const indicator of indicators) {
    if (
      indicator.curveShape !== "linear" &&
      (indicator.C === undefined ||
        indicator.K === undefined ||
        indicator.P === undefined)
    ) {
      missing.push(
        `${indicator.name}: C, K, and P are required for its nonlinear value function`
      );
    }
  }
  for (const alternative of input.alternatives) {
    for (const indicator of indicators) {
      if (alternative.indicatorValues[indicator.id] === undefined) {
        missing.push(`${alternative.name}: ${indicator.name}`);
      }
    }
    for (const id of Object.keys(alternative.indicatorValues)) {
      if (!indicatorIds.has(id)) {
        missing.push(
          `${alternative.name}: an unmatched indicator value (${id})`
        );
      }
    }
  }
  return missing;
}

export function userMivesNumbersAreExplicit(
  input: MivesCalculationInput,
  prompt: string
): boolean {
  const userNumbers = new Set(
    (prompt.match(/-?\d[\d,]*(?:\.\d+)?/g) || []).map((value) =>
      Number(value.replace(/,/g, ""))
    )
  );
  const numbers = input.criteriaTree.flatMap((criterion) => [
    criterion.weight,
    ...(criterion.indicators || []).flatMap((indicator) => [
      indicator.xMin,
      indicator.xMax,
      indicator.weight,
      ...(indicator.C === undefined ? [] : [indicator.C]),
      ...(indicator.K === undefined ? [] : [indicator.K]),
      ...(indicator.P === undefined ? [] : [indicator.P]),
    ]),
    ...(criterion.subcriteria || []).flatMap((subcriterion) => [
      subcriterion.weight,
      ...subcriterion.indicators.flatMap((indicator) => [
        indicator.xMin,
        indicator.xMax,
        indicator.weight,
        ...(indicator.C === undefined ? [] : [indicator.C]),
        ...(indicator.K === undefined ? [] : [indicator.K]),
        ...(indicator.P === undefined ? [] : [indicator.P]),
      ]),
    ]),
  ]);
  for (const alternative of input.alternatives) {
    numbers.push(...Object.values(alternative.indicatorValues));
  }
  return numbers.every((value) =>
    Array.from(userNumbers).some(
      (userValue) =>
        Math.abs(userValue - value) <=
        Number.EPSILON * Math.max(1, Math.abs(value)) * 4
    )
  );
}

export function userMivesLabelsAreExplicit(
  input: MivesCalculationInput,
  prompt: string
): boolean {
  const promptText = prompt.toLocaleLowerCase();
  const labels = [
    ...(input.functionalUnit ? [input.functionalUnit] : []),
    ...(input.systemBoundary ? [input.systemBoundary] : []),
    ...input.criteriaTree.flatMap((criterion) => [
      criterion.name,
      ...(criterion.indicators || []).flatMap((indicator) => [
        indicator.name,
        indicator.unit,
        indicator.direction,
        indicator.curveShape,
      ]),
      ...(criterion.subcriteria || []).flatMap((subcriterion) => [
        subcriterion.name,
        ...subcriterion.indicators.flatMap((indicator) => [
          indicator.name,
          indicator.unit,
          indicator.direction,
          indicator.curveShape,
        ]),
      ]),
    ]),
    ...input.alternatives.map((alternative) => alternative.name),
  ];
  return labels.every((label) =>
    promptText.includes(label.toLocaleLowerCase())
  );
}

function valueFunctionFormula(
  direction: "increasing" | "decreasing",
  curveShape: "convex" | "concave" | "linear" | "s-shaped"
): string {
  if (curveShape === "linear") {
    return direction === "decreasing"
      ? "V(x) = (xMax − x) / (xMax − xMin)"
      : "V(x) = (x − xMin) / (xMax − xMin)";
  }
  const distance =
    direction === "decreasing" ? "(xMax − x)" : "(x − xMin)";
  return `V(x) = [1 − exp(−K × (${distance}/C)^P)] / [1 − exp(−K × ((xMax − xMin)/C)^P)]`;
}

export function renderUserMivesAssessment(
  input: MivesCalculationInput
): string {
  const normalizedInput = normalizeUserMivesBounds(input);
  const result = executeMivesScore(normalizedInput);
  const lines = [
    `## ${normalizedInput.title || "MIVES assessment"} (user-provided inputs)`,
    ...(input.functionalUnit
      ? [`- Functional unit: ${input.functionalUnit} (user-provided)`]
      : []),
    ...(input.systemBoundary
      ? [`- System boundary: ${input.systemBoundary} (user-provided)`]
      : []),
    "",
    "All indicator values, bounds, directions, curve parameters, and weights below are user-provided. Scores are calculated in code.",
    "",
    "| Rank | Alternative | MIVES value |",
    "|---:|---|---:|",
    ...result.rankedAlternatives.map(
      (alternative) =>
        `| ${alternative.rank} | ${alternative.name} | ${alternative.sustainabilityIndex.toFixed(3)} (calculated) |`
    ),
    "",
    "### Indicator inputs and results",
    "",
    "| Requirement | Requirement weight (user-provided) | Subcriterion | Subcriterion weight (user-provided) | Indicator | Alternative | Value / unit (user-provided) | Bounds / unit (user-provided) | Direction / curve (user-provided) | C / K / P (user-provided) | Formula | Indicator weight (user-provided) | V(x) (calculated) |",
    "|---|---:|---|---:|---|---|---:|---:|---|---|---|---:|---:|",
  ];

  for (const criterion of input.criteriaTree) {
    for (const indicator of criterion.indicators || []) {
      for (const alternative of result.rankedAlternatives) {
        const value = alternative.rawValues[indicator.id];
        const satisfaction = alternative.indicatorSatisfactions[indicator.id];
        const curveParameters =
          indicator.curveShape === "linear"
            ? "not required"
            : `${displayNumber(indicator.C!)} / ${displayNumber(indicator.K!)} / ${displayNumber(indicator.P!)}`;
        lines.push(
          `| ${criterion.name} | ${displayNumber(criterion.weight)} | — | — | ${indicator.name} | ${alternative.name} | ${displayNumber(value)} ${indicator.unit} | ${displayNumber(indicator.xMin)}–${displayNumber(indicator.xMax)} ${indicator.unit} | ${indicator.direction} / ${indicator.curveShape} | ${curveParameters} | ${valueFunctionFormula(indicator.direction, indicator.curveShape)} | ${displayNumber(indicator.weight)} | ${satisfaction?.toFixed(3) ?? "missing"} |`
        );
      }
    }
    for (const subcriterion of criterion.subcriteria || []) {
      for (const subIndicator of subcriterion.indicators) {
        for (const alternative of result.rankedAlternatives) {
          const value = alternative.rawValues[subIndicator.id];
          const satisfaction =
            alternative.indicatorSatisfactions[subIndicator.id];
          const curveParameters =
            subIndicator.curveShape === "linear"
              ? "not required"
              : `${displayNumber(subIndicator.C!)} / ${displayNumber(subIndicator.K!)} / ${displayNumber(subIndicator.P!)}`;
          lines.push(
            `| ${criterion.name} | ${displayNumber(criterion.weight)} | ${subcriterion.name} | ${displayNumber(subcriterion.weight)} | ${subIndicator.name} | ${alternative.name} | ${displayNumber(value)} ${subIndicator.unit} | ${displayNumber(subIndicator.xMin)}–${displayNumber(subIndicator.xMax)} ${subIndicator.unit} | ${subIndicator.direction} / ${subIndicator.curveShape} | ${curveParameters} | ${valueFunctionFormula(subIndicator.direction, subIndicator.curveShape)} | ${displayNumber(subIndicator.weight)} | ${satisfaction?.toFixed(3) ?? "missing"} |`
          );
        }
      }
    }
  }
  lines.push(
    "",
    "Bounds are shown as supplied and are ordered numerically for calculation when necessary.",
    "The value function is capped to [0, 1]. MIVES values are relative to the user-provided alternatives, bounds, and weights; they are not independently verified research findings."
  );
  return lines.join("\n");
}
