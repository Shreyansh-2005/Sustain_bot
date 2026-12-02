import factorTable from "../data/electricity-grid-factors.v1.json";
import gwpTable from "../data/gwp-factors.v1.json";
import {
  calculateScope2,
} from "./emissions";
import type {
  GwpFactorSet,
  GwpEdition,
  ScopeCalculation,
} from "./emissions";
import type {
  ClarificationPrompt,
  PendingClarification,
  Scope2Action,
  Scope2ConversationState,
  Scope2Factor,
  Scope2FactorOption,
} from "../types/chat";

const gridFactors = factorTable as {
  schemaVersion: string;
  factors: Scope2Factor[];
};
const gwpEditions = gwpTable.editions as Record<
  GwpEdition,
  {
    source: string;
    year: string;
    version: string;
    values: {
      CO2: number;
      CH4NonFossil: number;
      CH4Fossil: number;
      N2O: number;
    };
  }
>;

export const GRID_FACTOR_TABLE_VERSION = gridFactors.schemaVersion;
export const GRID_FACTORS = gridFactors.factors.filter(
  (factor) =>
    factor.source.trim() !== "" &&
    factor.year.trim() !== "" &&
    factor.version.trim() !== "" &&
    factor.sourceUrl
);

const INDIA_REGION_PATTERN =
  /\b(?:india|andhra pradesh|arunachal pradesh|assam|bihar|chhattisgarh|goa|gujarat|haryana|himachal pradesh|jharkhand|karnataka|kerala|madhya pradesh|maharashtra|manipur|meghalaya|mizoram|nagaland|odisha|punjab|rajasthan|sikkim|tamil nadu|telangana|tripura|uttar pradesh|uttarakhand|west bengal|andaman and nicobar islands|chandigarh|dadra and nagar haveli|daman and diu|delhi|jammu and kashmir|ladakh|lakshadweep|puducherry|mumbai|navi mumbai|pune|nagpur|nashik|ahmedabad|surat|vadodara|rajkot|bhavnagar|jaipur|jodhpur|udaipur|kota|bengaluru|bangalore|mysuru|mysore|mangaluru|hubli|chennai|coimbatore|madurai|tiruchirappalli|hyderabad|visakhapatnam|vijayawada|tirupati|kochi|thiruvananthapuram|kozhikode|kolkata|howrah|siliguri|lucknow|kanpur|agra|varanasi|prayagraj|meerut|noida|gurugram|gurgaon|faridabad|chandigarh|bhopal|indore|gwalior|jabalpur|patna|ranchi|jamshedpur|bhubaneswar|cuttack|amritsar|ludhiana|dehradun|shimla|guwahati|imphal|shillong|aizawl|kohima|gangtok|agartala|panaji|dispur)\b/i;
const EU_REGION_PATTERN = /\b(?:eu|european union)\b/i;

export interface ExtractedElectricity {
  value: number;
  unit: ElectricityUnit;
}

export type Scope2ClarificationChoice =
  | "annual-kwh"
  | "monthly-kwh"
  | "bill"
  | "other";

export function getScope2ClarificationChoice(
  text: string
): Scope2ClarificationChoice | undefined {
  const choice = text.trim();
  if (/^(?:i(?:'|’)ll|i will) provide annual electricity consumption in kwh\.?$/i.test(choice)) {
    return "annual-kwh";
  }
  if (/^(?:i(?:'|’)ll|i will) provide the combined total from my monthly electricity bills in kwh\.?$/i.test(choice)) {
    return "monthly-kwh";
  }
  if (/^(?:i(?:'|’)ll|i will) provide the combined kwh total from my electricity bills\.?$/i.test(choice)) {
    return "bill";
  }
  if (/^other$/i.test(choice)) return "other";
  return undefined;
}

export function parseBareScope2Electricity(
  text: string
): { value: number; unit: "kWh" } | undefined {
  const match = text.trim().match(/^(\d[\d,]*(?:\.\d+)?)\s*(?:kwh)?$/i);
  if (!match) return undefined;
  const value = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(value) && value > 0
    ? { value, unit: "kWh" }
    : undefined;
}

export function createScope2ConsumptionClarification(
  originalRequest: string,
  selectedOption?: Scope2ClarificationChoice
): { prompt: ClarificationPrompt; context: PendingClarification } {
  const questions: Record<Scope2ClarificationChoice, string> = {
    "annual-kwh": "What was the annual electricity consumption in kWh?",
    "monthly-kwh":
      "What is the combined consumption across the reporting period, in kWh? Add the applicable monthly bills before entering the total.",
    bill: "What is the combined kWh total across the reporting period? Please include which billing period it covers.",
    other:
      "Type the electricity amount and its unit (kWh, MWh, GWh, TWh, or GJ).",
  };
  const question = selectedOption
    ? questions[selectedOption]
    : "How would you like to provide the electricity consumption?";
  return {
    prompt: {
      question,
      options: selectedOption
        ? []
        : [
            {
              label: "Annual electricity consumption (kWh)",
              value: "I'll provide annual electricity consumption in kWh.",
            },
            {
              label: "Monthly bills (I'll provide their combined kWh total)",
              value:
                "I'll provide the combined total from my monthly electricity bills in kWh.",
            },
            {
              label: "Combined total from electricity bills",
              value:
                "I'll provide the combined kWh total from my electricity bills.",
            },
            { label: "Other", value: "Other" },
          ],
    },
    context: {
      kind: "scope2-electricity",
      originalRequest,
      ...(selectedOption ? { selectedOption } : {}),
    },
  };
}

export type ElectricityUnit = "kWh" | "MWh" | "GWh" | "TWh" | "GJ";

const ELECTRICITY_TO_MWH: Record<ElectricityUnit, number> = {
  kWh: 0.001,
  MWh: 1,
  GWh: 1_000,
  TWh: 1_000_000,
  GJ: 1 / 3.6,
};

export function normalizeElectricityToMWh(
  value: number,
  unit: ElectricityUnit
): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError("Electricity use must be finite and positive.");
  }
  return value * ELECTRICITY_TO_MWH[unit];
}

function numericTokens(text: string): Array<{ token: string; value: number; index: number }> {
  const tokens: Array<{ token: string; value: number; index: number }> = [];
  const pattern = /\d[\d,]*(?:\.\d+)?/g;
  for (const match of Array.from(text.matchAll(pattern))) {
    const token = match[0];
    const value = Number(token.replace(/,/g, ""));
    if (Number.isFinite(value)) {
      tokens.push({ token, value, index: match.index ?? 0 });
    }
  }
  return tokens;
}

export function validateNumericProvenance(
  response: string,
  allowedEvidence: string[]
): { valid: boolean; unprovenNumbers: string[] } {
  const allowedNumbers = new Set(
    allowedEvidence.flatMap((evidence) =>
      numericTokens(evidence).map(({ value }) => value)
    )
  );
  const unprovenNumbers = numericTokens(response)
    .filter(({ value, index }) => {
      if (/\bScope\s*$/i.test(response.slice(Math.max(0, index - 12), index))) {
        return false;
      }
      return !allowedNumbers.has(value);
    })
    .map(({ token }) => token);
  return { valid: unprovenNumbers.length === 0, unprovenNumbers };
}

export interface ExtractedGridFactor {
  value: number;
  unit: "tCO2/MWh" | "tCO2e/MWh";
  originalUnit: string;
}

function createGwpFactors(edition: GwpEdition): GwpFactorSet {
  const record = gwpEditions[edition];
  const factor = (value: number) => ({
    value,
    unit: "tCO2e/tGas" as const,
    label: "retrieved" as const,
    source: record.source,
    year: record.year,
    version: record.version,
  });

  return {
    edition,
    co2: factor(record.values.CO2),
    methaneNonFossil: factor(record.values.CH4NonFossil),
    methaneFossil: factor(record.values.CH4Fossil),
    n2o: factor(record.values.N2O),
  };
}

export interface Scope2ChatCalculation {
  state: Scope2ConversationState;
  calculation: ScopeCalculation;
  resultUnit: "tCO2" | "tCO2e";
}

export function calculateScope2ChatState(
  state: Scope2ConversationState,
  factor: Scope2Factor
): Scope2ChatCalculation {
  const calculation = calculateScope2({
    electricity: {
      value: normalizeElectricityToMWh(
        state.electricity.value,
        state.electricity.unit
      ),
      unit: "MWh",
      label: "user-provided",
    },
    factor: {
      value: factor.value,
      unit: factor.unit,
      label: factor.userProvided ? "user-provided" : "retrieved",
      source: factor.source,
      year: factor.year,
      version: factor.version,
    },
    gwpFactors: createGwpFactors(state.gwpEdition),
  });
  const resultUnit = factor.unit === "tCO2/MWh" ? "tCO2" : "tCO2e";
  const warning =
    state.region === "India" && !factor.id.startsWith("cea-india-")
      ? "BRSR Core reporting requires the CEA all-India weighted-average factor. This result uses a non-CEA factor as requested."
      : undefined;

  return {
    calculation,
    resultUnit,
    state: {
      ...state,
      factor,
      status: "complete",
      result: { value: calculation.totalCo2e.value, unit: resultUnit },
      warning,
      pendingFactorLabel: undefined,
    },
  };
}

export function extractElectricity(text: string): ExtractedElectricity | undefined {
  const match = text.match(
    /\b(\d[\d,]*(?:\.\d+)?)\s*(TWh|GWh|MWh|kWh|GJ)\b/i
  );
  if (!match) return undefined;
  const value = Number(match[1].replace(/,/g, ""));
  if (!Number.isFinite(value) || value <= 0) return undefined;
  const unit = match[2].toLowerCase();
  return {
    value,
    unit:
      unit === "twh"
        ? "TWh"
        : unit === "gwh"
          ? "GWh"
          : unit === "mwh"
            ? "MWh"
            : unit === "gj"
              ? "GJ"
              : "kWh",
  };
}

export function extractReportingYear(text: string): string | undefined {
  const match = text.match(
    /\bFY\s*(20\d{2})\s*[-–]\s*(\d{2,4})\b/i
  );
  if (!match) return undefined;
  const endingYear = match[2].length === 4 ? match[2].slice(2) : match[2];
  return `FY${match[1]}-${endingYear}`;
}

export function extractRegion(
  text: string,
  inferredRegion?: "India" | "European Union" | "other" | "unknown"
): string | undefined {
  if (INDIA_REGION_PATTERN.test(text)) return "India";
  if (EU_REGION_PATTERN.test(text)) return "European Union";
  if (inferredRegion === "India" || inferredRegion === "European Union") {
    return inferredRegion;
  }
  return undefined;
}

export function extractUserGridFactor(
  text: string
): ExtractedGridFactor | undefined {
  const match = text.match(
    /\b(\d[\d,]*(?:\.\d+)?)\s*(t|kg|g)?\s*(CO2e?)\s*(?:\/|per)\s*(MWh|kWh)\b/i
  );
  if (!match) return undefined;

  const amount = Number(match[1].replace(/,/g, ""));
  const massUnit = (match[2] || "t").toLowerCase();
  const gasUnit = match[3].toLowerCase();
  const energyUnit = match[4].toLowerCase();
  if (!Number.isFinite(amount) || amount <= 0) return undefined;

  const scale =
    massUnit === "t"
      ? energyUnit === "kwh" ? 1000 : 1
      : massUnit === "kg"
        ? energyUnit === "kwh" ? 1 : 0.001
        : energyUnit === "kwh" ? 0.001 : 0.000001;
  const isCo2e = gasUnit === "co2e";
  return {
    value: amount * scale,
    unit: isCo2e ? "tCO2e/MWh" : "tCO2/MWh",
    originalUnit: `${match[2] || "t"} ${match[3]}/${match[4]}`,
  };
}

export function isScope2CalculationRequest(
  text: string,
  state?: Scope2ConversationState
): boolean {
  if (
    state &&
    (Boolean(extractUserGridFactor(text)) ||
      /\b(?:scope\s*2|electricity|grid|factor|emissions?|carbon|recalculate|redo|change|use|AR[56]|EU|CEA)\b/i.test(
        text
      ))
  ) {
    return true;
  }
  return Boolean(extractElectricity(text)) && /\b(?:scope\s*2|emissions?|carbon|electricity|grid|GHG|BRSR)\b/i.test(text);
}

function factorMatchesYear(factor: Scope2Factor, reportingYear?: string): boolean {
  if (!reportingYear) return true;
  return factor.year === reportingYear;
}

export function resolveGridFactor(
  region?: string,
  reportingYear?: string
): { status: "resolved"; factor: Scope2Factor } | { status: "search-required" } {
  const factor =
    region === "India" && reportingYear
      ? GRID_FACTORS.find(
          (candidate) =>
            candidate.region === "India" &&
            candidate.id.startsWith("cea-india-") &&
            candidate.year === reportingYear
        )
      : undefined;
  return factor
    ? { status: "resolved", factor }
    : { status: "search-required" };
}

export function getScope2FactorOptions(
  region?: string,
  reportingYear?: string,
  brsrContext = false
): Scope2FactorOption[] {
  const indiaContext = region === "India" || brsrContext;
  const recommendedFactorId = indiaContext
    ? reportingYear
      ? GRID_FACTORS.find(
          (factor) =>
            factor.id.startsWith("cea-india-") &&
            factorMatchesYear(factor, reportingYear)
        )?.id
      : GRID_FACTORS.filter((factor) =>
          factor.id.startsWith("cea-india-")
        ).sort((left, right) => right.year.localeCompare(left.year))[0]?.id
    : undefined;
  const factors = GRID_FACTORS
    .filter((factor) => factorMatchesYear(factor, reportingYear))
    .map((factor) => ({
      ...factor,
      ...(factor.id === recommendedFactorId
        ? { recommended: true }
        : {}),
    }));

  return [
    ...factors,
    {
      id: "user-provided",
      label: "I'll provide my own value",
      userProvided: true,
    },
  ];
}

export function findGridFactorById(id: string): Scope2Factor | undefined {
  return GRID_FACTORS.find((factor) => factor.id === id);
}

export function findNamedGridFactor(
  text: string,
  reportingYear?: string
): Scope2Factor | undefined {
  const lower = text.toLowerCase();
  const candidates = GRID_FACTORS.filter((factor) =>
    factorMatchesYear(factor, reportingYear)
  );
  if (/\b(?:eu|european union)\b/i.test(lower)) {
    return candidates.find((factor) => factor.region === "European Union");
  }
  if (/\b(?:cea|india)\b/i.test(lower)) {
    return candidates.find(
      (factor) =>
        factor.region === "India" &&
        (!reportingYear || factor.year === reportingYear)
    );
  }
  return undefined;
}

export function createUserGridFactor(
  input: ExtractedGridFactor,
  originalUnit: string,
  year?: string
): Scope2Factor {
  return {
    id: "user-provided",
    label: "User-provided electricity factor",
    region: "User-provided",
    value: input.value,
    unit: input.unit,
    source: "User-provided in conversation",
    year: year || "Not specified by user",
    version: `User-provided (${originalUnit})`,
    userProvided: true,
  };
}

export function makeInitialScope2State(
  electricity: ExtractedElectricity,
  region?: string,
  reportingYear?: string
): Scope2ConversationState {
  return {
    electricity,
    ...(region ? { region } : {}),
    ...(reportingYear ? { reportingYear } : {}),
    gwpEdition: "AR6",
    framework: "GHG Protocol",
    status: "awaiting-factor",
  };
}

export function buildScope2FactorState(
  state: Scope2ConversationState,
  text: string,
  action: Scope2Action | undefined,
  options: Scope2Factor[]
): { state: Scope2ConversationState; factor?: Scope2Factor; prompt?: string } {
  const explicit = extractUserGridFactor(text);
  if (explicit) {
    const factor = createUserGridFactor(
      explicit,
      explicit.originalUnit,
      state.reportingYear
    );
    return {
      state: { ...state, factor },
      factor,
    };
  }

  if (action?.type === "change-factor") {
    return {
      state: {
        ...state,
        factor: undefined,
        result: undefined,
        warning: undefined,
        status: "awaiting-factor",
      },
      prompt: "Choose an electricity emission factor. No factor has been assumed.",
    };
  }
  if (action?.type === "select-factor") {
    const factor = findGridFactorById(action.factorId);
    if (!factor || !options.some((option) => option.id === factor.id)) {
      throw new Error("That emission-factor option is not available for this reporting year.");
    }
    return { state, factor };
  }
  if (action?.type === "provide-own-factor") {
    const extracted = extractUserGridFactor(`${action.value} ${action.unit}`);
    if (!extracted) {
      throw new Error("Enter a supported factor such as 0.675 tCO2/MWh or 675 gCO2e/kWh.");
    }
    const factor = createUserGridFactor(
      extracted,
      extracted.originalUnit,
      state.reportingYear
    );
    return { state, factor };
  }
  if (action?.type === "change-gwp") {
    return {
      state: { ...state, status: "choosing-gwp" },
      prompt: "Choose the 100-year GWP edition for this report.",
    };
  }
  if (action?.type === "select-gwp") {
    return {
      state: { ...state, gwpEdition: action.edition },
      factor: state.factor,
    };
  }

  if (/provide my own value|use my own factor/i.test(text)) {
    return {
      state: { ...state, status: "awaiting-user-factor" },
      prompt: "Provide your factor value and unit (for example, 0.675 tCO2/MWh).",
    };
  }

  const namedFactor = findNamedGridFactor(text, state.reportingYear);
  const explicitChangeRequest =
    /\b(?:redo|recalculate|use|switch|change|instead|with)\b/i.test(text);
  if (namedFactor && explicitChangeRequest) {
    return { state, factor: namedFactor };
  }

  if (!explicitChangeRequest && state.region === "India" && state.reportingYear) {
    const resolved = resolveGridFactor("India", state.reportingYear);
    if (resolved.status === "resolved") {
      return { state, factor: resolved.factor };
    }
  }

  if (
    state.factor &&
    !explicitChangeRequest &&
    (!state.reportingYear || state.factor.year === state.reportingYear)
  ) {
    return { state, factor: state.factor };
  }

  if (
    explicitChangeRequest &&
    /\b(?:global|united states|US|USA|EU|european union)\b/i.test(text)
  ) {
    const requestedLabel = text.match(
      /\b(?:global|united states|US|USA|EU|european union)\b/i
    )?.[0];
    return {
      state: {
        ...state,
        factor: undefined,
        result: undefined,
        warning: undefined,
        pendingFactorLabel: requestedLabel,
        status: "awaiting-factor",
      },
      prompt: `No sourced ${requestedLabel} factor is available for this reporting year. Choose a listed sourced factor or provide your own value.`,
    };
  }

  return {
    state: {
      ...state,
      status: "awaiting-factor",
    },
    prompt: "Choose an electricity emission factor. No factor has been assumed.",
  };
}
