import assert from "node:assert/strict";
import test from "node:test";
import {
  assertCalorificBasisMatch,
  calculateCo2e,
  calculateFleetDieselScope1,
  calculateIntensity,
  calculateScope2,
  calculateUserProvidedVolumeFactor,
  CalorificBasisMismatchError,
  convertUnit,
  GwpEdition,
  GwpFactorSet,
  parseUserProvidedVolumeFactor,
} from "../src/lib/emissions";

function gwpFactors(edition: GwpEdition): GwpFactorSet {
  const values =
    edition === "AR6"
      ? { co2: 1, methaneNonFossil: 27, methaneFossil: 29.8, n2o: 273 }
      : { co2: 1, methaneNonFossil: 28, methaneFossil: 30, n2o: 265 };
  const factor = (value: number) => ({
    value,
    unit: "tCO2e/tGas" as const,
    label: "retrieved" as const,
    source: `IPCC ${edition} values supplied by the user`,
    year: "not specified in request",
    version: `${edition}, 100-year horizon`,
  });

  return {
    edition,
    co2: factor(values.co2),
    methaneNonFossil: factor(values.methaneNonFossil),
    methaneFossil: factor(values.methaneFossil),
    n2o: factor(values.n2o),
  };
}

test("CO2e uses the selected AR6 and AR5 100-year GWP values", () => {
  const gases = [
    {
      gas: "CO2" as const,
      mass: { value: 1000, unit: "t" as const, label: "user-provided" as const },
    },
    {
      gas: "CH4" as const,
      methaneOrigin: "combustion" as const,
      mass: { value: 2, unit: "t" as const, label: "user-provided" as const },
    },
    {
      gas: "N2O" as const,
      mass: { value: 0.5, unit: "t" as const, label: "user-provided" as const },
    },
  ];

  assert.equal(calculateCo2e(gases, gwpFactors("AR6")).totalCo2e.value, 1190.5);
  assert.equal(calculateCo2e(gases, gwpFactors("AR5")).totalCo2e.value, 1188.5);
});

test("fossil-fugitive methane alone uses the fossil GWP", () => {
  const factors = gwpFactors("AR6");
  const combustion = calculateCo2e(
    [
      {
        gas: "CH4",
        methaneOrigin: "combustion",
        mass: { value: 1, unit: "t", label: "user-provided" },
      },
    ],
    factors
  );
  const fugitive = calculateCo2e(
    [
      {
        gas: "CH4",
        methaneOrigin: "fossil-fugitive",
        mass: { value: 1, unit: "t", label: "user-provided" },
      },
    ],
    factors
  );

  assert.equal(combustion.totalCo2e.value, 27);
  assert.equal(fugitive.totalCo2e.value, 29.8);
});

test("Scope 2 calculates MWh times the supplied CEA CO2 factor", () => {
  const result = calculateScope2({
    electricity: {
      value: 1000,
      unit: "MWh",
      label: "user-provided",
    },
    factor: {
      value: 0.675,
      unit: "tCO2/MWh",
      label: "retrieved",
      source: "CEA CO2 Baseline Database",
      year: "FY2025-26",
      version: "v22.0",
    },
    gwpFactors: gwpFactors("AR6"),
  });

  assert.equal(result.totalCo2e.value, 675);
  assert.equal(result.gasBreakdown[0].gas, "CO2");
});

test("unit conversions normalize mass and electricity without guessing", () => {
  assert.equal(convertUnit(1000, "kg", "t"), 1);
  assert.equal(convertUnit(1000, "kWh", "MWh"), 1);
  assert.throws(() => convertUnit(1, "kg", "MWh"), /incompatible/);
});

test("a GCV/NCV mismatch is rejected", () => {
  assert.throws(
    () => assertCalorificBasisMatch("GCV", "NCV"),
    CalorificBasisMismatchError
  );
});

test("output intensity divides Scope 1+2 tCO2e by user-provided output", () => {
  const result = calculateIntensity(
    { value: 60, unit: "tCO2e", label: "calculated" },
    {
      output: { value: 20, unit: "units", label: "user-provided" },
    }
  );

  assert.equal(result.outputIntensity?.value, 3);
  assert.equal(result.outputIntensity?.unit, "tCO2e/units");
});

test("fleet diesel Scope 1 emissions use unrounded intermediate values", () => {
  const result = calculateFleetDieselScope1({
    vehicles: 5,
    kmPerVehicle: 20_000,
    kmPerLitre: 15,
    emissionFactor: 2.68,
    emissionFactorUnit: "kg CO2e/litre",
  });

  assert.equal(result.annualDistanceKm, 100_000);
  assert.equal(result.annualFuelLitres, 100_000 / 15);
  assert.equal(result.annualEmissionsKgCO2e.toFixed(2), "17866.67");
  assert.equal(result.annualEmissionsTonnesCO2e.toFixed(2), "17.87");
});

test("user-provided boiler diesel quantity and factor calculate without more questions", () => {
  const parsed = parseUserProvidedVolumeFactor(
    "A factory burns 5,000 litres of diesel in its boilers. Using an emission factor of 2.68 kg CO₂e/litre, calculate its Scope 1 emissions."
  );
  assert.deepEqual(parsed, {
    quantityLitres: 5_000,
    factorValue: 2.68,
    factorMassUnit: "kg",
    gasUnit: "CO2e",
    activity: "diesel combustion",
  });
  assert.deepEqual(
    calculateUserProvidedVolumeFactor(parsed!),
    {
      emissionsKg: 13_400,
      emissionsTonnes: 13.4,
      emissionsUnit: "CO2e",
    }
  );
});
