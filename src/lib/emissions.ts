export type GwpEdition = "AR5" | "AR6";
export type Gas = "CO2" | "CH4" | "N2O";
export type NumericLabel = "user-provided" | "calculated" | "retrieved" | "estimate";
export type InputLabel = "user-provided" | "estimate";
export type FactorLabel = "retrieved" | "user-provided" | "estimate";
export type CalorificBasis = "GCV" | "NCV";
export type MethaneOrigin = "fossil-fugitive" | "combustion" | "other";

export interface NumericValue<Unit extends string = string> {
  value: number;
  unit: Unit;
  label: NumericLabel;
}

export interface InputValue<Unit extends string = string> {
  value: number;
  unit: Unit;
  label: InputLabel;
}

export interface FactorRecord<Unit extends string = string> {
  value: number;
  unit: Unit;
  label: FactorLabel;
  source: string;
  year: string;
  version: string;
}

export type GwpFactor = FactorRecord<"tCO2e/tGas">;

export interface GwpFactorSet {
  edition: GwpEdition;
  co2: GwpFactor;
  methaneNonFossil: GwpFactor;
  methaneFossil: GwpFactor;
  n2o: GwpFactor;
}

export interface MissingInformation {
  field: string;
  label: "missing";
  reason: string;
}

export class MissingInputError extends Error {
  readonly missingInformation: MissingInformation[];

  constructor(fields: string[]) {
    super(`Missing required input: ${fields.join(", ")}.`);
    this.name = "MissingInputError";
    this.missingInformation = fields.map((field) => ({
      field,
      label: "missing",
      reason: "Provide this value before calculating emissions.",
    }));
  }
}

export class UnitMismatchError extends Error {
  constructor(fromUnit: string, toUnit: string) {
    super(`Cannot convert ${fromUnit} to ${toUnit}; the units are incompatible.`);
    this.name = "UnitMismatchError";
  }
}

export class CalorificBasisMismatchError extends Error {
  constructor(factorBasis: string, calorificBasis: string) {
    super(
      `Fuel factor basis ${factorBasis} does not match calorific-value basis ${calorificBasis}.`
    );
    this.name = "CalorificBasisMismatchError";
  }
}

export type ConvertibleUnit = "kg" | "t" | "kWh" | "MWh";
export type MassUnit = "kg" | "t";
export type ElectricityUnit = "kWh" | "MWh";

const UNIT_DIMENSIONS: Record<ConvertibleUnit, "mass" | "energy"> = {
  kg: "mass",
  t: "mass",
  kWh: "energy",
  MWh: "energy",
};

function assertFiniteNonNegative(value: number, field: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${field} must be a finite, non-negative number.`);
  }
}

function assertFinitePositive(value: number, field: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${field} must be a finite, positive number.`);
  }
}

export function convertUnit(
  value: number,
  fromUnit: string,
  toUnit: string
): number {
  assertFiniteNonNegative(value, "Value");

  if (
    !Object.prototype.hasOwnProperty.call(UNIT_DIMENSIONS, fromUnit) ||
    !Object.prototype.hasOwnProperty.call(UNIT_DIMENSIONS, toUnit)
  ) {
    throw new UnitMismatchError(fromUnit, toUnit);
  }

  const from = fromUnit as ConvertibleUnit;
  const to = toUnit as ConvertibleUnit;
  if (UNIT_DIMENSIONS[from] !== UNIT_DIMENSIONS[to]) {
    throw new UnitMismatchError(fromUnit, toUnit);
  }
  if (from === to) return value;

  const conversionFactors: Partial<Record<`${ConvertibleUnit}:${ConvertibleUnit}`, number>> = {
    "kg:t": 0.001,
    "t:kg": 1000,
    "kWh:MWh": 0.001,
    "MWh:kWh": 1000,
  };
  const factor = conversionFactors[`${from}:${to}`];
  if (factor === undefined) throw new UnitMismatchError(fromUnit, toUnit);
  return value * factor;
}

function requireFactor<Unit extends string>(
  factor: FactorRecord<Unit>,
  field: string
): void {
  if (!factor) throw new MissingInputError([field]);
  assertFiniteNonNegative(factor.value, `${field} factor`);
  for (const [name, value] of [
    ["source", factor.source],
    ["year", factor.year],
    ["version", factor.version],
  ] as const) {
    if (typeof value !== "string" || value.trim() === "") {
      throw new MissingInputError([`${field} ${name}`]);
    }
  }
}

export function assertCalorificBasisMatch(
  factorBasis: CalorificBasis,
  calorificBasis: CalorificBasis
): void {
  if (factorBasis !== calorificBasis) {
    throw new CalorificBasisMismatchError(factorBasis, calorificBasis);
  }
}

export type GasMassInput =
  | { gas: "CO2"; mass: NumericValue<MassUnit> }
  | {
      gas: "CH4";
      mass: NumericValue<MassUnit>;
      methaneOrigin: MethaneOrigin;
    }
  | { gas: "N2O"; mass: NumericValue<MassUnit> };

export interface GasEmission {
  gas: Gas;
  methaneOrigin?: MethaneOrigin;
  gasMass: NumericValue<"t">;
  gwpFactor: GwpFactor;
  co2e: NumericValue<"tCO2e">;
}

export interface Co2eCalculation {
  gwpEdition: GwpEdition;
  gasBreakdown: GasEmission[];
  totalCo2e: NumericValue<"tCO2e">;
}

function getGwpFactor(input: GasMassInput, factors: GwpFactorSet): GwpFactor {
  if (input.gas === "CO2") return factors.co2;
  if (input.gas === "N2O") return factors.n2o;
  return input.methaneOrigin === "fossil-fugitive"
    ? factors.methaneFossil
    : factors.methaneNonFossil;
}

export function calculateCo2e(
  gases: GasMassInput[],
  gwpFactors: GwpFactorSet
): Co2eCalculation {
  if (gases.length === 0) throw new MissingInputError(["gas mass"]);
  const gasBreakdown = gases.map((input) => {
    const massTonnes = convertUnit(input.mass.value, input.mass.unit, "t");
    const gwpFactor = getGwpFactor(input, gwpFactors);
    requireFactor(gwpFactor, `${input.gas} GWP`);
    if (gwpFactor.unit !== "tCO2e/tGas") {
      throw new UnitMismatchError(gwpFactor.unit, "tCO2e/tGas");
    }
    return {
      gas: input.gas,
      ...(input.gas === "CH4" ? { methaneOrigin: input.methaneOrigin } : {}),
      gasMass: { value: massTonnes, unit: "t" as const, label: input.mass.label },
      gwpFactor,
      co2e: {
        value: massTonnes * gwpFactor.value,
        unit: "tCO2e" as const,
        label: "calculated" as const,
      },
    };
  });

  return {
    gwpEdition: gwpFactors.edition,
    gasBreakdown,
    totalCo2e: {
      value: gasBreakdown.reduce((total, gas) => total + gas.co2e.value, 0),
      unit: "tCO2e",
      label: "calculated",
    },
  };
}

export interface ScopeCalculation {
  scope: "Scope 1" | "Scope 2";
  gwpEdition: GwpEdition;
  gasBreakdown: GasEmission[];
  totalCo2e: NumericValue<"tCO2e">;
  emissionFactors: FactorRecord[];
  assumptions: string[];
}

export interface Scope2Input {
  electricity: InputValue<ElectricityUnit>;
  factor: FactorRecord<"tCO2/MWh" | "tCO2e/MWh">;
  gwpFactors: GwpFactorSet;
}

export function calculateScope2(input: Scope2Input): ScopeCalculation {
  if (!input.electricity) throw new MissingInputError(["Scope 2 electricity use"]);
  const electricityMWh = convertUnit(
    input.electricity.value,
    input.electricity.unit,
    "MWh"
  );
  requireFactor(input.factor, "Scope 2");
  if (
    input.factor.unit !== "tCO2/MWh" &&
    input.factor.unit !== "tCO2e/MWh"
  ) {
    throw new UnitMismatchError(input.factor.unit, "tCO2/MWh or tCO2e/MWh");
  }

  if (input.factor.unit === "tCO2e/MWh") {
    const totalCo2e = {
      value: electricityMWh * input.factor.value,
      unit: "tCO2e" as const,
      label: "calculated" as const,
    };
    return {
      scope: "Scope 2",
      gwpEdition: input.gwpFactors.edition,
      gasBreakdown: [],
      totalCo2e,
      emissionFactors: [input.factor],
      assumptions: [
        "The selected grid factor is already an aggregate CO2e intensity; the source does not provide a gas-level breakdown.",
      ],
    };
  }

  const result = calculateCo2e(
    [
      {
        gas: "CO2",
        mass: {
          value: electricityMWh * input.factor.value,
          unit: "t",
          label: "calculated",
        },
      },
    ],
    input.gwpFactors
  );

  return {
    scope: "Scope 2",
    gwpEdition: result.gwpEdition,
    gasBreakdown: result.gasBreakdown,
    totalCo2e: result.totalCo2e,
    emissionFactors: [input.factor],
    assumptions: [
      "The electricity-grid factor is CO2-based; the reported CO2e uses the selected edition's CO2 GWP.",
    ],
  };
}

export type FuelFactorUnit =
  | "kg-gas/GJ"
  | "t-gas/GJ"
  | "kg-gas/TJ"
  | "t-gas/TJ";

export interface FuelEmissionFactor extends FactorRecord<FuelFactorUnit> {
  gas: Gas;
  calorificBasis: CalorificBasis;
}

export interface FuelInput {
  quantity: InputValue<MassUnit>;
  calorificValue: InputValue<"MJ/kg" | "GJ/t"> & {
    basis: CalorificBasis;
  };
  factors: FuelEmissionFactor[];
  gwpFactors: GwpFactorSet;
}

export interface Scope1Calculation extends ScopeCalculation {
  scope: "Scope 1";
  fuelEnergy: NumericValue<"GJ">;
}

export interface FleetDieselScope1Input {
  vehicles: number;
  kmPerVehicle: number;
  kmPerLitre: number;
  emissionFactor: number;
  emissionFactorUnit: string;
}

export interface FleetDieselScope1Calculation {
  annualDistanceKm: number;
  annualFuelLitres: number;
  annualEmissionsKgCO2e: number;
  annualEmissionsTonnesCO2e: number;
}

export interface UserProvidedVolumeFactorInput {
  quantityLitres: number;
  factorValue: number;
  factorMassUnit: "g" | "kg" | "t";
  gasUnit: "CO2" | "CO2e";
  activity: string;
}

export interface UserProvidedVolumeFactorCalculation {
  emissionsKg: number;
  emissionsTonnes: number;
  emissionsUnit: "CO2" | "CO2e";
}

export function parseUserProvidedVolumeFactor(
  text: string
): UserProvidedVolumeFactorInput | undefined {
  const normalized = text.replace(/₂/g, "2");
  const quantityMatch = normalized.match(
    /\b(\d[\d,]*(?:\.\d+)?)\s*(?:litres?|liters?|L)\b/i
  );
  const factorMatch = normalized.match(
    /\b(\d[\d,]*(?:\.\d+)?)\s*(g|kg|t|tonnes?)\s*(CO2e?)\s*(?:\/|per)\s*(litres?|liters?|L)\b/i
  );
  if (!quantityMatch || !factorMatch) return undefined;

  const quantityLitres = Number(quantityMatch[1].replace(/,/g, ""));
  const factorValue = Number(factorMatch[1].replace(/,/g, ""));
  if (
    !Number.isFinite(quantityLitres) ||
    quantityLitres <= 0 ||
    !Number.isFinite(factorValue) ||
    factorValue <= 0
  ) {
    return undefined;
  }

  const activityMatch = normalized.match(
    /\b(diesel|petrol|gasoline|fuel oil|kerosene|natural gas)\b/i
  );
  const rawMassUnit = factorMatch[2].toLowerCase();
  return {
    quantityLitres,
    factorValue,
    factorMassUnit: rawMassUnit.startsWith("t") ? "t" : rawMassUnit === "g" ? "g" : "kg",
    gasUnit: factorMatch[3].toUpperCase() === "CO2E" ? "CO2e" : "CO2",
    activity: activityMatch
      ? `${activityMatch[1]} combustion`
      : "fuel combustion",
  };
}

export function calculateUserProvidedVolumeFactor(
  input: UserProvidedVolumeFactorInput
): UserProvidedVolumeFactorCalculation {
  assertFinitePositive(input.quantityLitres, "Fuel quantity");
  assertFinitePositive(input.factorValue, "Emission factor");
  const factorKg =
    input.factorMassUnit === "g"
      ? input.factorValue / 1000
      : input.factorMassUnit === "t"
        ? input.factorValue * 1000
        : input.factorValue;
  const emissionsKg = input.quantityLitres * factorKg;
  return {
    emissionsKg,
    emissionsTonnes: emissionsKg / 1000,
    emissionsUnit: input.gasUnit,
  };
}

export function calculateFleetDieselScope1(
  input: FleetDieselScope1Input
): FleetDieselScope1Calculation {
  if (!Number.isInteger(input.vehicles)) {
    throw new RangeError("Vehicle count must be a whole number.");
  }
  assertFinitePositive(input.vehicles, "Vehicle count");
  assertFinitePositive(input.kmPerVehicle, "Annual kilometres per vehicle");
  assertFinitePositive(input.kmPerLitre, "Kilometres per litre");
  assertFinitePositive(input.emissionFactor, "Diesel emission factor");

  const normalizedFactorUnit = input.emissionFactorUnit
    .toLowerCase()
    .replace(/\s+/g, "");
  if (
    normalizedFactorUnit !== "kgco2e/litre" &&
    normalizedFactorUnit !== "kgco2e/liter"
  ) {
    throw new UnitMismatchError(input.emissionFactorUnit, "kg CO2e/litre");
  }

  const annualDistanceKm = input.vehicles * input.kmPerVehicle;
  const annualFuelLitres = annualDistanceKm / input.kmPerLitre;
  const annualEmissionsKgCO2e = annualFuelLitres * input.emissionFactor;

  return {
    annualDistanceKm,
    annualFuelLitres,
    annualEmissionsKgCO2e,
    annualEmissionsTonnesCO2e: annualEmissionsKgCO2e / 1000,
  };
}

function factorToTonnesPerGJ(factor: FuelEmissionFactor): number {
  switch (factor.unit) {
    case "kg-gas/GJ":
    case "t-gas/TJ":
      return factor.value / 1000;
    case "t-gas/GJ":
      return factor.value;
    case "kg-gas/TJ":
      return factor.value / 1_000_000;
  }
}

export function calculateScope1Fuel(input: FuelInput): Scope1Calculation {
  if (!input.quantity) throw new MissingInputError(["fuel quantity"]);
  if (!input.calorificValue) {
    throw new MissingInputError(["fuel calorific value and basis"]);
  }
  if (!input.factors || input.factors.length === 0) {
    throw new MissingInputError(["fuel emission factor(s)"]);
  }
  if (
    input.calorificValue.unit !== "MJ/kg" &&
    input.calorificValue.unit !== "GJ/t"
  ) {
    throw new UnitMismatchError(input.calorificValue.unit, "MJ/kg or GJ/t");
  }

  const quantityTonnes = convertUnit(
    input.quantity.value,
    input.quantity.unit,
    "t"
  );
  assertFiniteNonNegative(input.calorificValue.value, "Calorific value");
  const seenGases = new Set<Gas>();
  const gases: GasMassInput[] = input.factors.map((factor) => {
    assertCalorificBasisMatch(
      factor.calorificBasis,
      input.calorificValue.basis
    );
    requireFactor(factor, `Scope 1 ${factor.gas}`);
    if (seenGases.has(factor.gas)) {
      throw new Error(`More than one fuel factor was provided for ${factor.gas}.`);
    }
    seenGases.add(factor.gas);
    const energyUnitFactor = factorToTonnesPerGJ(factor);
    // MJ/kg and GJ/t have the same numeric value.
    const gasMass = quantityTonnes * input.calorificValue.value * energyUnitFactor;
    return factor.gas === "CH4"
      ? {
          gas: "CH4",
          methaneOrigin: "combustion",
          mass: { value: gasMass, unit: "t", label: "calculated" },
        }
      : {
          gas: factor.gas,
          mass: { value: gasMass, unit: "t", label: "calculated" },
        };
  });
  const missingFactors = (["CO2", "CH4", "N2O"] as const)
    .filter((gas) => !seenGases.has(gas))
    .map((gas) => `Scope 1 ${gas} emission factor`);
  if (missingFactors.length > 0) {
    throw new MissingInputError(missingFactors);
  }
  const result = calculateCo2e(gases, input.gwpFactors);

  return {
    scope: "Scope 1",
    gwpEdition: result.gwpEdition,
    gasBreakdown: result.gasBreakdown,
    totalCo2e: result.totalCo2e,
    emissionFactors: input.factors,
    fuelEnergy: {
      value: quantityTonnes * input.calorificValue.value,
      unit: "GJ",
      label: "calculated",
    },
    assumptions: [
      `Fuel calorific value and factors use the ${input.calorificValue.basis} basis.`,
      "Combustion methane uses the non-fossil methane GWP; combustion CO2 is counted separately in the CO2 factor.",
    ],
  };
}

export type OutputAmount = InputValue<string>;

export interface RevenueAmount extends InputValue<string> {
  currency: string;
}

export interface PppRate
  extends Omit<
    InputValue<"local-currency-per-international-dollar">,
    "label"
  > {
  label: "user-provided";
  currency: string;
}

export interface IntensityCalculation {
  outputIntensity?: NumericValue<string>;
  pppAdjustedRevenue?: NumericValue<"international-dollar">;
  revenueIntensity?: NumericValue<"tCO2e/international-dollar">;
  missingInformation: MissingInformation[];
}

export function calculateIntensity(
  emissions: NumericValue<"tCO2e">,
  inputs: {
    output?: OutputAmount;
    revenue?: RevenueAmount;
    pppRate?: PppRate;
  }
): IntensityCalculation {
  assertFiniteNonNegative(emissions.value, "Scope 1+2 emissions");
  const missingInformation: MissingInformation[] = [];
  let outputIntensity: NumericValue<string> | undefined;
  let pppAdjustedRevenue: NumericValue<"international-dollar"> | undefined;
  let revenueIntensity:
    | NumericValue<"tCO2e/international-dollar">
    | undefined;

  if (inputs.output) {
    assertFinitePositive(inputs.output.value, "Output quantity");
    outputIntensity = {
      value: emissions.value / inputs.output.value,
      unit: `tCO2e/${inputs.output.unit}`,
      label: "calculated",
    };
  }

  if (inputs.revenue && !inputs.pppRate) {
    missingInformation.push({
      field: "PPP rate",
      label: "missing",
      reason: "Provide the PPP rate to calculate revenue intensity.",
    });
  } else if (inputs.pppRate && !inputs.revenue) {
    missingInformation.push({
      field: "revenue",
      label: "missing",
      reason: "Provide revenue to calculate PPP-adjusted revenue intensity.",
    });
  } else if (inputs.revenue && inputs.pppRate) {
    assertFinitePositive(inputs.revenue.value, "Revenue");
    assertFinitePositive(inputs.pppRate.value, "PPP rate");
    if (inputs.revenue.currency !== inputs.pppRate.currency) {
      throw new UnitMismatchError(
        inputs.revenue.currency,
        inputs.pppRate.currency
      );
    }
    const adjustedRevenue = inputs.revenue.value / inputs.pppRate.value;
    pppAdjustedRevenue = {
      value: adjustedRevenue,
      unit: "international-dollar",
      label: "calculated",
    };
    revenueIntensity = {
      value: emissions.value / adjustedRevenue,
      unit: "tCO2e/international-dollar",
      label: "calculated",
    };
  }

  return {
    outputIntensity,
    pppAdjustedRevenue,
    revenueIntensity,
    missingInformation,
  };
}

export interface BRSRCalculation {
  gwpEdition: GwpEdition;
  scope1: ScopeCalculation;
  scope2: ScopeCalculation;
  totalScope1And2: NumericValue<"tCO2e">;
  gasTotals: Array<{
    gas: Gas;
    gasMass: NumericValue<"t">;
    co2e: NumericValue<"tCO2e">;
  }>;
  intensities: IntensityCalculation;
  emissionFactors: FactorRecord[];
  assumptions: string[];
  missingInformation: MissingInformation[];
}

export function combineScopes(
  scope1: ScopeCalculation,
  scope2: ScopeCalculation,
  intensityInputs: {
    output?: OutputAmount;
    revenue?: RevenueAmount;
    pppRate?: PppRate;
  } = {}
): BRSRCalculation {
  if (scope1.scope !== "Scope 1" || scope2.scope !== "Scope 2") {
    throw new Error("Provide one Scope 1 and one Scope 2 result.");
  }
  if (scope1.gwpEdition !== scope2.gwpEdition) {
    throw new Error("Scope calculations must use the same GWP edition.");
  }

  const emissions = [...scope1.gasBreakdown, ...scope2.gasBreakdown];
  const gases: Gas[] = ["CO2", "CH4", "N2O"];
  const gasTotals = gases
    .map((gas) => {
      const entries = emissions.filter((entry) => entry.gas === gas);
      if (entries.length === 0) return undefined;
      return {
        gas,
        gasMass: {
          value: entries.reduce((sum, entry) => sum + entry.gasMass.value, 0),
          unit: "t" as const,
          label: "calculated" as const,
        },
        co2e: {
          value: entries.reduce((sum, entry) => sum + entry.co2e.value, 0),
          unit: "tCO2e" as const,
          label: "calculated" as const,
        },
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== undefined);

  const totalScope1And2 = {
    value: scope1.totalCo2e.value + scope2.totalCo2e.value,
    unit: "tCO2e" as const,
    label: "calculated" as const,
  };
  const intensities = calculateIntensity(totalScope1And2, intensityInputs);

  return {
    gwpEdition: scope1.gwpEdition,
    scope1,
    scope2,
    totalScope1And2,
    gasTotals,
    intensities,
    emissionFactors: [...scope1.emissionFactors, ...scope2.emissionFactors],
    assumptions: [...scope1.assumptions, ...scope2.assumptions],
    missingInformation: intensities.missingInformation,
  };
}
