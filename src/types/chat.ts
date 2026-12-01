export interface Citation {
  id: number;
  title: string;
  source: string;
  year: string;
  url: string;
  snippet: string;
  doi?: string;
  type?: "journal" | "report" | "standard" | "lca-database";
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
}

export interface UploadedFile {
  id: string;
  name: string;
  size: string;
  type: string;
}

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  attachments?: UploadedFile[];
  research?: ResearchData;
  citations?: Citation[];
  followUps?: string[];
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
}

export interface UserSettings {
  theme: "light" | "dark" | "system";
  lcaStandard: "ISO 14040/44" | "GHG Protocol" | "EN 15804" | "IPCC AR6";
  gridCarbonIntensity: "Global (440g CO2/kWh)" | "EU Grid (230g CO2/kWh)" | "US Grid (380g CO2/kWh)" | "Clean/Renewable (25g CO2/kWh)";
  enableDeepResearch: boolean;
  citationStyle: "academic" | "compact";
  apiKey?: string;
  apiProvider?: "auto" | "openrouter" | "groq" | "openai";
  customModel?: string;
}
