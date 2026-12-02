import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { ExtractedResearchTable } from "./search";

interface PositionedText {
  x: number;
  y: number;
  right: number;
  height: number;
  text: string;
}

export interface PdfLine {
  y: number;
  items: PositionedText[];
  text: string;
  cells: string[];
}

export interface ExtractedPdfDocument {
  pageCount: number;
  text: string;
  tables: ExtractedResearchTable[];
}

const TABLE_LABEL = /^\s*(?:table|tab\.?)\s*(?:\d+|[ivxlcdm]+)/i;
const NUMBER_PATTERN = /(?:^|[^A-Za-z0-9])[-+]?\d[\d,.]*(?:\s?%|\s?(?:kg|g|mg|t|tonnes?|kwh|mwh|mj|gj|co2e?|co₂e?|inr|₹)\b)?/i;

function textCells(items: PositionedText[]): string[] {
  const cells: string[] = [];
  let cell = "";
  let right = Number.NEGATIVE_INFINITY;

  for (const item of items) {
    const gap = item.x - right;
    if (cell && gap > Math.max(16, item.height * 2.2)) {
      cells.push(cell.trim());
      cell = item.text;
    } else {
      cell = cell ? `${cell} ${item.text}` : item.text;
    }
    right = item.right;
  }

  if (cell.trim()) cells.push(cell.trim());
  return cells.filter(Boolean);
}

function buildLines(items: PositionedText[]): PdfLine[] {
  const ordered = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: PdfLine[] = [];

  for (const item of ordered) {
    let line = lines.find(
      (candidate) =>
        Math.abs(candidate.y - item.y) <= Math.max(2.5, item.height * 0.3)
    );
    if (!line) {
      line = { y: item.y, items: [], text: "", cells: [] };
      lines.push(line);
    }
    line.items.push(item);
  }

  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    line.text = line.items.map((item) => item.text).join(" ").replace(/\s+/g, " ").trim();
    line.cells = textCells(line.items);
  }
  return lines;
}

function numericCellCount(cells: string[]): number {
  return cells.filter((cell) => NUMBER_PATTERN.test(cell)).length;
}

export function extractPdfTables(
  lines: PdfLine[],
  pageNumber: number
): ExtractedResearchTable[] {
  const tables: ExtractedResearchTable[] = [];
  const captionIndexes = lines.flatMap((line, index) =>
    TABLE_LABEL.test(line.text) ? [index] : []
  );

  for (let captionPosition = 0; captionPosition < captionIndexes.length; captionPosition += 1) {
    const captionIndex = captionIndexes[captionPosition];
    const sectionLimit = captionIndexes[captionPosition + 1] ?? lines.length;
    const titleLines = [lines[captionIndex]];
    for (let index = captionIndex + 1; index < sectionLimit; index += 1) {
      if (lines[index - 1].y - lines[index].y > 18 || titleLines.length >= 4) break;
      titleLines.push(lines[index]);
    }

    const titleEnd = captionIndex + titleLines.length;
    let dataStart = -1;
    for (let index = titleEnd; index < sectionLimit; index += 1) {
      if (numericCellCount(lines[index].cells) >= 2) {
        dataStart = index;
        break;
      }
    }
    if (dataStart < 0) continue;

    const headers = lines
      .slice(titleEnd, dataStart)
      .filter(
        (line) =>
          line.cells.length > 0 &&
          numericCellCount(line.cells) === 0 &&
          !TABLE_LABEL.test(line.text)
      )
      .flatMap((line) => line.cells);

    const dataRows: PdfLine[] = [];
    for (let index = dataStart; index < sectionLimit; index += 1) {
      const line = lines[index];
      const numbers = numericCellCount(line.cells);
      if (line.cells.length >= 2 && numbers > 0) {
        dataRows.push(line);
        continue;
      }

      const previous = dataRows[dataRows.length - 1];
      if (
        previous &&
        line.cells.length === 1 &&
        numbers > 0 &&
        previous.y - line.y <= 7
      ) {
        dataRows.push(line);
        continue;
      }
      if (previous && previous.y - line.y > 18) break;
    }

    if (dataRows.length < 2) continue;
    const lastDataRowIndex = lines.indexOf(dataRows[dataRows.length - 1]);
    const contextStart = Math.max(0, captionIndex - 2);
    const contextEnd = Math.min(lines.length, lastDataRowIndex + 3);
    const context = lines
      .slice(contextStart, contextEnd)
      .map((line) => line.text)
      .join(" ");

    tables.push({
      title: titleLines.map((line) => line.text).join(" "),
      headers,
      rows: dataRows.map((row) => row.cells),
      context,
      pageNumber,
    });
  }

  return tables;
}

export async function extractPdfDocument(
  data: Uint8Array
): Promise<ExtractedPdfDocument> {
  const task = getDocument({
    data: new Uint8Array(data),
    useSystemFonts: true,
    isEvalSupported: false,
  });
  const document = await task.promise;

  try {
    const pageTexts: string[] = [];
    const tables: ExtractedResearchTable[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const positionedItems = content.items.flatMap((item) => {
        if (!("str" in item) || !item.str.trim()) return [];
        return [
          {
            x: item.transform[4],
            y: item.transform[5],
            right: item.transform[4] + item.width,
            height: Math.max(1, item.height),
            text: item.str.replace(/\s+/g, " ").trim(),
          },
        ];
      });
      const lines = buildLines(positionedItems);
      pageTexts.push(
        `[PDF page ${pageNumber}]\n${lines.map((line) => line.text).join("\n")}`
      );
      tables.push(...extractPdfTables(lines, pageNumber));
      page.cleanup();
    }

    const tableText = tables.map((table) => {
      const headerLine = table.headers.length
        ? `Headers: ${table.headers.join(" | ")}`
        : "Headers: unavailable from PDF text layout";
      const rows = table.rows.map((row) => row.join(" | ")).join("\n");
      return `[TABLE: ${table.title}; PDF page ${table.pageNumber}]\n${headerLine}\n${rows}\nContext: ${table.context}`;
    });

    return {
      pageCount: document.numPages,
      text: `${pageTexts.join("\n\n")}\n\n${tableText.join("\n\n")}`.trim(),
      tables,
    };
  } finally {
    await document.destroy();
  }
}
