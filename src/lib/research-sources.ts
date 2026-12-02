import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { ExtractedResearchTable, WebSource } from "./search";
import { extractPdfDocument } from "./pdf-extraction";

const USER_AGENT = "SustainAI-Research-Assistant/3.0";
const MAX_SOURCE_BYTES = 16 * 1024 * 1024;
const MAX_RETRIEVED_TEXT = 12_000;

interface SearchOutcome {
  sources: WebSource[];
  failures: string[];
  filteredOut: number;
}

interface CatalogSearchResult {
  name: string;
  query: string;
  sources: WebSource[];
  error: string;
}

const RESEARCH_STOP_WORDS = new Set([
  "a",
  "an",
  "across",
  "and",
  "assessment",
  "assess",
  "boundaries",
  "boundary",
  "calculate",
  "calculation",
  "comparable",
  "compare",
  "compared",
  "evidence",
  "entire",
  "extract",
  "extraction",
  "find",
  "for",
  "from",
  "functional",
  "if",
  "in",
  "indicator",
  "indicators",
  "into",
  "life",
  "lca",
  "management",
  "mives",
  "numerical",
  "only",
  "of",
  "on",
  "real",
  "research",
  "score",
  "scoring",
  "source",
  "sources",
  "supports",
  "table",
  "tables",
  "system",
  "systems",
  "text",
  "the",
  "this",
  "unit",
  "units",
  "to",
  "versus",
  "footprint",
  "footprints",
  "kg",
  "kilogram",
  "kilograms",
  "producing",
  "production",
  "produce",
  "practice",
  "practices",
  "with",
]);

const PRODUCT_TOPIC_TERMS = new Set([
  "packag",
  "plastic",
  "polyethylen",
  "polypropylen",
  "polymer",
  "recycl",
  "virgin",
]);

const GEOGRAPHY_TOPIC_TERMS = new Set([
  "india",
  "singapore",
  "global",
  "europe",
  "european",
  "union",
  "us",
  "usa",
  "united",
  "states",
]);

export type ResearchIntent = "general-knowledge" | "research";

export function classifyResearchIntent(query: string): ResearchIntent {
  const text = query.trim();
  if (!text) return "general-knowledge";

  return /\b(?:compare|comparison|versus|vs\.?|rank|quantif(?:y|ication)|calculat(?:e|ion)|comput(?:e|ation)|measur(?:e|ement)|benchmark|research|evidence|citation|sources?|stud(?:y|ies)|dataset|statistics|latest|current|recent|regulation|standard|report|how much|what percentage|what proportion)\b/i.test(
    text
  )
    ? "research"
    : "general-knowledge";
}

export function isBroadTopicRequest(query: string): boolean {
  const text = query.trim();
  const words = text.match(/[a-z0-9-]+/gi) ?? [];
  return (
    words.length > 0 &&
    words.length <= 4 &&
    !/[?!.]/.test(text) &&
    !/^(?:explain|what|how|why|tell|describe|calculate|compare|find|research)\b/i.test(
      text
    ) &&
    classifyResearchIntent(text) === "general-knowledge"
  );
}

function stemTopicWord(word: string): string {
  return word
    .replace(/ies$/i, "y")
    .replace(/(?:ing|ed|es|s)$/i, "");
}

function topicWords(value: string): Set<string> {
  return new Set(
    (value.toLowerCase().match(/[a-z][a-z0-9-]*/g) ?? [])
      .filter((word) => !RESEARCH_STOP_WORDS.has(word))
      .map(stemTopicWord)
  );
}

export function researchTopicRelevanceScore(
  source: Pick<WebSource, "title" | "source" | "snippet">,
  topic: string
): number {
  const topicTerms = topicWords(topic);
  if (topicTerms.size === 0) return 1;
  const titleTerms = topicWords(`${source.title} ${source.source}`);
  const searchableTerms = topicWords(
    `${source.title} ${source.source} ${source.snippet}`
  );
  const coreTerms = Array.from(topicTerms).filter(
    (term) => !GEOGRAPHY_TOPIC_TERMS.has(term)
  );
  const matchingTerms = Array.from(topicTerms).filter((term) =>
    searchableTerms.has(term)
  );
  const titleMatchesCoreTopic = coreTerms.some((term) => titleTerms.has(term));
  const isProductComparison = Array.from(PRODUCT_TOPIC_TERMS).some((term) =>
    topicTerms.has(term)
  );
  const minimumMatchingTerms =
    isProductComparison || topicTerms.size >= 2 ? 2 : 1;
  if (
    matchingTerms.length < minimumMatchingTerms ||
    (coreTerms.length > 0 && !titleMatchesCoreTopic) ||
    (isProductComparison &&
      !matchingTerms.some((term) => PRODUCT_TOPIC_TERMS.has(term)))
  ) {
    return 0;
  }
  return matchingTerms.reduce(
    (score, term) => score + (titleTerms.has(term) ? 3 : 1),
    0
  );
}

interface CrossrefWork {
  DOI?: string;
  title?: string[];
  abstract?: string;
  type?: string;
  publisher?: string;
  "container-title"?: string[];
  issued?: { "date-parts"?: number[][] };
  link?: Array<{ URL?: string; "content-type"?: string }>;
  license?: Array<{ URL?: string }>;
}

interface EuropePmcResult {
  pmcid?: string;
  doi?: string;
  title?: string;
  journalTitle?: string;
  pubYear?: string;
  abstractText?: string;
  isOpenAccess?: string;
  license?: string;
  fullTextUrlList?: {
    fullTextUrl?: Array<{
      availability?: string;
      documentStyle?: string;
      url?: string;
    }>;
  };
}

function cleanMarkup(value: string): string {
  return decodeEntities(
    value
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) =>
      String.fromCodePoint(parseInt(code, 16))
    )
    .replace(/&#(\d+);/g, (_match, code: string) =>
      String.fromCodePoint(Number(code))
    );
}

function firstString(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value) && typeof value[0] === "string") return value[0].trim();
  return "";
}

function classifySource(
  title: string,
  publisher: string,
  resourceType: string
): WebSource["type"] {
  const text = `${title} ${publisher} ${resourceType}`.toLowerCase();
  if (/\b(epd|environmental product declaration)\b/.test(text)) return "epd";
  if (/\b(life.?cycle inventory|lca database|ecoinvent|openlca)\b/.test(text)) {
    return "lca-database";
  }
  if (/\b(dataset|data set)\b/.test(text)) return "dataset";
  if (/\b(standard|iso \d{4,5}|en 15804)\b/.test(text)) return "standard";
  if (/\b(report|technical report|government|agency|department|ministry)\b/.test(text)) {
    return "report";
  }
  return "journal";
}

function normalizedUrl(raw: string): string {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    url.hash = "";
    return url.href;
  } catch {
    return "";
  }
}

function dedupeKey(source: WebSource): string {
  return source.doi?.toLowerCase() || normalizedUrl(source.url).toLowerCase();
}

function crossrefSource(work: CrossrefWork): WebSource | undefined {
  const title = work.title?.[0]?.trim();
  const doi = work.DOI?.trim();
  if (!title || !doi) return undefined;
  const license = work.license
    ?.map((item) => item.URL || "")
    .find((url) => /creativecommons\.org\/licenses|publicdomain/i.test(url));
  const links = (work.link ?? []).filter((link) => normalizedUrl(link.URL || ""));
  const retrievalUrls = license
    ? links
        .sort((a, b) => {
          const rank = (value: string) =>
            /pdf/i.test(value) ? 0 : /xml|html|plain/i.test(value) ? 1 : 2;
          return rank(a["content-type"] || "") - rank(b["content-type"] || "");
        })
        .map((link) => normalizedUrl(link.URL || ""))
    : [];
  const year =
    work.issued?.["date-parts"]?.[0]?.find(Number.isFinite)?.toString() || "n.d.";
  const publisher = work["container-title"]?.[0] || work.publisher || "Crossref record";
  const doiUrl = normalizedUrl(`https://doi.org/${encodeURI(doi)}`);
  const abstract = work.abstract ? cleanMarkup(work.abstract).slice(0, 5000) : "";

  return {
    id: 0,
    title,
    url: doiUrl,
    snippet: abstract,
    source: publisher,
    year,
    doi,
    type: classifySource(title, publisher, work.type || ""),
    discoverySource: "Crossref",
    accessStatus: abstract ? "abstract-only" : "metadata-only",
    accessFormat: abstract ? "abstract" : undefined,
    accessNote: retrievalUrls.length
      ? "An openly licensed text-mining link is available; retrieval is pending."
      : abstract
        ? "Crossref metadata and abstract only; no open full-text license/link was identified."
        : "Metadata only; no abstract or openly licensed full text was identified.",
    retrievalUrl: retrievalUrls[0],
    retrievalUrls,
    license,
  };
}

async function searchCrossref(query: string): Promise<WebSource[]> {
  const params = new URLSearchParams({
    query,
    rows: "10",
    select: "DOI,title,abstract,type,publisher,container-title,issued,link,license",
  });
  const response = await fetch(
    `https://api.crossref.org/works?${params.toString()}`,
    { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(8000) }
  );
  if (!response.ok) throw new Error(`Crossref HTTP ${response.status}`);
  const data = (await response.json()) as {
    message?: { items?: CrossrefWork[] };
  };
  return (data.message?.items ?? [])
    .map(crossrefSource)
    .filter((source): source is WebSource => Boolean(source));
}

async function searchEuropePmc(query: string): Promise<WebSource[]> {
  const params = new URLSearchParams({
    query,
    format: "json",
    pageSize: "10",
    resultType: "core",
  });
  const response = await fetch(
    `https://www.ebi.ac.uk/europepmc/webservices/rest/search?${params.toString()}`,
    { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(8000) }
  );
  if (!response.ok) throw new Error(`Europe PMC HTTP ${response.status}`);
  const data = (await response.json()) as {
    resultList?: { result?: EuropePmcResult[] };
  };
  return (data.resultList?.result ?? []).flatMap((record) => {
    if (!record.title) return [];
    const oa = record.isOpenAccess === "Y";
    const pmcid = record.pmcid?.toUpperCase();
    const urls = record.fullTextUrlList?.fullTextUrl ?? [];
    const pdfUrl = urls.find(
      (item) => item.availability === "Open access" && item.documentStyle === "pdf"
    )?.url;
    const htmlUrl = urls.find(
      (item) => item.availability === "Open access" && item.documentStyle === "html"
    )?.url;
    const articleUrl =
      htmlUrl ||
      (pmcid ? `https://europepmc.org/articles/${pmcid}` : "") ||
      normalizedUrl(record.doi ? `https://doi.org/${record.doi}` : "");
    if (!articleUrl) return [];
    const retrievalUrls = oa
      ? [
          pdfUrl,
          pmcid
            ? `https://www.ebi.ac.uk/europepmc/webservices/rest/${pmcid}/fullTextXML`
            : undefined,
          htmlUrl,
        ].filter((url): url is string => Boolean(url))
      : [];
    return [
      {
        id: 0,
        title: record.title,
        url: normalizedUrl(articleUrl),
        snippet: cleanMarkup(record.abstractText || "").slice(0, 5000),
        source: record.journalTitle || "Europe PMC",
        year: record.pubYear || "n.d.",
        doi: record.doi,
        type: classifySource(record.title, record.journalTitle || "", "journal"),
        discoverySource: "Europe PMC",
        accessStatus: record.abstractText ? "abstract-only" : "metadata-only",
        accessFormat: record.abstractText ? "abstract" : undefined,
        accessNote: retrievalUrls.length
          ? `Europe PMC marks this article open access (${record.license || "license not stated"}); full-text retrieval is pending.`
          : "Europe PMC returned metadata/abstract only; no open full-text route was identified.",
        retrievalUrl: retrievalUrls[0],
        retrievalUrls,
        license: record.license,
      },
    ];
  });
}

interface OpenAlexLocation {
  landing_page_url?: string;
  pdf_url?: string;
  source?: { display_name?: string };
}

interface OpenAlexWork {
  doi?: string;
  title?: string;
  type?: string;
  publication_year?: number;
  open_access?: { is_oa?: boolean; oa_status?: string };
  primary_location?: OpenAlexLocation;
  best_oa_location?: OpenAlexLocation;
  locations?: OpenAlexLocation[];
}

async function searchOpenAlex(query: string): Promise<WebSource[]> {
  const params = new URLSearchParams({
    search: query,
    "per-page": "10",
    select:
      "doi,title,type,publication_year,open_access,primary_location,best_oa_location,locations",
  });
  const response = await fetch(`https://api.openalex.org/works?${params.toString()}`, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`OpenAlex HTTP ${response.status}`);
  const data = (await response.json()) as { results?: OpenAlexWork[] };
  return (data.results ?? []).flatMap((work) => {
    if (!work.title) return [];
    const locations = [
      work.best_oa_location,
      ...(work.locations ?? []),
      work.primary_location,
    ].filter((location): location is OpenAlexLocation => Boolean(location));
    const open = work.open_access?.is_oa === true;
    const pdf = open
      ? locations.find((location) => normalizedUrl(location.pdf_url || ""))?.pdf_url
      : undefined;
    const landing = locations.find((location) =>
      normalizedUrl(location.landing_page_url || "")
    )?.landing_page_url;
    const doi = work.doi?.replace(/^https?:\/\/doi\.org\//i, "");
    const sourceUrl = normalizedUrl(landing || (doi ? `https://doi.org/${doi}` : ""));
    if (!sourceUrl) return [];
    const retrievalUrls = open
      ? [pdf, landing]
          .filter((value): value is string => Boolean(value))
          .map(normalizedUrl)
          .filter(Boolean)
      : [];
    return [
      {
        id: 0,
        title: work.title,
        url: sourceUrl,
        snippet: "",
        source:
          locations.find((location) => location.source?.display_name)?.source
            ?.display_name || "OpenAlex indexed work",
        year: work.publication_year?.toString() || "n.d.",
        doi,
        type: classifySource(work.title, "", work.type || ""),
        discoverySource: "OpenAlex",
        accessStatus: "metadata-only",
        accessNote: open
          ? "OpenAlex reports open access; a full-text PDF link is available or being sought."
          : "OpenAlex metadata only; no open-access PDF was identified.",
        retrievalUrl: retrievalUrls[0],
        retrievalUrls,
      },
    ];
  });
}

interface OpenAireResult {
  metadata?: {
    "oaf:entity"?: {
      "oaf:result"?: {
        title?: Array<{ $?: string }>;
        creator?: { $?: string };
        publisher?: { $?: string };
        dateofacceptance?: { $?: string };
        pid?: { $?: string };
        fulltext?: { $?: string };
        bestaccessright?: { "@classid"?: string };
        resulttype?: { "@classid"?: string };
        instance?: Array<{
          accessright?: { "@classid"?: string };
          url?: { $?: string };
        }>;
      };
    };
  };
}

async function searchOpenAire(query: string): Promise<WebSource[]> {
  const params = new URLSearchParams({ title: query, format: "json", size: "8" });
  const response = await fetch(
    `https://api.openaire.eu/search/publications?${params.toString()}`,
    { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(8000) }
  );
  if (!response.ok) throw new Error(`OpenAIRE HTTP ${response.status}`);
  const data = (await response.json()) as {
    response?: { results?: { result?: OpenAireResult[] } };
  };
  return (data.response?.results?.result ?? []).flatMap((item) => {
    const record = item.metadata?.["oaf:entity"]?.["oaf:result"];
    const title = firstString(record?.title?.map((entry) => entry.$));
    if (!title) return [];
    const isOpen =
      record?.bestaccessright?.["@classid"] === "OPEN" ||
      record?.instance?.some((instance) => instance.accessright?.["@classid"] === "OPEN") ===
        true;
    const directUrl = firstString(record?.fulltext?.$);
    const openInstanceUrl = record?.instance
      ?.filter((instance) => instance.accessright?.["@classid"] === "OPEN")
      .map((instance) => firstString(instance.url?.$))
      .find(Boolean);
    const doi = firstString(record?.pid?.$).replace(/^doi:/i, "");
    const url = normalizedUrl(
      (isOpen && (directUrl || openInstanceUrl)) ||
        (doi ? `https://doi.org/${doi}` : directUrl || openInstanceUrl || "")
    );
    if (!url) return [];
    const retrievalUrl =
      isOpen && normalizedUrl(directUrl || openInstanceUrl || "")
        ? normalizedUrl(directUrl || openInstanceUrl || "")
        : undefined;
    const publisher = firstString(record?.publisher?.$) || "OpenAIRE indexed publication";
    return [
      {
        id: 0,
        title,
        url,
        snippet: "",
        source: publisher,
        year: firstString(record?.dateofacceptance?.$).slice(0, 4) || "n.d.",
        doi: doi || undefined,
        type: classifySource(
          title,
          publisher,
          firstString(record?.resulttype?.["@classid"])
        ),
        discoverySource: "OpenAIRE",
        accessStatus: retrievalUrl ? "abstract-only" : isOpen ? "failed" : "metadata-only",
        accessNote: retrievalUrl
          ? "OpenAIRE marks a repository copy open access; full-text retrieval is pending."
          : isOpen
            ? "OpenAIRE marks the record open access but supplied no usable full-text URL."
            : "OpenAIRE metadata only; the record was not marked open access.",
        retrievalUrl,
        retrievalUrls: retrievalUrl ? [retrievalUrl] : [],
      },
    ];
  });
}

interface DataCiteRecord {
  id?: string;
  attributes?: {
    doi?: string;
    titles?: Array<{ title?: string }>;
    publisher?: string;
    publicationYear?: number;
    url?: string;
    contentUrl?: string;
    types?: { resourceTypeGeneral?: string; resourceType?: string };
    descriptions?: Array<{ description?: string }>;
    rightsList?: Array<{ rights?: string; rightsUri?: string }>;
  };
}

async function searchDataCite(query: string): Promise<WebSource[]> {
  const params = new URLSearchParams({
    query,
    "page[size]": "8",
  });
  const response = await fetch(`https://api.datacite.org/dois?${params.toString()}`, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`DataCite HTTP ${response.status}`);
  const data = (await response.json()) as { data?: DataCiteRecord[] };
  return (data.data ?? []).flatMap((record) => {
    const attributes = record.attributes;
    const title = firstString(attributes?.titles?.map((item) => item.title));
    const doi = attributes?.doi || record.id;
    if (!title || !doi) return [];
    const license = attributes?.rightsList
      ?.map((right) => right.rightsUri || right.rights || "")
      .find((right) => /creativecommons\.org\/licenses|public.?domain/i.test(right));
    const retrievalUrl =
      license && normalizedUrl(attributes?.contentUrl || "")
        ? normalizedUrl(attributes?.contentUrl || "")
        : undefined;
    const url = normalizedUrl(
      attributes?.url || `https://doi.org/${encodeURI(doi)}`
    );
    if (!url) return [];
    return [
      {
        id: 0,
        title,
        url,
        snippet: cleanMarkup(
          firstString(attributes?.descriptions?.map((item) => item.description))
        ).slice(0, 5000),
        source: attributes?.publisher || "DataCite",
        year: attributes?.publicationYear?.toString() || "n.d.",
        doi,
        type: classifySource(
          title,
          attributes?.publisher || "",
          attributes?.types?.resourceTypeGeneral || ""
        ),
        discoverySource: "DataCite",
        accessStatus: retrievalUrl ? "abstract-only" : "metadata-only",
        accessFormat: retrievalUrl ? undefined : "dataset",
        accessNote: retrievalUrl
          ? `DataCite record has an open license and content URL (${license}).`
          : "DataCite metadata/description only; no licensed direct dataset content URL was identified.",
        retrievalUrl,
        retrievalUrls: retrievalUrl ? [retrievalUrl] : [],
        license,
      },
    ];
  });
}

function queryVariants(queries: string[]): string[] {
  return Array.from(
    new Set(
      queries
        .map((query) => query.replace(/\s+/g, " ").trim().slice(0, 180))
        .filter(Boolean)
    )
  ).slice(0, 3);
}

export async function searchResearchSources(
  queries: string[],
  maxSources = 12,
  relevanceTopic?: string
): Promise<SearchOutcome> {
  const selectedQueries = queryVariants(queries);
  if (selectedQueries.length === 0) {
    throw new Error("Research search needs at least one non-empty query.");
  }
  const adapters = [
    ["Crossref", searchCrossref],
    ["Europe PMC", searchEuropePmc],
    ["OpenAlex", searchOpenAlex],
    ["OpenAIRE", searchOpenAire],
    ["DataCite", searchDataCite],
  ] as const;
  const settled: CatalogSearchResult[] = [];
  for (const query of selectedQueries) {
    const queryResults = await Promise.all(
      adapters.map(async ([name, search]): Promise<CatalogSearchResult> => {
        try {
          return { name, query, sources: await search(query), error: "" };
        } catch (error) {
          return {
            name,
            query,
            sources: [] as WebSource[],
            error: error instanceof Error ? error.message : "Unknown search error",
          };
        }
      })
    );
    settled.push(...queryResults);
  }
  const failures = settled
    .filter((result) => result.error)
    .map((result) => `${result.name}: ${result.error}`);
  const deduplicated = new Map<string, WebSource>();
  const topic = relevanceTopic?.trim() || selectedQueries[0];
  let filteredOut = 0;
  for (const result of settled) {
    for (const source of result.sources) {
      if (researchTopicRelevanceScore(source, topic) === 0) {
        filteredOut += 1;
        continue;
      }
      const key = dedupeKey(source);
      if (!key) continue;
      const existing = deduplicated.get(key);
      if (!existing || (source.retrievalUrls?.length ?? 0) > (existing.retrievalUrls?.length ?? 0)) {
        deduplicated.set(key, source);
      }
    }
  }
  const sources = Array.from(deduplicated.values())
    .sort(
      (a, b) =>
        researchTopicRelevanceScore(b, topic) -
          researchTopicRelevanceScore(a, topic) ||
        Number(Boolean(b.retrievalUrl)) - Number(Boolean(a.retrievalUrl))
    )
    .slice(0, maxSources)
    .map((source, index) => ({ ...source, id: index + 1 }));

  if (sources.length === 0 && failures.length === settled.length) {
    throw new Error(
      `All research catalogs failed: ${failures.slice(0, 3).join("; ")}`
    );
  }
  return { sources, failures, filteredOut };
}

function isPublicIpv4(address: string): boolean {
  const octets = address.split(".").map(Number);
  if (octets.length !== 4 || octets.some((value) => value < 0 || value > 255)) {
    return false;
  }
  const [a, b] = octets;
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0 || b === 2)) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19 || b === 51)) ||
    (a === 203 && b === 0) ||
    a >= 224
  );
}

function isPublicIp(address: string): boolean {
  if (isIP(address) === 4) return isPublicIpv4(address);
  if (isIP(address) !== 6) return false;
  const value = address.toLowerCase();
  if (value.startsWith("::ffff:")) {
    const mapped = value.slice(7);
    return isIP(mapped) === 4 && isPublicIpv4(mapped);
  }
  if (value === "::" || value === "::1" || value.startsWith("fc") || value.startsWith("fd")) {
    return false;
  }
  if (/^fe[89ab]/.test(value) || value.startsWith("ff") || value.startsWith("2001:db8:")) {
    return false;
  }
  return /^2[0-9a-f]{3}:/.test(value);
}

function isAllowedResearchHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  const trustedDomains = [
    "europepmc.org",
    "ebi.ac.uk",
    "ncbi.nlm.nih.gov",
    "doi.org",
    "mdpi.com",
    "sciencedirect.com",
    "elsevier.com",
    "springer.com",
    "springernature.com",
    "nature.com",
    "frontiersin.org",
    "wiley.com",
    "acs.org",
    "tandfonline.com",
    "sagepub.com",
    "jstage.jst.go.jp",
    "zenodo.org",
    "figshare.com",
    "dryad.org",
    "osf.io",
    "datacite.org",
    "worldbank.org",
    "unep.org",
    "oecd.org",
    "iea.org",
    "europa.eu",
  ];
  return (
    trustedDomains.some((domain) => host === domain || host.endsWith(`.${domain}`)) ||
    /\.(?:gov|gov\.[a-z]{2,3}|nic\.in|edu|edu\.[a-z]{2,3}|ac\.[a-z]{2,3})$/.test(
      host
    )
  );
}

async function assertPublicHttpUrl(rawUrl: string): Promise<URL> {
  const url = new URL(rawUrl);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443") ||
    !isAllowedResearchHost(url.hostname) ||
    url.hostname === "localhost" ||
    url.hostname.endsWith(".localhost") ||
    url.hostname.endsWith(".local") ||
    url.hostname.endsWith(".internal")
  ) {
    throw new Error("Source URL is not an allowed public HTTPS address.");
  }
  const literalIp = isIP(url.hostname);
  const addresses = literalIp
    ? [{ address: url.hostname }]
    : await lookup(url.hostname, { all: true, verbatim: true });
  if (addresses.length === 0 || addresses.some(({ address }) => !isPublicIp(address))) {
    throw new Error("Source URL resolved to a non-public network address.");
  }
  return url;
}

async function fetchBounded(rawUrl: string): Promise<{
  url: string;
  contentType: string;
  data: Uint8Array;
}> {
  let current = rawUrl;
  for (let redirectCount = 0; redirectCount <= 3; redirectCount += 1) {
    await assertPublicHttpUrl(current);
    const response = await fetch(current, {
      redirect: "manual",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/pdf, application/xml, text/xml, text/html, text/plain;q=0.9",
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || redirectCount === 3) {
        throw new Error("Source redirected too many times or omitted its redirect target.");
      }
      current = new URL(location, current).href;
      continue;
    }
    if (!response.ok) throw new Error(`Source returned HTTP ${response.status}.`);
    const length = Number(response.headers.get("content-length") || "0");
    if (length > MAX_SOURCE_BYTES) {
      throw new Error("Source exceeds the 16 MB retrieval limit.");
    }
    if (!response.body) throw new Error("Source returned an empty response body.");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_SOURCE_BYTES) {
        await reader.cancel();
        throw new Error("Source exceeds the 16 MB retrieval limit.");
      }
      chunks.push(value);
    }
    const data = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      data.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return {
      url: current,
      contentType: response.headers.get("content-type")?.toLowerCase() || "",
      data,
    };
  }
  throw new Error("Source redirects could not be followed.");
}

function extractXmlTables(xml: string): ExtractedResearchTable[] {
  const matches = xml.match(/<table-wrap\b[\s\S]*?<\/table-wrap>/gi) ?? [];
  return matches.map((block, index) => {
    const label = cleanMarkup(block.match(/<label\b[^>]*>([\s\S]*?)<\/label>/i)?.[1] || "");
    const caption = cleanMarkup(block.match(/<caption\b[^>]*>([\s\S]*?)<\/caption>/i)?.[1] || "");
    const title = [label, caption].filter(Boolean).join(" ").trim() || `Uncaptioned table ${index + 1}`;
    const rows = (block.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) ?? []).map((row) => ({
      isHeader: /<th\b/i.test(row),
      cells: (row.match(/<(?:th|td)\b[^>]*>[\s\S]*?<\/(?:th|td)>/gi) ?? [])
        .map((cell) => cleanMarkup(cell))
        .filter(Boolean),
    }));
    const headerIndex = rows.findIndex((row) => row.isHeader);
    const headers = headerIndex >= 0 ? rows[headerIndex].cells : [];
    const dataRows = rows
      .filter((_row, rowIndex) => rowIndex !== headerIndex)
      .map((row) => row.cells);
    return {
      title,
      headers,
      rows: dataRows,
      context: cleanMarkup(block).slice(0, 1800),
    };
  });
}

function xmlDocumentText(xml: string): { text: string; tables: ExtractedResearchTable[] } {
  const tables = extractXmlTables(xml);
  const body = xml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] || xml;
  const paragraphs = (body.match(/<(?:p|title|sec)\b[^>]*>[\s\S]*?<\/(?:p|title|sec)>/gi) ?? [])
    .map((part) => cleanMarkup(part))
    .filter(Boolean);
  const tableText = tables.map((table) =>
    `[TABLE: ${table.title}; page unavailable in XML]\nHeaders: ${table.headers.join(" | ") || "unavailable"}\n${table.rows.map((row) => row.join(" | ")).join("\n")}\nContext: ${table.context}`
  );
  return {
    text: `${paragraphs.join("\n")}\n\n${tableText.join("\n\n")}`.trim(),
    tables,
  };
}

function htmlDocumentText(html: string): { text: string; tables: ExtractedResearchTable[] } {
  const tables = (html.match(/<table\b[^>]*>[\s\S]*?<\/table>/gi) ?? []).map(
    (block, index) => {
      const caption = cleanMarkup(block.match(/<caption\b[^>]*>([\s\S]*?)<\/caption>/i)?.[1] || "");
      const rows = (block.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) ?? []).map((row) => ({
        isHeader: /<th\b/i.test(row),
        cells: (row.match(/<(?:th|td)\b[^>]*>[\s\S]*?<\/(?:th|td)>/gi) ?? [])
          .map(cleanMarkup)
          .filter(Boolean),
      }));
      const headerIndex = rows.findIndex((row) => row.isHeader);
      return {
        title: caption || `Uncaptioned HTML table ${index + 1}`,
        headers: headerIndex >= 0 ? rows[headerIndex].cells : [],
        rows: rows
          .filter((_row, rowIndex) => rowIndex !== headerIndex)
          .map((row) => row.cells),
        context: cleanMarkup(block).slice(0, 1800),
      };
    }
  );
  const tableText = tables.map((table) =>
    `[TABLE: ${table.title}; page unavailable in HTML]\nHeaders: ${table.headers.join(" | ") || "unavailable"}\n${table.rows.map((row) => row.join(" | ")).join("\n")}\nContext: ${table.context}`
  );
  const body = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, " ")
    .replace(/<\/?(?:p|div|h[1-6]|li|section|article|br)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return { text: `${cleanMarkup(body)}\n\n${tableText.join("\n\n")}`.trim(), tables };
}

function selectResearchText(
  title: string,
  abstract: string,
  fullText: string,
  tables: ExtractedResearchTable[]
): string {
  const tableText = tables
    .map((table) => {
      const page = table.pageNumber ? `; PDF page ${table.pageNumber}` : "";
      return `[TABLE: ${table.title}${page}]\nHeaders: ${table.headers.join(" | ") || "unavailable"}\n${table.rows.map((row) => row.join(" | ")).join("\n")}\nContext: ${table.context}`;
    })
    .join("\n\n");
  const bodyLines = fullText
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const importantLines = bodyLines.filter((line) =>
    /\b(co2|co₂|ghg|emission|impact|energy|water|kg|tonne|functional unit|boundary|india|recycl|virgin|packaging|table)\b/i.test(
      line
    )
  );
  const bodySelection = (importantLines.length ? importantLines : bodyLines)
    .slice(0, 70)
    .join("\n")
    .slice(0, 6000);
  return [
    `Title: ${title}`,
    abstract ? `Abstract: ${abstract.slice(0, 1800)}` : "",
    bodySelection ? `Retrieved body text:\n${bodySelection}` : "",
    tableText ? `Extracted tables:\n${tableText}` : "",
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, MAX_RETRIEVED_TEXT);
}

async function retrieveOne(source: WebSource): Promise<WebSource> {
  const urls = source.retrievalUrls ?? (source.retrievalUrl ? [source.retrievalUrl] : []);
  if (urls.length === 0) {
    return {
      ...source,
      accessStatus: source.accessStatus || (source.snippet ? "abstract-only" : "metadata-only"),
      accessFormat: source.accessFormat || (source.snippet ? "abstract" : undefined),
      accessNote:
        source.accessNote || "No legally identified full-text URL was available.",
      retrievedText: source.snippet,
    };
  }

  const errors: string[] = [];
  for (const retrievalUrl of urls) {
    try {
      const fetched = await fetchBounded(retrievalUrl);
      const isPdf =
        fetched.contentType.includes("application/pdf") ||
        fetched.url.toLowerCase().split("?")[0].endsWith(".pdf") ||
        new TextDecoder().decode(fetched.data.slice(0, 5)) === "%PDF-";
      if (isPdf) {
        const document = await extractPdfDocument(fetched.data);
        if (!document.text.trim()) throw new Error("The PDF contained no extractable text.");
        const text = selectResearchText(
          source.title,
          source.snippet,
          document.text,
          document.tables
        );
        return {
          ...source,
          accessStatus: "full-text",
          accessFormat: "pdf",
          accessNote: `Retrieved open-access PDF; extracted ${document.pageCount} pages and ${document.tables.length} table-like regions.`,
          pageCount: document.pageCount,
          retrievedText: text,
          snippet: text,
          tables: document.tables,
          retrievalUrl: fetched.url,
        };
      }

      const content = new TextDecoder().decode(fetched.data);
      const isXml =
        fetched.contentType.includes("xml") ||
        /^\s*<\?xml|^\s*<article\b/i.test(content);
      const isHtml =
        fetched.contentType.includes("html") || /<html\b|<!doctype html/i.test(content);
      const extracted = isXml
        ? xmlDocumentText(content)
        : isHtml
          ? htmlDocumentText(content)
          : { text: cleanMarkup(content), tables: [] as ExtractedResearchTable[] };
      if (!extracted.text) throw new Error("The source contained no extractable text.");
      const text = selectResearchText(
        source.title,
        source.snippet,
        extracted.text,
        extracted.tables
      );
      return {
        ...source,
        accessStatus: "full-text",
        accessFormat: isXml ? "xml" : isHtml ? "html" : "text",
        accessNote: `Retrieved open-access ${isXml ? "XML" : isHtml ? "HTML" : "text"}; extracted ${extracted.tables.length} tables. Page numbers are unavailable in this source format.`,
        retrievedText: text,
        snippet: text,
        tables: extracted.tables,
        retrievalUrl: fetched.url,
      };
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Unknown retrieval error");
    }
  }

  return {
    ...source,
    accessStatus: "failed",
    accessFormat: source.snippet ? "abstract" : undefined,
    accessNote: `Full-text retrieval failed (${errors.join("; ")}). ${
      source.snippet ? "Only the indexed abstract is retained." : "No source text was retrieved."
    }`,
    retrievedText: source.snippet,
  };
}

export async function retrieveResearchSources(
  sources: WebSource[],
  maxConcurrent = 4
): Promise<WebSource[]> {
  const output = new Array<WebSource>(sources.length);
  let nextIndex = 0;
  const workers = Array.from(
    { length: Math.min(maxConcurrent, sources.length) },
    async () => {
      while (true) {
        const index = nextIndex++;
        if (index >= sources.length) return;
        output[index] = await retrieveOne(sources[index]);
      }
    }
  );
  await Promise.all(workers);
  return output;
}

export function getSourceAccessSummary(source: WebSource): string {
  const format = source.accessFormat ? ` (${source.accessFormat})` : "";
  const pages = source.pageCount ? `, ${source.pageCount} pages` : "";
  const tables = source.tables?.length ? `, ${source.tables.length} tables` : "";
  return `${source.accessNote || "Access status not recorded"}${format}${pages}${tables}`;
}

export function tableLocation(table: ExtractedResearchTable): string {
  return table.pageNumber ? `PDF page ${table.pageNumber}` : "page unavailable in HTML/XML";
}
