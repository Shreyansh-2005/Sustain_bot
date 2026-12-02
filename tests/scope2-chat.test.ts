import assert from "node:assert/strict";
import test from "node:test";
import gwpTable from "../src/data/gwp-factors.v1.json";
import {
  buildScope2FactorState,
  calculateScope2ChatState,
  createScope2ConsumptionClarification,
  extractElectricity,
  extractRegion,
  extractReportingYear,
  extractUserGridFactor,
  findNamedGridFactor,
  getScope2FactorOptions,
  getScope2ClarificationChoice,
  GRID_FACTORS,
  isScope2CalculationRequest,
  makeInitialScope2State,
  normalizeElectricityToMWh,
  parseBareScope2Electricity,
  resolveGridFactor,
  validateNumericProvenance,
} from "../src/lib/scope2-chat";

test("missing Scope 2 consumption offers contextual, resumable input choices", () => {
  const originalRequest = "Calculate my factory's Scope 2 emissions in Gujarat.";
  const initial = createScope2ConsumptionClarification(originalRequest);
  assert.match(initial.prompt.question, /electricity consumption/i);
  assert.deepEqual(
    initial.prompt.options.map((option) => option.label),
    [
      "Annual electricity consumption (kWh)",
      "Monthly bills (I'll provide their combined kWh total)",
      "Combined total from electricity bills",
      "Other",
    ]
  );
  assert.equal(initial.context.kind, "scope2-electricity");

  const choice = getScope2ClarificationChoice(
    "I'll provide annual electricity consumption in kWh."
  );
  assert.equal(choice, "annual-kwh");
  const next = createScope2ConsumptionClarification(
    originalRequest,
    choice
  );
  assert.match(next.prompt.question, /annual electricity consumption/i);
  assert.equal(next.context.kind, "scope2-electricity");
  assert.deepEqual(parseBareScope2Electricity("250,000"), {
    value: 250_000,
    unit: "kWh",
  });
  assert.equal(parseBareScope2Electricity("250,000 MWh"), undefined);

  const monthlyChoice = getScope2ClarificationChoice(
    "I'll provide the combined total from my monthly electricity bills in kWh."
  );
  assert.equal(monthlyChoice, "monthly-kwh");
  assert.match(
    createScope2ConsumptionClarification(originalRequest, monthlyChoice).prompt
      .question,
    /combined consumption across the reporting period/i
  );
});

test("India FY2025-26 suggests the sourced CEA factor and calculates 168.75 tCO2", () => {
  const prompt = "Calculate Scope 2 emissions for 250,000 kWh in Maharashtra, FY 2025-26";
  const electricity = extractElectricity(prompt);
  assert.deepEqual(electricity, { value: 250_000, unit: "kWh" });
  assert.equal(extractRegion(prompt), "India");
  assert.equal(extractReportingYear(prompt), "FY2025-26");
  assert.equal(isScope2CalculationRequest(prompt), true);

  const options = getScope2FactorOptions("India", "FY2025-26");
  const ceaOption = options.find(
    (option) => option.id === "cea-india-fy2025-26"
  );
  assert.ok(ceaOption && "value" in ceaOption);
  assert.equal(ceaOption.recommended, true);
  assert.equal(ceaOption.value, 0.675);
  assert.equal(ceaOption.source, "CEA CO2 Baseline Database");
  assert.equal(ceaOption.year, "FY2025-26");
  assert.equal(
    options.filter((option) => "value" in option && option.recommended).length,
    1
  );
  const undatedIndiaOptions = getScope2FactorOptions("India");
  const undatedRecommendations = undatedIndiaOptions.filter(
    (option) => "value" in option && option.recommended
  );
  assert.equal(undatedRecommendations.length, 1);
  assert.equal(undatedRecommendations[0].id, "cea-india-fy2025-26");

  const state = makeInitialScope2State(
    electricity!,
    "India",
    "FY2025-26"
  );
  const result = calculateScope2ChatState(state, ceaOption);
  assert.equal(result.calculation.totalCo2e.value, 168.75);
  assert.equal(result.resultUnit, "tCO2");
});

test("an unspecified location leaves the factor unselected and offers sourced rows", () => {
  const prompt = "250,000 kWh, FY 2025-26";
  const state = makeInitialScope2State(
    extractElectricity(prompt)!,
    undefined,
    extractReportingYear(prompt)
  );
  const selection = buildScope2FactorState(
    state,
    prompt,
    undefined,
    GRID_FACTORS
  );
  assert.equal(selection.factor, undefined);
  assert.equal(selection.state.status, "awaiting-factor");
  assert.equal(selection.state.region, undefined);

  const options = getScope2FactorOptions(undefined, state.reportingYear);
  assert.ok(options.some((option) => option.id === "cea-india-fy2025-26"));
  assert.ok(!options.some((option) => option.id === "ember-eu-2025"));
  assert.ok(options.some((option) => option.id === "user-provided"));
});

test("GWh, TWh, GJ, and kWh normalize to MWh without guessing", () => {
  assert.deepEqual(extractElectricity("1.2 GWh"), {
    value: 1.2,
    unit: "GWh",
  });
  assert.deepEqual(extractElectricity("0.0012 TWh"), {
    value: 0.0012,
    unit: "TWh",
  });
  assert.deepEqual(extractElectricity("3,600 GJ"), {
    value: 3_600,
    unit: "GJ",
  });
  assert.equal(normalizeElectricityToMWh(1_200_000, "kWh"), 1_200);
  assert.equal(normalizeElectricityToMWh(1.2, "GWh"), 1_200);
  assert.equal(normalizeElectricityToMWh(0.0012, "TWh"), 1_200);
  assert.equal(normalizeElectricityToMWh(3_600, "GJ"), 1_000);
});

test("Gujarat maps to the exact FY2024-25 CEA factor and calculates 852 tCO2", () => {
  const prompt = "A textile unit in Gujarat used 1.2 GWh of grid power in FY 2024-25. What are its Scope 2 emissions?";
  const electricity = extractElectricity(prompt);
  const region = extractRegion(prompt);
  const reportingYear = extractReportingYear(prompt);
  assert.deepEqual(electricity, { value: 1.2, unit: "GWh" });
  assert.equal(region, "India");
  assert.equal(reportingYear, "FY2024-25");

  const state = makeInitialScope2State(electricity!, region, reportingYear);
  const selection = buildScope2FactorState(state, prompt, undefined, GRID_FACTORS);
  assert.equal(selection.factor?.id, "cea-india-fy2024-25");
  const result = calculateScope2ChatState(selection.state, selection.factor!);
  assert.equal(result.calculation.totalCo2e.value, 852);
  assert.equal(result.resultUnit, "tCO2");
});

test("the CEA factor is selected by exact reporting year after unit normalization", () => {
  const cases = [
    { prompt: "Calculate grid emissions for 1,200,000 kWh in Gujarat FY2025-26.", expected: 810 },
    { prompt: "Calculate grid emissions for 1.2 GWh in Gujarat FY2025-26.", expected: 810 },
    { prompt: "Calculate grid emissions for 1,200,000 kWh in Gujarat FY2024-25.", expected: 852 },
  ];

  for (const { prompt, expected } of cases) {
    const state = makeInitialScope2State(
      extractElectricity(prompt)!,
      extractRegion(prompt),
      extractReportingYear(prompt)
    );
    const selection = buildScope2FactorState(state, prompt, undefined, GRID_FACTORS);
    assert.ok(selection.factor);
    const result = calculateScope2ChatState(selection.state, selection.factor);
    assert.equal(result.calculation.totalCo2e.value, expected);
    assert.equal(result.resultUnit, "tCO2");
  }
});

test("requested CEA year without a table row requires search or user input", () => {
  const prompt = "500,000 kWh in Gujarat in FY2022-23";
  const state = makeInitialScope2State(
    extractElectricity(prompt)!,
    extractRegion(prompt),
    extractReportingYear(prompt)
  );
  assert.deepEqual(resolveGridFactor("India", "FY2022-23"), {
    status: "search-required",
  });
  const selection = buildScope2FactorState(
    state,
    prompt,
    undefined,
    GRID_FACTORS
  );
  assert.equal(selection.factor, undefined);
  assert.equal(selection.state.status, "awaiting-factor");
});

test("numeric provenance validation blocks a factor introduced by model output", () => {
  const validation = validateNumericProvenance(
    "Calculated emissions: 888 tCO2 using 0.74 tCO2/MWh.",
    ["1.2 GWh", "FY2024-25", "0.710 tCO2/MWh", "852 tCO2"]
  );
  assert.equal(validation.valid, false);
  assert.deepEqual(validation.unprovenNumbers, ["888", "0.74"]);
});

test("an EU factor for a different reporting year is not substituted", () => {
  const initialState = makeInitialScope2State(
    { value: 250_000, unit: "kWh" },
    "India",
    "FY2025-26"
  );
  const cea = GRID_FACTORS.find(
    (factor) => factor.id === "cea-india-fy2025-26"
  );
  assert.ok(cea);
  const completedState = calculateScope2ChatState(initialState, cea).state;

  const euFactor = findNamedGridFactor(
    "redo with the EU average",
    completedState.reportingYear
  );
  assert.equal(euFactor, undefined);
  const selection = buildScope2FactorState(
    completedState,
    "redo with the EU average",
    undefined,
    GRID_FACTORS
  );
  assert.equal(selection.factor, undefined);
  assert.equal(selection.state.electricity.value, 250_000);
  assert.equal(selection.state.status, "awaiting-factor");
});

test("an explicitly supplied factor is used without asking for a table selection", () => {
  const prompt =
    "250,000 kWh in Maharashtra, FY 2025-26 using an emission factor of 0.675 tCO2/MWh";
  const electricity = extractElectricity(prompt);
  const userFactor = extractUserGridFactor(prompt);
  assert.ok(electricity);
  assert.deepEqual(userFactor, {
    value: 0.675,
    unit: "tCO2/MWh",
    originalUnit: "t CO2/MWh",
  });

  const state = makeInitialScope2State(
    electricity,
    "India",
    "FY2025-26"
  );
  const selection = buildScope2FactorState(
    state,
    prompt,
    undefined,
    GRID_FACTORS
  );
  assert.equal(selection.prompt, undefined);
  assert.equal(selection.factor?.userProvided, true);
  const result = calculateScope2ChatState(selection.state, selection.factor!);
  assert.equal(result.calculation.totalCo2e.value, 168.75);
  assert.match(result.state.warning || "", /BRSR Core.*CEA/i);
});

test("every sourced option has a source, year, and version", () => {
  for (const factor of GRID_FACTORS) {
    assert.ok(factor.source);
    assert.ok(factor.sourceUrl);
    assert.ok(factor.year);
    assert.ok(factor.version);
  }
  assert.deepEqual(
    GRID_FACTORS.map((factor) => factor.id).sort(),
    [
      "cea-india-fy2024-25",
      "cea-india-fy2025-26",
      "ember-eu-2025",
    ]
  );
});

test("each versioned GWP edition includes source provenance", () => {
  for (const edition of Object.values(gwpTable.editions)) {
    assert.ok(edition.source);
    assert.ok(edition.sourceUrl);
    assert.ok(edition.year);
    assert.ok(edition.version);
  }
});

test("the GWP edition defaults to AR6 and can be changed without re-entering inputs", () => {
  const state = makeInitialScope2State(
    { value: 250_000, unit: "kWh" },
    "India",
    "FY2025-26"
  );
  const factor = GRID_FACTORS.find(
    (row) => row.id === "cea-india-fy2025-26"
  );
  assert.ok(factor);
  const completed = calculateScope2ChatState(state, factor).state;
  assert.equal(completed.gwpEdition, "AR6");

  const choosing = buildScope2FactorState(
    completed,
    "Change the GWP edition",
    { type: "change-gwp" },
    GRID_FACTORS
  );
  assert.equal(choosing.state.status, "choosing-gwp");
  const changed = buildScope2FactorState(
    choosing.state,
    "Use GWP AR5",
    { type: "select-gwp", edition: "AR5" },
    GRID_FACTORS
  );
  assert.equal(changed.state.electricity.value, 250_000);
  assert.equal(changed.state.gwpEdition, "AR5");
  assert.equal(
    calculateScope2ChatState(changed.state, changed.factor!).state.result?.value,
    168.75
  );
});
