/**
 * MIVES (Modelo Integrado de Valor para una Evaluación Sostenible)
 * Mathematical Engine for Multi-Criteria Sustainability Index Assessment
 */

export type IndicatorDirection = "increasing" | "decreasing";
export type CurveShape = "convex" | "concave" | "linear" | "s-shaped";

export interface MivesIndicator {
  id: string;
  name: string;
  unit: string;
  direction: IndicatorDirection;
  xMin: number;
  xMax: number;
  curveShape: CurveShape;
  C?: number;
  K?: number;
  P?: number;
  weight: number; // weight within its parent criterion / subcriterion (0 to 1 or 0 to 100)
  source?: string;
  whyItMatters?: string;
}

export interface MivesSubcriterion {
  id: string;
  name: string;
  weight: number;
  indicators: MivesIndicator[];
}

export interface MivesCriterion {
  id: string;
  name: string;
  weight: number; // e.g. Economic (0.30), Environmental (0.25), Social (0.25), Technical (0.20)
  subcriteria?: MivesSubcriterion[];
  indicators?: MivesIndicator[]; // if direct indicators under criterion
}

export interface AlternativeData {
  name: string;
  indicatorValues: Record<string, number>; // indicator id -> raw value
}

export interface MivesCalculationInput {
  title?: string;
  functionalUnit?: string;
  systemBoundary?: string;
  criteriaTree: MivesCriterion[];
  alternatives: AlternativeData[];
  sensitivityScenarios?: Array<{
    name: string;
    criteriaWeights: Record<string, number>; // criterion name/id -> new weight
  }>;
}

export interface AlternativeScoreResult {
  name: string;
  sustainabilityIndex: number; // SI between 0 and 1
  rank: number;
  criteriaScores: Record<string, number>; // criterion id/name -> aggregated satisfaction
  indicatorSatisfactions: Record<string, number>; // indicator id -> V(x) between 0 and 1
  rawValues: Record<string, number>;
}

export interface SensitivityResult {
  scenarioName: string;
  criteriaWeights: Record<string, number>;
  rankings: Array<{ name: string; SI: number; rank: number }>;
  rankChanged: boolean;
  drivingFactors: string[];
}

export interface MivesOutput {
  title: string;
  functionalUnit: string;
  systemBoundary: string;
  oneSentenceSummary: string;
  rankedAlternatives: AlternativeScoreResult[];
  indicatorTable: Array<{
    id: string;
    name: string;
    unit: string;
    direction: IndicatorDirection;
    xMin: number;
    xMax: number;
    curveShape: CurveShape;
    C?: number;
    K?: number;
    P?: number;
    weight: number;
    parentCriterion: string;
    parentSubcriterion?: string;
    source: string;
    whyItMatters: string;
    values: Record<string, { raw: number; satisfaction: number }>;
  }>;
  sensitivityAnalysis: SensitivityResult[];
  caveatsAndAssumptions: string[];
}

/**
 * Calculates the MIVES value function V(x) in [0, 1]
 * Formula: V = A + B * [1 - exp(-K * (|diff| / C)^P)]
 */
export function calculateValueFunction(
  x: number,
  xMin: number,
  xMax: number,
  direction: IndicatorDirection,
  curveShape: CurveShape,
  paramC?: number,
  paramK?: number,
  paramP?: number
): number {
  if (![x, xMin, xMax].every(Number.isFinite) || xMin > xMax) {
    throw new RangeError("MIVES indicator values and bounds must be finite and ordered.");
  }
  if (xMin === xMax) return 0.5;

  // Handle Linear curve explicitly
  if (curveShape === "linear") {
    if (direction === "increasing") {
      if (x <= xMin) return 0;
      if (x >= xMax) return 1;
      return (x - xMin) / (xMax - xMin);
    } else {
      if (x <= xMin) return 1;
      if (x >= xMax) return 0;
      return (xMax - x) / (xMax - xMin);
    }
  }

  const deltaRange = Math.abs(xMax - xMin);
  const C = paramC;
  const K = paramK;
  const P = paramP;
  if (
    C === undefined ||
    K === undefined ||
    P === undefined ||
    ![C, K, P].every(Number.isFinite) ||
    C <= 0 ||
    K <= 0 ||
    P <= 0
  ) {
    throw new Error(
      "Nonlinear MIVES value functions require explicitly sourced C, K, and P parameters."
    );
  }

  // Calculate scaling factor B so V(Xmax) = 1
  const denomTerm = 1 - Math.exp(-K * Math.pow(deltaRange / C, P));
  const B = denomTerm !== 0 ? 1 / denomTerm : 1;

  if (direction === "increasing") {
    if (x <= xMin) return 0;
    if (x >= xMax) return 1;
    const diff = Math.abs(x - xMin);
    const v = B * (1 - Math.exp(-K * Math.pow(diff / C, P)));
    return Math.max(0, Math.min(1, v));
  } else {
    // Decreasing: xMin gives V=1 (best), xMax gives V=0 (worst)
    if (x <= xMin) return 1;
    if (x >= xMax) return 0;
    const diff = Math.abs(xMax - x);
    const v = B * (1 - Math.exp(-K * Math.pow(diff / C, P)));
    return Math.max(0, Math.min(1, v));
  }
}

/**
 * Executes a full MIVES Sustainability Index calculation with criteria tree combination and sensitivity analysis.
 */
export function executeMivesScore(input: MivesCalculationInput): MivesOutput {
  const {
    title = "MIVES Sustainability Evaluation",
    functionalUnit = "1 Functional Unit",
    systemBoundary = "Cradle-to-gate",
    criteriaTree,
    alternatives,
    sensitivityScenarios,
  } = input;

  if (!Array.isArray(criteriaTree) || criteriaTree.length === 0) {
    throw new Error("At least one MIVES requirement is required.");
  }
  if (!Array.isArray(alternatives) || alternatives.length < 2) {
    throw new Error("At least two alternatives are required for comparison.");
  }

  const indicatorIds = new Set<string>();
  const alternativeNames = new Set<string>();
  for (const criterion of criteriaTree) {
    if (!Number.isFinite(criterion.weight) || criterion.weight <= 0) {
      throw new Error(`MIVES requirement "${criterion.name}" needs a positive weight.`);
    }
    const groups = criterion.subcriteria?.length
      ? criterion.subcriteria.map((subcriterion) => {
          if (!Number.isFinite(subcriterion.weight) || subcriterion.weight <= 0) {
            throw new Error(`MIVES criterion "${subcriterion.name}" needs a positive weight.`);
          }
          return subcriterion.indicators;
        })
      : [criterion.indicators ?? []];

    for (const indicators of groups) {
      for (const indicator of indicators) {
        if (!indicator.id || indicatorIds.has(indicator.id)) {
          throw new Error(`MIVES indicator IDs must be present and unique: "${indicator.id}".`);
        }
        indicatorIds.add(indicator.id);
        if (!Number.isFinite(indicator.weight) || indicator.weight <= 0) {
          throw new Error(`MIVES indicator "${indicator.name}" needs a positive weight.`);
        }
      }
    }
  }

  if (indicatorIds.size === 0) {
    throw new Error("At least one MIVES indicator is required.");
  }
  for (const alternative of alternatives) {
    if (!alternative.name || alternativeNames.has(alternative.name)) {
      throw new Error("MIVES alternative names must be present and unique.");
    }
    alternativeNames.add(alternative.name);
    for (const indicatorId of Array.from(indicatorIds)) {
      const value = alternative.indicatorValues[indicatorId];
      if (value === undefined || !Number.isFinite(value)) {
        throw new Error(
          `Missing finite value for indicator "${indicatorId}" in alternative "${alternative.name}".`
        );
      }
    }
  }

  // Flatten and normalize indicators
  const flattenedIndicators: Array<{
    indicator: MivesIndicator;
    criterionId: string;
    criterionName: string;
    subcriterionName?: string;
    normalizedGlobalWeight: number;
  }> = [];

  // Normalize criteria weights
  const totalCriteriaWeight = criteriaTree.reduce((sum, c) => sum + c.weight, 0);
  const normalizedCriteria = criteriaTree.map((c) => ({
    ...c,
    weight: c.weight / totalCriteriaWeight,
  }));

  for (const criterion of normalizedCriteria) {
    if (criterion.subcriteria && criterion.subcriteria.length > 0) {
      const totalSubWeight = criterion.subcriteria.reduce((s, sc) => s + sc.weight, 0);
      for (const sc of criterion.subcriteria) {
        const normSubWeight = (sc.weight / totalSubWeight) * criterion.weight;
        const totalIndWeight = sc.indicators.reduce((s, ind) => s + ind.weight, 0);
        for (const ind of sc.indicators) {
          flattenedIndicators.push({
            indicator: ind,
            criterionId: criterion.id || criterion.name,
            criterionName: criterion.name,
            subcriterionName: sc.name,
            normalizedGlobalWeight: (ind.weight / totalIndWeight) * normSubWeight,
          });
        }
      }
    } else if (criterion.indicators && criterion.indicators.length > 0) {
      const totalIndWeight = criterion.indicators.reduce((s, ind) => s + ind.weight, 0);
      for (const ind of criterion.indicators) {
        flattenedIndicators.push({
          indicator: ind,
          criterionId: criterion.id || criterion.name,
          criterionName: criterion.name,
          normalizedGlobalWeight: (ind.weight / totalIndWeight) * criterion.weight,
        });
      }
    }
  }

  // Calculate scores for each alternative under specified criteria weights
  function scoreAlternativesWithWeights(
    altList: AlternativeData[],
    critWeightsOverride?: Record<string, number>
  ): AlternativeScoreResult[] {
    return altList.map((alt) => {
      const indicatorSatisfactions: Record<string, number> = {};
      const criteriaScores: Record<string, number> = {};
      let totalSI = 0;

      for (const crit of normalizedCriteria) {
        const critKey = crit.id || crit.name;
        const cWeight = critWeightsOverride
          ? critWeightsOverride[critKey] ?? critWeightsOverride[crit.name] ?? crit.weight
          : crit.weight;

        let critSatisfaction = 0;
        let sumSubWeights = 0;

        const critIndicators = flattenedIndicators.filter(
          (f) => f.criterionId === critKey || f.criterionName === crit.name
        );

        for (const item of critIndicators) {
          const val = alt.indicatorValues[item.indicator.id];

          const sat = calculateValueFunction(
            val,
            item.indicator.xMin,
            item.indicator.xMax,
            item.indicator.direction,
            item.indicator.curveShape,
            item.indicator.C,
            item.indicator.K,
            item.indicator.P
          );
          indicatorSatisfactions[item.indicator.id] = parseFloat(sat.toFixed(4));
          critSatisfaction += sat * item.normalizedGlobalWeight;
          sumSubWeights += item.normalizedGlobalWeight;
        }

        const normalizedCritScore = sumSubWeights > 0 ? critSatisfaction / sumSubWeights : 0;
        criteriaScores[crit.name] = parseFloat(normalizedCritScore.toFixed(4));
        totalSI += normalizedCritScore * cWeight;
      }

      return {
        name: alt.name,
        sustainabilityIndex: parseFloat(totalSI.toFixed(4)),
        rank: 0,
        criteriaScores,
        indicatorSatisfactions,
        rawValues: alt.indicatorValues,
      };
    });
  }

  // Baseline evaluation
  const scoredAlts = scoreAlternativesWithWeights(alternatives);
  scoredAlts.sort((a, b) => b.sustainabilityIndex - a.sustainabilityIndex);
  scoredAlts.forEach((alt, idx) => {
    alt.rank = idx + 1;
  });

  // Prepare indicator summary table data
  const indicatorTable = flattenedIndicators.map(
    ({ indicator, criterionName, subcriterionName, normalizedGlobalWeight }) => {
    const valuesRecord: Record<string, { raw: number; satisfaction: number }> = {};
    alternatives.forEach((alt) => {
      const raw = alt.indicatorValues[indicator.id];

      const satisfaction = calculateValueFunction(
        raw,
        indicator.xMin,
        indicator.xMax,
        indicator.direction,
        indicator.curveShape,
        indicator.C,
        indicator.K,
        indicator.P
      );
      valuesRecord[alt.name] = {
        raw,
        satisfaction: parseFloat(satisfaction.toFixed(4)),
      };
    });

    return {
      id: indicator.id,
      name: indicator.name,
      unit: indicator.unit,
      direction: indicator.direction,
      xMin: indicator.xMin,
      xMax: indicator.xMax,
      curveShape: indicator.curveShape,
      C: indicator.C,
      K: indicator.K,
      P: indicator.P,
      weight: parseFloat((normalizedGlobalWeight * 100).toFixed(1)),
      parentCriterion: criterionName,
      parentSubcriterion: subcriterionName,
      source: indicator.source || "Not specified",
      whyItMatters: indicator.whyItMatters || `Measures ${indicator.name} within ${criterionName}.`,
      values: valuesRecord,
    };
    }
  );

  const scenariosToRun = sensitivityScenarios ?? [];

  const baselineLeader = scoredAlts[0]?.name;

  const sensitivityAnalysis: SensitivityResult[] = scenariosToRun.map((scenario) => {
    // Normalize scenario weights
    const sumW = Object.values(scenario.criteriaWeights).reduce((a, b) => a + b, 0) || 1;
    const normWeights: Record<string, number> = {};
    for (const [k, v] of Object.entries(scenario.criteriaWeights)) {
      normWeights[k] = v / sumW;
    }

    const testScores = scoreAlternativesWithWeights(alternatives, normWeights);
    testScores.sort((a, b) => b.sustainabilityIndex - a.sustainabilityIndex);
    testScores.forEach((t, i) => {
      t.rank = i + 1;
    });

    const newLeader = testScores[0]?.name;
    const rankChanged = newLeader !== baselineLeader;

    const drivingFactors: string[] = [];
    for (const [cName, w] of Object.entries(normWeights)) {
      if (w >= 0.35) {
        drivingFactors.push(`${cName} weighting (${(w * 100).toFixed(0)}%)`);
      }
    }

    return {
      scenarioName: scenario.name,
      criteriaWeights: normWeights,
      rankings: testScores.map((t) => ({ name: t.name, SI: t.sustainabilityIndex, rank: t.rank })),
      rankChanged,
      drivingFactors: drivingFactors.length > 0 ? drivingFactors : ["Balanced criteria profile"],
    };
  });

  // Construct one-sentence summary
  const rankingSummary = scoredAlts
    .map((a) => `${a.name} (SI = ${a.sustainabilityIndex.toFixed(3)})`)
    .join(" > ");
  const oneSentenceSummary = `Under the defined MIVES criteria tree and bounds, the sustainability ranking is ${rankingSummary}, where closer to 1 indicates higher relative satisfaction.`;

  const caveatsAndAssumptions = [
    "The Sustainability Index (SI) is a relative comparison among the evaluated alternatives under the chosen indicator bounds (Xmin, Xmax) and weights; it is not an absolute measure of sustainability.",
    "Indicator bounds and value functions reflect specific empirical literature assumptions (e.g. Joglekar et al. 2018; Biswal et al. 2022) and must be adjusted when evaluating different geographical or regulatory contexts.",
    "MIVES satisfaction indices (scaled 0 to 1) are mathematically distinct from AHP-only normalized shares (e.g. Shinkhede et al. 2021) which sum to 1 across alternatives and cannot be directly compared.",
  ];

  return {
    title,
    functionalUnit,
    systemBoundary,
    oneSentenceSummary,
    rankedAlternatives: scoredAlts,
    indicatorTable,
    sensitivityAnalysis,
    caveatsAndAssumptions,
  };
}

/**
 * Standard benchmark criteria tree from Joglekar et al. (2018) for low-cost brickwork evaluation.
 */
export const DEFAULT_JOGLEKAR_BRICK_TREE: MivesCriterion[] = [
  {
    id: "econ",
    name: "Economic",
    weight: 0.30,
    indicators: [
      {
        id: "cost",
        name: "Raw Material Cost",
        unit: "INR/1000 bricks",
        direction: "decreasing",
        xMin: 1200,
        xMax: 4500,
        curveShape: "convex",
        K: 0.1,
        P: 2.3,
        weight: 1.0,
        source: "Joglekar et al. (2018)",
        whyItMatters: "Measures capital expenditure for raw material sourcing; lower cost promotes affordable housing.",
      },
    ],
  },
  {
    id: "env",
    name: "Environmental",
    weight: 0.25,
    subcriteria: [
      {
        id: "res_use",
        name: "Resource Use",
        weight: 0.50,
        indicators: [
          {
            id: "water",
            name: "Water Consumption",
            unit: "L/1000 bricks",
            direction: "decreasing",
            xMin: 150,
            xMax: 800,
            curveShape: "convex",
            K: 0.1,
            P: 2.3,
            weight: 0.30,
            source: "Joglekar et al. (2018)",
            whyItMatters: "Reflects freshwater withdrawal in water-stressed manufacturing zones.",
          },
          {
            id: "energy",
            name: "Embodied Energy",
            unit: "MJ/brick",
            direction: "decreasing",
            xMin: 1.2,
            xMax: 4.8,
            curveShape: "convex",
            K: 0.1,
            P: 2.3,
            weight: 0.70,
            source: "Joglekar et al. (2018)",
            whyItMatters: "Measures cumulative process energy in kiln firing or autoclaving.",
          },
        ],
      },
      {
        id: "pollution",
        name: "Pollution",
        weight: 0.50,
        indicators: [
          {
            id: "gwp",
            name: "Global Warming Potential (GWP)",
            unit: "kg CO2e/brick",
            direction: "decreasing",
            xMin: 0.08,
            xMax: 0.55,
            curveShape: "convex",
            K: 0.1,
            P: 2.3,
            weight: 0.50,
            source: "Joglekar et al. (2018)",
            whyItMatters: "Quantifies greenhouse gas emissions driving anthropogenic climate change.",
          },
          {
            id: "acid",
            name: "Acidification Potential",
            unit: "kg SO2e/brick",
            direction: "decreasing",
            xMin: 0.0002,
            xMax: 0.0028,
            curveShape: "convex",
            K: 0.1,
            P: 2.3,
            weight: 0.50,
            source: "Joglekar et al. (2018)",
            whyItMatters: "Measures sulfur and nitrogen oxide deposition causing ecosystem acidification.",
          },
        ],
      },
    ],
  },
  {
    id: "soc",
    name: "Social",
    weight: 0.25,
    subcriteria: [
      {
        id: "compat",
        name: "Compatibility",
        weight: 0.60,
        indicators: [
          {
            id: "acceptance",
            name: "Cultural Acceptance",
            unit: "score 1-5",
            direction: "increasing",
            xMin: 1.0,
            xMax: 5.0,
            curveShape: "concave",
            K: 0.8,
            P: 0.8,
            weight: 0.70,
            source: "Joglekar et al. (2018)",
            whyItMatters: "Determines local artisan and consumer willingness to adopt new masonry formats.",
          },
          {
            id: "labour",
            name: "Skilled Labour Availability",
            unit: "score 1-5",
            direction: "increasing",
            xMin: 1.0,
            xMax: 5.0,
            curveShape: "concave",
            K: 0.8,
            P: 0.8,
            weight: 0.30,
            source: "Joglekar et al. (2018)",
            whyItMatters: "Gauges workforce training required for laying alternative masonry units.",
          },
        ],
      },
      {
        id: "comfort",
        name: "Comfort",
        weight: 0.40,
        indicators: [
          {
            id: "thermal",
            name: "Thermal Conductivity",
            unit: "W/m·K",
            direction: "decreasing",
            xMin: 0.35,
            xMax: 1.25,
            curveShape: "concave",
            K: 0.8,
            P: 0.9,
            weight: 1.0,
            source: "Joglekar et al. (2018)",
            whyItMatters: "Lower thermal conductivity improves passive indoor insulation, reducing HVAC energy.",
          },
        ],
      },
    ],
  },
  {
    id: "tech",
    name: "Technical",
    weight: 0.20,
    indicators: [
      {
        id: "strength",
        name: "Compressive Strength",
        unit: "MPa",
        direction: "increasing",
        xMin: 3.5,
        xMax: 15.0,
        curveShape: "concave",
        K: 0.8,
        P: 0.8,
        weight: 0.50,
        source: "Joglekar et al. (2018)",
        whyItMatters: "Structural bearing capacity determining load safety under national building codes.",
      },
      {
        id: "density",
        name: "Bulk Density",
        unit: "kg/m3",
        direction: "decreasing",
        xMin: 1200,
        xMax: 2100,
        curveShape: "convex",
        K: 0.1,
        P: 2.3,
        weight: 0.50,
        source: "Joglekar et al. (2018)",
        whyItMatters: "Lower density reduces dead load on building foundations and transport fuel consumption.",
      },
    ],
  },
];
