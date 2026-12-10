import { useEffect, useState } from "react";
import type { AnalyticsSnapshot } from "../../../shared/src/types";
import type { ResearchSite } from "../../../shared/src/domain-research";
import { apiJson, get } from "../lib/api";
import { Alert, Card, CardBody, CardHeader, Spinner } from "./ui";
import { AnimatedTrend } from "./AnimatedTrend";

const searchMetrics = [
  { key: "clicks", label: "Clicks" },
  { key: "impressions", label: "Impressions" },
  { key: "ctr", label: "Click-through rate" },
  { key: "position", label: "Average position" },
] as const;
const sources = {
  gsc: { label: "Google Search Console", metrics: searchMetrics },
  ga4: { label: "Google Analytics 4", metrics: [{ key: "sessions", label: "Sessions" }] },
  bing: { label: "Bing Webmaster Tools", metrics: searchMetrics },
} as const;

const ranges = [7, 28, 90];
type Source = keyof typeof sources;

export function AnalyticsTrends({ refreshKey }: { refreshKey: number }) {
  const [sites, setSites] = useState<ResearchSite[]>([]);
  const [siteId, setSiteId] = useState("");
  const [days, setDays] = useState(28);
  const [source, setSource] = useState<Source>("gsc");
  const [metricKey, setMetricKey] = useState<string>("clicks");
  const [siteError, setSiteError] = useState(false);
  const [result, setResult] = useState<{ key: string; items?: AnalyticsSnapshot[]; error?: string }>();
  const [loadingSites, setLoadingSites] = useState(true);
  const metric = sources[source].metrics.find(item => item.key === metricKey) ?? sources[source].metrics[0];
  const key = siteId + ":" + days;
  const current = result?.key === key ? result : undefined;

  useEffect(() => {
    let active = true;
    get<{ items: ResearchSite[] }>("/api/websites?pageSize=100").then(({ items }) => {
      if (!active) return;
      const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name));
      setSites(sorted);
      setSiteId(sorted[0]?.id ?? "");
    }).catch(() => { if (active) setSiteError(true); })
      .finally(() => { if (active) setLoadingSites(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!siteId) return;
    const request = new AbortController();
    const path = "/api/analytics/website/" + encodeURIComponent(siteId) + "?days=" + days;
    apiJson<{ items: AnalyticsSnapshot[] }>(path, { signal: request.signal })
      .then(({ items }) => { if (!request.signal.aborted) setResult({ key, items }); })
      .catch(() => { if (!request.signal.aborted) setResult({ key, error: "Trend data could not be loaded. Try another date range or refresh the page." }); });
    return () => request.abort();
  }, [siteId, days, key, refreshKey]);

  const points = (current?.items ?? []).filter(row => row.source === source).map(row => ({ date: row.date, value: row[metric.key] }));
  return <Card>
    <CardBody>
      <CardHeader title="Performance trends" />
      {siteError && <Alert variant="error">Could not load your websites.</Alert>}
      {loadingSites && <div role="status" className="analytics-trend-loading"><Spinner /> Loading websites…</div>}
      {!loadingSites && !siteError && !sites.length && <p className="animated-trend-empty">Add a website to see analytics trends.</p>}
      {sites.length > 0 && <>
        <div className="analytics-trend-filters">
          <label>Website<select value={siteId} onChange={event => setSiteId(event.target.value)}>
            {sites.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
          </select></label>
          <label>Data source<select value={source} onChange={event => setSource(event.target.value as Source)}>
            {Object.entries(sources).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
          </select></label>
          <label>Metric<select value={metric.key} onChange={event => setMetricKey(event.target.value)}>
            {sources[source].metrics.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
          </select></label>
          <label>Date range<select value={days} onChange={event => setDays(Number(event.target.value))}>
            {ranges.map(range => <option key={range} value={range}>Last {range} days</option>)}
          </select></label>
        </div>
        {current?.error && <Alert variant="error">{current.error}</Alert>}
        {!current && <div role="status" className="analytics-trend-loading"><Spinner /> Loading trend data…</div>}
        {current?.items && <AnimatedTrend key={key + ":" + source + ":" + metric.key} title={metric.label + " by day"}
          series={[{ label: metric.label, points }]} percent={metric.key === "ctr"} />}
      </>}
    </CardBody>
  </Card>;
}
