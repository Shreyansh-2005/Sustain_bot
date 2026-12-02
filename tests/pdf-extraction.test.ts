import assert from "node:assert/strict";
import test from "node:test";
import { extractPdfTables, PdfLine } from "../src/lib/pdf-extraction";

function line(y: number, text: string, cells: string[]): PdfLine {
  return { y, text, cells, items: [] };
}

test("captioned PDF tables retain title, headers, rows, and page number", () => {
  const tables = extractPdfTables(
    [
      line(100, "Table 1. Climate impact for packaging", ["Table 1. Climate impact for packaging"]),
      line(88, "The data are expressed per functional unit.", ["The data are expressed per functional unit."]),
      line(65, "Alternative Energy (MJ) Impact (kg CO2e)", [
        "Alternative",
        "Energy (MJ)",
        "Impact (kg CO2e)",
      ]),
      line(50, "Virgin 40 1200", ["Virgin", "40", "1200"]),
      line(39, "Recycled 20 400", ["Recycled", "20", "400"]),
      line(10, "The paper was published in 2024.", ["The paper was published in 2024."]),
    ],
    6
  );

  assert.equal(tables.length, 1);
  assert.equal(
    tables[0].title,
    "Table 1. Climate impact for packaging The data are expressed per functional unit."
  );
  assert.deepEqual(tables[0].headers, [
    "Alternative",
    "Energy (MJ)",
    "Impact (kg CO2e)",
  ]);
  assert.deepEqual(tables[0].rows, [
    ["Virgin", "40", "1200"],
    ["Recycled", "20", "400"],
  ]);
  assert.equal(tables[0].pageNumber, 6);
});

test("uncaptioned numeric text is not emitted as table evidence", () => {
  const tables = extractPdfTables(
    [
      line(100, "The study reports 40 MJ and 1200 kg CO2e.", [
        "The study reports",
        "40 MJ",
        "and 1200 kg CO2e.",
      ]),
      line(88, "A second result reports 20 MJ and 400 kg CO2e.", [
        "A second result reports",
        "20 MJ",
        "and 400 kg CO2e.",
      ]),
    ],
    3
  );

  assert.deepEqual(tables, []);
});
