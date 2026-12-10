export interface ResearchSite {
  id: string;
  name: string;
  domain: string;
}

export interface ResearchOpportunity {
  term: string;
  competitor: string;
  evidenceUrl: string;
  impressions: number | null;
  position: number | null;
}

export interface ResearchAiDay {
  date: string;
  checks: number;
  mentions: number;
  competitorMentions: Record<string, number>;
}

export interface ResearchAiModel {
  provider: string;
  model: string | null;
  checks: number;
  mentions: number;
  citedPages: string[];
  days: ResearchAiDay[];
}

export interface DomainResearchReport {
  site: ResearchSite;
  days: number;
  seo: {
    clicks: number | null;
    impressions: number | null;
    ctr: number | null;
    position: number | null;
    sessions: number | null;
    trackedKeywords: number;
    openIssues: number;
    trend: { date: string; clicks: number | null; impressions: number | null }[];
  };
  ai: ResearchAiModel[];
  aiCompetitors: ResearchSite[];
  opportunities: {
    missing: ResearchOpportunity[];
    weak: ResearchOpportunity[];
    keywordsSampled: number;
    overlap: { domain: string; name: string; pagesSampled: number; sharedKeywords: number }[];
  };
}
