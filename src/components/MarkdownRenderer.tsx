"use client";

import React, { useMemo } from "react";
import { Copy, Check } from "lucide-react";
import { parseNumberedListBlock } from "@/lib/markdown-lists";

interface MarkdownRendererProps {
  content: string;
  onCitationClick?: (citationId: number) => void;
  activeCitationId?: number | null;
}

export function MarkdownRenderer({
  content,
  onCitationClick,
  activeCitationId,
}: MarkdownRendererProps) {
  const [copiedCodeIndex, setCopiedCodeIndex] = React.useState<number | null>(null);

  const handleCopyCode = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedCodeIndex(index);
    setTimeout(() => setCopiedCodeIndex(null), 2000);
  };

  // Parse custom elements: headers, bold, math, tables, citations [1], [2], bullet points
  const renderedElements = useMemo(() => {
    if (!content) return null;

    // Split content into blocks by double newlines or table boundaries
    const rawBlocks = content.split(/\n\n+/);

    return rawBlocks.map((block, blockIdx) => {
      const trimmed = block.trim();

      // Horizontal Rule
      if (trimmed === "---") {
        return (
          <hr
            key={`hr-${blockIdx}`}
            className="my-5 border-t border-zinc-200 dark:border-zinc-800"
          />
        );
      }

      // Headers
      if (trimmed.startsWith("### ")) {
        return (
          <h3
            key={`h3-${blockIdx}`}
            className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 mt-5 mb-2.5 flex items-center gap-2"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
            {renderInline(trimmed.replace(/^### /, ""), onCitationClick, activeCitationId)}
          </h3>
        );
      }
      if (trimmed.startsWith("#### ")) {
        return (
          <h4
            key={`h4-${blockIdx}`}
            className="text-sm font-semibold text-zinc-800 dark:text-zinc-200 mt-4 mb-2"
          >
            {renderInline(trimmed.replace(/^#### /, ""), onCitationClick, activeCitationId)}
          </h4>
        );
      }
      if (trimmed.startsWith("## ")) {
        return (
          <h2
            key={`h2-${blockIdx}`}
            className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 mt-6 mb-3"
          >
            {renderInline(trimmed.replace(/^## /, ""), onCitationClick, activeCitationId)}
          </h2>
        );
      }

      // Code blocks (e.g. ``` ... ```)
      if (trimmed.startsWith("```") && trimmed.endsWith("```")) {
        const lines = trimmed.split("\n");
        const lang = lines[0].replace("```", "").trim();
        const codeText = lines.slice(1, -1).join("\n");
        return (
          <div
            key={`code-${blockIdx}`}
            className="my-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-900 text-zinc-100 font-mono text-xs overflow-hidden shadow-sm"
          >
            <div className="flex items-center justify-between px-3.5 py-1.5 bg-zinc-950/70 border-b border-zinc-800 text-zinc-400">
              <span className="text-[11px] font-medium uppercase tracking-wider">{lang || "DIAGRAM / SPEC"}</span>
              <button
                type="button"
                onClick={() => handleCopyCode(codeText, blockIdx)}
                className="flex items-center gap-1 text-[11px] hover:text-zinc-200 transition-colors"
                title="Copy code"
              >
                {copiedCodeIndex === blockIdx ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-3.5 overflow-x-auto leading-relaxed text-zinc-200">
              <code>{codeText}</code>
            </pre>
          </div>
        );
      }

      // Markdown Tables (| Header | Header | ...)
      if (trimmed.startsWith("|") && trimmed.includes("\n|")) {
        return (
          <div
            key={`table-${blockIdx}`}
            className="my-4 overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800 shadow-sm"
          >
            <table className="w-full text-left text-xs border-collapse">
              {renderTable(trimmed, onCitationClick, activeCitationId)}
            </table>
          </div>
        );
      }

      // Bullet lists
      if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
        const items = trimmed.split("\n");
        return (
          <ul key={`ul-${blockIdx}`} className="my-2.5 space-y-2 text-zinc-700 dark:text-zinc-300 text-sm leading-relaxed">
            {items.map((item, itemIdx) => {
              const cleaned = item.replace(/^[-*]\s+/, "");
              return (
                <li key={`li-${itemIdx}`} className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-500 mt-2 flex-shrink-0" />
                  <span className="flex-1">
                    {renderInline(cleaned, onCitationClick, activeCitationId)}
                  </span>
                </li>
              );
            })}
          </ul>
        );
      }

      // Numbered lists (1. 2. 3.)
      if (/^\d+\.\s/.test(trimmed)) {
        const items = parseNumberedListBlock(trimmed);
        return (
          <ol key={`ol-${blockIdx}`} className="my-2.5 space-y-2 text-zinc-700 dark:text-zinc-300 text-sm leading-relaxed">
            {items.map((item, itemIdx) => {
              return (
                <li key={`oli-${itemIdx}`} className="flex items-start gap-2.5">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 flex-shrink-0 mt-0.5">
                    {item.number}
                  </span>
                  <div className="flex-1 pt-0.5">
                    <span>{renderInline(item.text, onCitationClick, activeCitationId)}</span>
                    {item.details.length > 0 && (
                      <ul className="mt-1 ml-4 list-disc space-y-1">
                        {item.details.map((detail, detailIdx) => (
                          <li key={`detail-${detailIdx}`}>
                            {renderInline(detail, onCitationClick, activeCitationId)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        );
      }

      // Standard Paragraph
      return (
        <p
          key={`p-${blockIdx}`}
          className="my-2.5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300"
        >
          {renderInline(trimmed, onCitationClick, activeCitationId)}
        </p>
      );
    });
  }, [content, onCitationClick, activeCitationId, copiedCodeIndex]);

  return <div className="space-y-1">{renderedElements}</div>;
}

// Helper to render markdown tables
function renderTable(
  tableText: string,
  onCitationClick?: (citationId: number) => void,
  activeCitationId?: number | null
) {
  const lines = tableText.split("\n").filter((l) => l.trim().length > 0);
  if (lines.length < 2) return null;

  const headerCells = lines[0]
    .split("|")
    .map((c) => c.trim())
    .filter((c, i, arr) => i > 0 && i < arr.length - 1);

  // Skip delimiter row (line 1)
  const bodyRows = lines.slice(2).map((rowLine) => {
    return rowLine
      .split("|")
      .map((c) => c.trim())
      .filter((c, i, arr) => i > 0 && i < arr.length - 1);
  });

  return (
    <>
      <thead className="bg-zinc-100/80 dark:bg-zinc-900/80 border-b border-zinc-200 dark:border-zinc-800">
        <tr>
          {headerCells.map((header, idx) => (
            <th
              key={`th-${idx}`}
              className="py-2.5 px-3.5 font-semibold text-zinc-900 dark:text-zinc-100 text-xs tracking-tight"
            >
              {renderInline(header, onCitationClick, activeCitationId)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70 bg-white dark:bg-zinc-950">
        {bodyRows.map((row, rIdx) => (
          <tr
            key={`tr-${rIdx}`}
            className="hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-colors"
          >
            {row.map((cell, cIdx) => (
              <td
                key={`td-${rIdx}-${cIdx}`}
                className="py-2.5 px-3.5 text-zinc-700 dark:text-zinc-300 text-xs leading-relaxed"
              >
                {renderInline(cell, onCitationClick, activeCitationId)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </>
  );
}

// Inline renderer: supports **bold**, *italic*, math expressions $\text{...}$, and citation badges [1], [2]
function renderInline(
  text: string,
  onCitationClick?: (citationId: number) => void,
  activeCitationId?: number | null
): React.ReactNode[] {
  // Regex pattern matching:
  // 1. In-text citation badges: [1], [2], [3]
  // 2. Bold text: **text**
  // 3. Inline math/formula: $\text{...}$ or $\dots$
  // 4. Code snippets: `code`
  const pattern = /(\[\d+\]|\*\*[^*]+\*\*|\$[^$]+\$|`[^`]+`|\*[^*]+\*)/g;

  const parts = text.split(pattern);

  return parts.map((part, index) => {
    if (!part) return null;

    // Citation badge [1], [2], etc.
    const citationMatch = part.match(/^\[(\d+)\]$/);
    if (citationMatch) {
      const citationId = parseInt(citationMatch[1], 10);
      const isActive = activeCitationId === citationId;
      return (
        <button
          key={`cite-${index}`}
          type="button"
          onClick={() => onCitationClick?.(citationId)}
          title={`View Source [${citationId}]`}
          className={`inline-flex items-center justify-center font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded-md mx-0.5 transition-all transform active:scale-95 cursor-pointer ${
            isActive
              ? "bg-emerald-600 text-white ring-2 ring-emerald-500 ring-offset-1"
              : "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/80 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
          }`}
        >
          {citationId}
        </button>
      );
    }

    // Bold text **...**
    if (part.startsWith("**") && part.endsWith("**")) {
      const inner = part.slice(2, -2);
      return (
        <strong key={`b-${index}`} className="font-semibold text-zinc-900 dark:text-zinc-100">
          {renderInline(inner, onCitationClick, activeCitationId)}
        </strong>
      );
    }

    // Italic text *...*
    if (part.startsWith("*") && part.endsWith("*")) {
      const inner = part.slice(1, -1);
      return (
        <em key={`em-${index}`} className="italic text-zinc-600 dark:text-zinc-400">
          {renderInline(inner, onCitationClick, activeCitationId)}
        </em>
      );
    }

    // Inline math $...$
    if (part.startsWith("$") && part.endsWith("$")) {
      const innerMath = part.slice(1, -1);
      // Clean display of LaTeX like \text{CO}_2\text{e}
      const humanReadable = innerMath
        .replace(/\\text\{([^}]+)\}/g, "$1")
        .replace(/_2/g, "₂")
        .replace(/_3/g, "₃")
        .replace(/_x/g, "ₓ")
        .replace(/\\xrightarrow\{([^}]+)\}/g, " ──($1)──> ")
        .replace(/\\Delta/g, "Δ")
        .replace(/\\uparrow/g, "↑")
        .replace(/\\circ/g, "°");

      return (
        <span
          key={`math-${index}`}
          className="font-mono text-[12px] bg-zinc-100 dark:bg-zinc-800/80 text-emerald-800 dark:text-emerald-300 px-1 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 mx-0.5"
        >
          {humanReadable}
        </span>
      );
    }

    // Inline code `...`
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={`c-${index}`}
          className="font-mono text-[12px] bg-zinc-100 dark:bg-zinc-800/80 text-zinc-800 dark:text-zinc-200 px-1 py-0.5 rounded border border-zinc-200 dark:border-zinc-700"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    return <React.Fragment key={`txt-${index}`}>{part}</React.Fragment>;
  });
}
