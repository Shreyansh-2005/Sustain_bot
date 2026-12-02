export interface WebSource {
  id: number;
  title: string;
  url: string;
  snippet: string;
  source: string;
  year: string;
  type?: "journal" | "report" | "standard" | "lca-database" | "dataset" | "epd";
  doi?: string;
  discoverySource?: string;
  accessStatus?: "full-text" | "abstract-only" | "metadata-only" | "failed" | "restricted";
  accessFormat?: "pdf" | "xml" | "html" | "text" | "abstract" | "dataset";
  accessNote?: string;
  retrievalUrl?: string;
  retrievalUrls?: string[];
  pageCount?: number;
  license?: string;
  retrievedText?: string;
  tables?: ExtractedResearchTable[];
}

export interface ExtractedResearchTable {
  title: string;
  headers: string[];
  rows: string[][];
  context: string;
  pageNumber?: number;
}

interface CrossrefWork {
  DOI?: string;
  title?: string[];
  abstract?: string;
  type?: string;
  "container-title"?: string[];
  issued?: {
    "date-parts"?: number[][];
  };
}

function cleanAbstract(abstract: string): string {
  return abstract
    .replace(/<[^>]*>/g, " ")
    .replace(/&lt;[^&]*&gt;/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Search Crossref for journal articles with abstracts, so the model receives
 * actual study text rather than generated descriptions of publication metadata.
 */
export async function searchScientificSources(
  query: string,
  limit = 4
): Promise<WebSource[]> {
  const cleanQuery = query
    .replace(/[?.,!]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);

  if (!cleanQuery) {
    throw new Error("Web research could not be verified because the search query was empty.");
  }

  let response: Response;
  try {
    const url = `https://api.crossref.org/works?query=${encodeURIComponent(cleanQuery)}&rows=12&select=DOI,title,abstract,type,container-title,issued`;
    response = await fetch(url, {
      headers: {
        "User-Agent": "SustainAI-Research-Assistant/2.0",
      },
      signal: AbortSignal.timeout(6000),
    });
  } catch (error) {
    const reason =
      error instanceof Error && error.name === "TimeoutError"
        ? "Crossref search timed out."
        : "Crossref search is unavailable.";
    throw new Error(`Web research could not be verified: ${reason}`);
  }

  if (!response.ok) {
    throw new Error(
      `Web research could not be verified: Crossref returned HTTP ${response.status}.`
    );
  }

  const data = (await response.json()) as {
    message?: { items?: CrossrefWork[] };
  };
  const works = data.message?.items || [];
  const sources: WebSource[] = [];
  const seenDois = new Set<string>();

  for (const work of works) {
    const title = work.title?.[0]?.trim();
    const doi = work.DOI?.trim();
    const abstract = work.abstract ? cleanAbstract(work.abstract) : "";

    if (
      work.type !== "journal-article" ||
      !title ||
      !doi ||
      !/^10\.\d{4,9}\/\S+$/i.test(doi) ||
      abstract.length < 100 ||
      seenDois.has(doi.toLowerCase())
    ) {
      continue;
    }

    const container = work["container-title"]?.[0]?.trim();
    const year = work.issued?.["date-parts"]?.[0]?.[0]?.toString() || "n.d.";
    seenDois.add(doi.toLowerCase());
    sources.push({
      id: sources.length + 1,
      title,
      url: `https://doi.org/${encodeURI(doi)}`,
      snippet: abstract.slice(0, 2400),
      source: container || "Journal article",
      year,
      type: "journal",
      doi,
    });

    if (sources.length >= limit) break;
  }

  if (sources.length === 0) {
    throw new Error(
      "Web research could not be verified: Crossref returned no matching journal articles with accessible abstracts."
    );
  }

  return sources;
}
