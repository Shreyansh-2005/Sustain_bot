import assert from "node:assert/strict";
import test from "node:test";
import {
  buildMivesAssessment,
  createMivesGeographyClarification,
  createMivesTopicClarification,
  parseMivesSearchPlan,
  isMivesAssessmentRequest,
} from "../src/lib/mives-assessment";
import {
  calculateValueFunction,
  executeMivesScore,
  MivesCalculationInput,
} from "../src/lib/mives";
import {
  calculateUserMivesValueFunction,
  getMissingUserMivesAssessmentInputs,
  parseUserMivesValueFunction,
  renderUserMivesValueFunction,
  renderUserMivesAssessment,
  userMivesLabelsAreExplicit,
  userMivesNumbersAreExplicit,
} from "../src/lib/mives-user-input";
import type { WebSource } from "../src/lib/search";

const packagingRequest =
  "Give me a sustainability score for using recycled plastic instead of virgin plastic in packaging. Consider India and the entire lifecycle.";

const packagingStudy: WebSource = {
  id: 1,
  title: "Life Cycle Analysis of Plastic Packaging",
  url: "https://doi.org/10.1088/1755-1315/616/1/012036",
  source: "IOP Conference Series: Earth and Environmental Science",
  year: "2020",
  type: "journal",
  accessStatus: "abstract-only",
  accessFormat: "abstract",
  snippet:
    "This study analyzes the cradle-to-grave life cycle of low-density polyethylene plastic packaging, with a functional unit of 1000 kg. It reports percentage contributions for environmental impacts, but does not compare recycled and virgin packaging.",
};

function packageJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    title: "Recycled versus virgin plastic packaging in India",
    functionalUnit: "1 kg of packaging providing the same packaging function",
    systemBoundary: "Cradle-to-grave",
    geography: "India",
    alternatives: ["Virgin plastic packaging", "Recycled plastic packaging"],
    requirements: [
      {
        id: "environment",
        name: "Environmental",
        criteria: [
          {
            id: "climate",
            name: "Climate impact",
            indicators: [
              {
                id: "gwp",
                name: "Life-cycle greenhouse gas emissions",
                unit: "kg CO2e/kg packaging",
                direction: "decreasing",
                whyItMatters: "Tracks climate change impact.",
              },
            ],
          },
        ],
      },
      {
        id: "economic",
        name: "Economic",
        criteria: [
          {
            id: "cost",
            name: "Cost",
            indicators: [
              {
                id: "price",
                name: "Packaging cost",
                unit: "INR/kg",
                direction: "decreasing",
                whyItMatters: "Tracks purchase cost.",
              },
            ],
          },
        ],
      },
      {
        id: "social",
        name: "Social",
        criteria: [
          {
            id: "health",
            name: "Health and social impact",
            indicators: [
              {
                id: "health-impact",
                name: "Worker exposure",
                unit: "score",
                direction: "decreasing",
                whyItMatters: "Tracks relevant occupational impacts.",
              },
            ],
          },
        ],
      },
    ],
    observations: [],
    missingInformation: [
      "Comparable recycled-versus-virgin lifecycle values were not found in the retrieved abstract.",
    ],
    assumptions: ["No values were estimated."],
    ...overrides,
  });
}

test("the requested recycled-plastic packaging scenario enters MIVES mode", () => {
  assert.equal(isMivesAssessmentRequest(packagingRequest), true);
  assert.equal(isMivesAssessmentRequest("Explain what MIVES means."), true);
  assert.equal(isMivesAssessmentRequest("How does plastic recycling work?"), false);
});

test("a research MIVES clarification offers region choices and retains the original request", () => {
  const request =
    "Compare recycled plastic with virgin plastic packaging using a MIVES assessment.";
  const clarification = createMivesGeographyClarification(request);
  assert.deepEqual(
    clarification.prompt.options.map((option) => option.label),
    ["India", "Global average", "Other location"]
  );
  assert.equal(clarification.context.kind, "mives-geography");
  assert.equal(clarification.context.originalRequest, request);
});

test("a MIVES request without comparison subjects asks for the missing assessment topic", () => {
  const request = "Run a MIVES sustainability assessment.";
  const clarification = createMivesTopicClarification(request);
  assert.match(clarification.prompt.question, /assess or compare/i);
  assert.deepEqual(
    clarification.prompt.options.map((option) => option.value),
    ["alternatives", "single-baseline", "other"]
  );
  assert.equal(clarification.context.kind, "mives-topic");
  assert.equal(clarification.context.originalRequest, request);
});

test("search plans are bounded and contain explicit queries and indicators", () => {
  const plan = parseMivesSearchPlan(
    JSON.stringify({
      queries: ["comparative LCA", "EPD report", "dataset"],
      indicators: ["climate impact", "energy", "water"],
    })
  );
  assert.equal(plan.queries.length, 3);
  assert.equal(plan.indicators.length, 3);
  assert.throws(
    () =>
      parseMivesSearchPlan(
        JSON.stringify({ queries: ["one"], indicators: ["climate", "energy", "water"] })
      ),
    /out-of-range/
  );
});

test("the exact packaging scenario gets no score without comparable sourced data", () => {
  const result = buildMivesAssessment(packageJson(), [packagingStudy]);

  assert.match(result.content, /No score calculated/);
  assert.match(result.content, /Missing information/);
  assert.equal(result.citations[0]?.url, packagingStudy.url);
  assert.doesNotMatch(result.content, /MIVES score\*\*:/);
});

test("only exact source-backed numeric quotes for every alternative are scored", () => {
  const excerpt =
    "For India, 1 packaging functional unit within a cradle-to-grave boundary, Virgin has 10 impact-units and recycled has 5 impact-units. No additional conditions are reported.";
  const source: WebSource = {
    id: 8,
    title: "Synthetic unit-test fixture",
    url: "https://fixture.invalid/mives",
    source: "Test-only",
    year: "n.d.",
    snippet: excerpt,
    accessStatus: "full-text",
    accessFormat: "text",
  };
  const data = JSON.parse(packageJson()) as Record<string, unknown>;
  data.functionalUnit = "1 packaging functional unit";
  data.geography = "India";
  data.observations = [
    {
      alternative: "Virgin plastic packaging",
      indicatorId: "gwp",
      value: 10,
      unit: "impact-units",
      sourceUrl: source.url,
      quote:
        "For India, 1 packaging functional unit within a cradle-to-grave boundary, Virgin has 10 impact-units",
      context: excerpt,
      evidenceKind: "text",
      pageNumber: null,
      tableTitle: null,
      tableHeaders: null,
      reportedFunctionalUnit: "1 packaging functional unit",
      reportedSystemBoundary: "Cradle-to-grave",
      reportedGeography: "India",
      conditions: "No additional conditions are reported.",
    },
    {
      alternative: "Recycled plastic packaging",
      indicatorId: "gwp",
      value: 5,
      unit: "impact-units",
      sourceUrl: source.url,
      quote:
        "For India, 1 packaging functional unit within a cradle-to-grave boundary, Virgin has 10 impact-units and recycled has 5 impact-units",
      context: excerpt,
      evidenceKind: "text",
      pageNumber: null,
      tableTitle: null,
      tableHeaders: [],
      reportedFunctionalUnit: "1 packaging functional unit",
      reportedSystemBoundary: "Cradle-to-grave",
      reportedGeography: "India",
      conditions: "No additional conditions are reported.",
    },
  ];
  const requirements = data.requirements as Array<{
    criteria: Array<{
      indicators: Array<{ unit: string }>;
    }>;
  }>;
  requirements[0].criteria[0].indicators[0].unit = "impact-units";

  const result = buildMivesAssessment(JSON.stringify(data), [source]);

  assert.match(result.content, /Evidence-limited MIVES score/);
  assert.match(result.content, /Virgin plastic packaging \| 0\.000/);
  assert.match(result.content, /Recycled plastic packaging \| 1\.000/);
  assert.equal(result.citations.length, 1);
});

test("comparable values from multiple sources are checked for conflicts", () => {
  const firstSource: WebSource = {
    ...packagingStudy,
    id: 21,
    url: "https://fixture.invalid/study-one",
    accessStatus: "full-text",
    accessFormat: "text",
    snippet:
      "For India, 1 packaging functional unit within a cradle-to-grave boundary, Virgin has 10 impact-units and recycled has 5 impact-units. No additional conditions are reported.",
  };
  const secondSource: WebSource = {
    ...packagingStudy,
    id: 22,
    url: "https://fixture.invalid/study-two",
    accessStatus: "full-text",
    accessFormat: "text",
    snippet:
      "For India, 1 packaging functional unit within a cradle-to-grave boundary, Virgin has 8 impact-units and recycled has 4 impact-units. No additional conditions are reported.",
  };
  const data = JSON.parse(packageJson()) as Record<string, unknown>;
  data.functionalUnit = "1 packaging functional unit";
  const observation = (
    source: WebSource,
    alternative: string,
    value: number,
    quote: string
  ) => ({
    alternative,
    indicatorId: "gwp",
    value,
    unit: "impact-units",
    sourceUrl: source.url,
    quote,
    context: source.snippet,
    evidenceKind: "text",
    pageNumber: null,
    tableTitle: null,
    tableHeaders: [],
    reportedFunctionalUnit: "1 packaging functional unit",
    reportedSystemBoundary: "Cradle-to-grave",
    reportedGeography: "India",
    conditions: "No additional conditions are reported.",
  });
  const firstQuote = firstSource.snippet.slice(0, firstSource.snippet.indexOf(". No additional"));
  const secondQuote = secondSource.snippet.slice(0, secondSource.snippet.indexOf(". No additional"));
  data.observations = [
    observation(firstSource, "Virgin plastic packaging", 10, firstQuote),
    observation(firstSource, "Recycled plastic packaging", 5, firstQuote),
    observation(secondSource, "Virgin plastic packaging", 8, secondQuote),
    observation(secondSource, "Recycled plastic packaging", 4, secondQuote),
  ];
  const requirements = data.requirements as Array<{
    criteria: Array<{ indicators: Array<{ unit: string }> }>;
  }>;
  requirements[0].criteria[0].indicators[0].unit = "impact-units";

  const result = buildMivesAssessment(
    JSON.stringify(data),
    [firstSource, secondSource]
  );

  assert.match(result.content, /No score calculated/);
  assert.match(result.content, /conflicting values/i);
  assert.ok(result.evidenceFindings.some((finding) => finding.status === "conflict"));
});

test("unverified quotes and mismatched units are excluded rather than normalized by guess", () => {
  const source = {
    ...packagingStudy,
    accessStatus: "full-text" as const,
    accessFormat: "text" as const,
    snippet:
      "For India, 1 kg of packaging providing the same packaging function within a cradle-to-grave boundary, virgin packaging has 10 kg CO2e/kg packaging. Recycled packaging has 5 g CO2e/kg packaging. No additional conditions are reported.",
  };
  const data = JSON.parse(packageJson()) as Record<string, unknown>;
  data.observations = [
    {
      alternative: "Virgin plastic packaging",
      indicatorId: "gwp",
      value: 10,
      unit: "kg CO2e/kg packaging",
      sourceUrl: source.url,
      quote:
        "For India, 1 kg of packaging providing the same packaging function within a cradle-to-grave boundary, virgin packaging has 10 kg CO2e/kg packaging",
      context: source.snippet,
      evidenceKind: "text",
      pageNumber: null,
      tableTitle: null,
      tableHeaders: [],
      reportedFunctionalUnit:
        "1 kg of packaging providing the same packaging function",
      reportedSystemBoundary: "Cradle-to-grave",
      reportedGeography: "India",
      conditions: "No additional conditions are reported.",
    },
    {
      alternative: "Recycled plastic packaging",
      indicatorId: "gwp",
      value: 5,
      unit: "g CO2e/kg packaging",
      sourceUrl: source.url,
      quote:
        "For India, 1 kg of packaging providing the same packaging function within a cradle-to-grave boundary, virgin packaging has 10 kg CO2e/kg packaging. Recycled packaging has 5 g CO2e/kg packaging",
      context: source.snippet,
      evidenceKind: "text",
      pageNumber: null,
      tableTitle: null,
      tableHeaders: [],
      reportedFunctionalUnit:
        "1 kg of packaging providing the same packaging function",
      reportedSystemBoundary: "Cradle-to-grave",
      reportedGeography: "India",
      conditions: "No additional conditions are reported.",
    },
  ];

  const result = buildMivesAssessment(JSON.stringify(data), [source]);

  assert.match(result.content, /No score calculated/);
  assert.match(result.content, /did not contain a complete comparison under matching units/);
});

test("table evidence missing headers is rejected without aborting the report", () => {
  const excerpt =
    "For India, 1 packaging functional unit within a cradle-to-grave boundary, Virgin has 10 kg CO2e/kg packaging.";
  const source: WebSource = {
    ...packagingStudy,
    accessStatus: "full-text",
    accessFormat: "pdf",
    snippet: excerpt,
    retrievedText: excerpt,
    tables: [
      {
        title: "Table 1. Packaging impacts",
        headers: ["Alternative", "Impact (kg CO2e/kg packaging)"],
        rows: [["Virgin", "10"]],
        context: excerpt,
        pageNumber: 4,
      },
    ],
  };
  const data = JSON.parse(packageJson()) as Record<string, unknown>;
  data.observations = [
    {
      alternative: "Virgin plastic packaging",
      indicatorId: "gwp",
      value: 10,
      unit: "kg CO2e/kg packaging",
      sourceUrl: source.url,
      quote: excerpt,
      context: excerpt,
      evidenceKind: "table",
      pageNumber: 4,
      tableTitle: "Table 1. Packaging impacts",
      tableHeaders: null,
      reportedFunctionalUnit: "1 packaging functional unit",
      reportedSystemBoundary: "Cradle-to-grave",
      reportedGeography: "India",
      conditions: "No additional conditions are reported.",
    },
  ];

  const result = buildMivesAssessment(JSON.stringify(data), [source]);

  assert.match(result.content, /No score calculated/);
  assert.ok(
    result.evidenceFindings.some(
      (finding) =>
        finding.status === "rejected" && /table title, or matching headers/.test(finding.reason)
    )
  );
});

test("linear MIVES values are deterministic and missing values are rejected", () => {
  assert.equal(calculateValueFunction(5, 0, 10, "increasing", "linear"), 0.5);
  assert.throws(
    () =>
      calculateValueFunction(5, 0, 10, "increasing", "convex"),
    /explicitly sourced C, K, and P/
  );

  const input: MivesCalculationInput = {
    criteriaTree: [
      {
        id: "environment",
        name: "Environmental",
        weight: 1,
        indicators: [
          {
            id: "gwp",
            name: "Emissions",
            unit: "kg CO2e",
            direction: "decreasing",
            xMin: 1,
            xMax: 10,
            curveShape: "linear",
            weight: 1,
          },
        ],
      },
    ],
    alternatives: [
      { name: "A", indicatorValues: { gwp: 10 } },
      { name: "B", indicatorValues: {} },
    ],
  };
  assert.throws(() => executeMivesScore(input), /Missing finite value/);
});

test("user-provided decreasing convex raw material cost computes MIVES 0.11", () => {
  const prompt =
    "Calculate the MIVES value function for a raw material cost of Rs 57,500, decreasing convex, Xmax = 40,500, Xmin = 68,100, C = 50,000, K = 0.1, P = 2.3";
  const parsed = parseUserMivesValueFunction(prompt);
  assert.equal(parsed.kind, "complete");
  if (parsed.kind !== "complete") return;
  assert.equal(parsed.input.value, 57_500);
  assert.equal(parsed.input.indicatorName, "raw material cost");
  assert.equal(parsed.input.xMax, 40_500);
  assert.equal(parsed.input.xMin, 68_100);
  assert.ok(Math.abs(calculateUserMivesValueFunction(parsed.input) - 0.11) < 0.005);
  const report = renderUserMivesValueFunction(
    parsed.input,
    calculateUserMivesValueFunction(parsed.input)
  );
  assert.match(report, /57,500 Rs.*user-provided/);
  assert.match(report, /Formula:/);
  assert.match(report, /0\.11.*calculated/);
});

test("user-provided value-function examples produce 0.37 and 0.51", () => {
  for (const [value, expected] of [
    [50_210, 0.37],
    [47_643, 0.51],
  ] as const) {
    const parsed = parseUserMivesValueFunction(
      `Calculate the MIVES value function for a raw material cost of Rs ${value}, decreasing convex, Xmax = 40,500, Xmin = 68,100, C = 50,000, K = 0.1, P = 2.3`
    );
    assert.equal(parsed.kind, "complete");
    if (parsed.kind !== "complete") continue;
    assert.ok(
      Math.abs(calculateUserMivesValueFunction(parsed.input) - expected) < 0.005
    );
  }
});

test("user-provided AP value reaches the capped maximum", () => {
  const parsed = parseUserMivesValueFunction(
    "Calculate the MIVES value function for AP 5.23, decreasing convex, Xmax = 5.83, Xmin = 37.4, C = 12, K = 0.1, P = 2.3"
  );
  assert.equal(parsed.kind, "complete");
  if (parsed.kind !== "complete") return;
  assert.equal(calculateUserMivesValueFunction(parsed.input), 1);
});

test("an incomplete user-supplied value function reports missing inputs without calculating", () => {
  const parsed = parseUserMivesValueFunction(
    "Calculate the MIVES value function for raw material cost Rs 57,500, decreasing convex, Xmax = 40,500, Xmin = 68,100, C = 50,000, K = 0.1"
  );
  assert.deepEqual(parsed, { kind: "missing", fields: ["P"] });
});

test("a complete user-supplied assessment uses the deterministic MIVES scorer", () => {
  const input: MivesCalculationInput = {
    title: "User supplied comparison",
    criteriaTree: [
      {
        id: "cost",
        name: "Cost",
        weight: 1,
        indicators: [
          {
            id: "price",
            name: "Raw cost",
            unit: "Rs",
            direction: "decreasing",
            xMin: 40_500,
            xMax: 68_100,
            curveShape: "convex",
            C: 50_000,
            K: 0.1,
            P: 2.3,
            weight: 1,
          },
        ],
      },
    ],
    alternatives: [
      { name: "Option A", indicatorValues: { price: 57_500 } },
      { name: "Option B", indicatorValues: { price: 50_210 } },
    ],
  };
  const report = renderUserMivesAssessment(input);
  assert.match(report, /user-provided inputs/);
  assert.match(report, /57,500 Rs/);
  assert.match(report, /0\.112/);
  assert.deepEqual(getMissingUserMivesAssessmentInputs(input), []);
  assert.equal(
    userMivesNumbersAreExplicit(
      input,
      "Full assessment: weights 1 and 1; raw cost values 57,500 and 50,210 Rs; Xmin 40,500, Xmax 68,100, C 50,000, K 0.1, P 2.3."
    ),
    true
  );
  const completePrompt =
    "Full MIVES assessment for Cost: Raw cost in Rs for Option A and Option B, decreasing convex. Weights 1 and 1; values 57,500 and 50,210; Xmin 40,500, Xmax 68,100, C 50,000, K 0.1, P 2.3.";
  assert.equal(userMivesLabelsAreExplicit(input, completePrompt), true);
  const incompleteInput: MivesCalculationInput = {
    ...input,
    alternatives: [
      input.alternatives[0],
      { name: "Option B", indicatorValues: {} },
    ],
  };
  assert.deepEqual(getMissingUserMivesAssessmentInputs(incompleteInput), [
    "Option B: Raw cost",
  ]);
  assert.equal(
    userMivesNumbersAreExplicit(
      input,
      "Values are 57,500 and 50,210 with bounds 40,500 and 68,100."
    ),
    false
  );
  assert.equal(
    userMivesLabelsAreExplicit(input, "All the numeric values were supplied."),
    false
  );
});
