export interface Citation {
  id: number;
  title: string;
  source: string;
  year: string;
  url: string;
  snippet: string;
  doi?: string;
  type?: "journal" | "report" | "standard" | "lca-database" | "dataset" | "epd";
  accessStatus?: "full-text" | "abstract-only" | "metadata-only" | "failed" | "restricted";
  accessFormat?: "pdf" | "xml" | "html" | "text" | "abstract" | "dataset";
  accessNote?: string;
  pageCount?: number;
  tableCount?: number;
}

export type ResearchStepStatus = "pending" | "active" | "completed";

export interface ResearchStep {
  id: string;
  label: string;
  detail: string;
  status: ResearchStepStatus;
  durationMs?: number;
}

export interface ResearchData {
  searchQueries: string[];
  steps: ResearchStep[];
  sourcesAnalyzedCount: number;
  totalTimeSeconds: number;
  isComplete: boolean;
  sourceAccessEvents?: ResearchSourceEvent[];
  evidenceEvents?: ResearchEvidenceEvent[];
}

export interface ResearchSourceEvent {
  title: string;
  url: string;
  discoverySource: string;
  status: "full-text" | "abstract-only" | "metadata-only" | "failed" | "restricted";
  format?: "pdf" | "xml" | "html" | "text" | "abstract" | "dataset";
  pageCount?: number;
  tableCount?: number;
  note: string;
}

export interface ResearchEvidenceEvent {
  indicator: string;
  alternative: string;
  value?: number;
  unit?: string;
  sourceTitle: string;
  sourceUrl: string;
  location: string;
  status: "accepted" | "rejected" | "conflict";
  reason: string;
  excerpt: string;
}

export interface ClarificationOption {
  label: string;
  value: string;
}

export interface ClarificationPrompt {
  question: string;
  options: ClarificationOption[];
}

export type PendingClarification =
  | {
      kind: "scope2-electricity";
      originalRequest: string;
      selectedOption?: "annual-kwh" | "monthly-kwh" | "bill" | "other";
    }
  | {
      kind: "mives-geography";
      originalRequest: string;
    }
  | {
      kind: "mives-topic";
      originalRequest: string;
      selectedOption?: "alternatives" | "single-baseline" | "other";
    };

export interface UploadedFile {
  id: string;
  name: string;
  size: string;
  type: string;
}

export interface Scope2Factor {
  id: string;
  label: string;
  region: string;
  value: number;
  displayValue?: string;
  unit: "tCO2/MWh" | "tCO2e/MWh";
  source: string;
  sourceUrl?: string;
  year: string;
  version: string;
  notes?: string;
  userProvided?: boolean;
}

export type Scope2FactorOption =
  | (Scope2Factor & { recommended?: boolean })
  | {
      id: "user-provided";
      label: "I'll provide my own value";
      userProvided: true;
    };

export interface Scope2ConversationState {
  electricity: {
    value: number;
    unit: "kWh" | "MWh" | "GWh" | "TWh" | "GJ";
  };
  region?: string;
  reportingYear?: string;
  factor?: Scope2Factor;
  gwpEdition: "AR5" | "AR6";
  framework: "GHG Protocol";
  status: "awaiting-factor" | "awaiting-user-factor" | "choosing-gwp" | "complete";
  result?: {
    value: number;
    unit: "tCO2" | "tCO2e";
  };
  warning?: string;
  pendingFactorLabel?: string;
}

export type Scope2Action =
  | { type: "change-factor" }
  | { type: "select-factor"; factorId: string }
  | { type: "provide-own-factor"; value: number; unit: string }
  | { type: "change-gwp" }
  | { type: "select-gwp"; edition: "AR5" | "AR6" };

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  attachments?: UploadedFile[];
  research?: ResearchData;
  citations?: Citation[];
  followUps?: string[];
  followUpError?: string;
  clarification?: ClarificationPrompt;
  scope2State?: Scope2ConversationState;
  scope2FactorOptions?: Scope2FactorOption[];
  isStreaming?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  preview: string;
  createdAt: string;
  updatedAt: string;
  category?: "Mobility" | "Materials" | "Energy" | "LCA" | "General";
  messages: Message[];
  scope2State?: Scope2ConversationState;
  pendingClarification?: PendingClarification;
}

export interface UserSettings {
  theme: "light" | "dark" | "system";
  enableDeepResearch: boolean;
}
