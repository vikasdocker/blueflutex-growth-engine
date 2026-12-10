import { type FormEvent, useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, ChartNoAxesCombined, Globe2, Search, Sparkles, TriangleAlert } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import type { DomainResearchReport, ResearchAiModel, ResearchSite } from "../../../shared/src/domain-research";
import { useAuth } from "../components/Layout";
import { Alert, Button, Spinner } from "../components/ui";
import { apiJson, get, post } from "../lib/api";
import "./DomainResearch.css";

const ranges = [7, 28, 90];
const number = new Intl.NumberFormat();
const decimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const count = (value: number | null) => value === null ? "—" : number.format(value);
const percent = (value: number | null) => value === null ? "—" : decimal.format(value * 100) + "%";
const dateLabel = (value: string) => date.format(new Date(value + "T00:00:00Z"));
const errorMessage = (error: unknown) => error instanceof Error ? error.message.replace(/^API \d+: /, "") : "Please try again.";

function hostname(domain: string) {
  return domain.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

function Metrics({ items }: { items: { label: string; value: string }[] }) {
  return <dl className="research-metrics">{items.map(({ label, value }) => (
    <div className="research-metric" key={label}>
      <dt>{label}</dt><dd>{value}</dd>
    </div>
  ))}</dl>;
}

function Trend({ title, points, percentage = false }: {
  title: string; points: { date: string; value: number | null }[]; percentage?: boolean;
}) {
  const observed = points.filter(point => point.value !== null);
  if (observed.length === 0) return <p className="research-empty">No observations in this date range.</p>;
  const limit = percentage ? 1 : Math.max(1, ...observed.map(point => point.value ?? 0));
  const format = percentage ? percent : count;
  const first = points[0].date;
  const last = points[points.length - 1].date;
  const observedByDate = new Map(points.map(point => [point.date, point.value]));
  const dailyPoints = [];
  for (let time = Date.parse(first); time <= Date.parse(last); time += 86_400_000) {
    const day = new Date(time).toISOString().slice(0, 10);
    dailyPoints.push({ date: day, value: observedByDate.get(day) ?? null });
  }
  return (
    <figure className="research-trend" aria-label={title}>
      <div className="research-trend-body">
        <div className="research-axis" aria-hidden="true"><span>{format(limit)}</span><span>0</span></div>
        <div className="research-bars" role="list" aria-label={title}>
          {dailyPoints.map(point => {
            const label = dateLabel(point.date) + " · " + (point.value === null ? "No data" : format(point.value));
            return <div className="research-column" key={point.date} role="listitem" aria-label={label}>
              <span className="research-bar" title={label} style={{ height: ((point.value ?? 0) / limit) * 100 + "%" }} />
            </div>;
          })}
        </div>
      </div>
      <figcaption><time dateTime={first}>{dateLabel(first)}</time>{last !== first && <time dateTime={last}>{dateLabel(last)}</time>}</figcaption>
      <details className="research-chart-data">
        <summary>View chart data</summary>
        <table><caption className="research-visually-hidden">{title}</caption><thead><tr><th scope="col">Date</th><th scope="col">Value</th></tr></thead>
          <tbody>{dailyPoints.map(point => <tr key={point.date}><td>{dateLabel(point.date)}</td><td>{format(point.value)}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}

function Opportunities({ data }: { data: DomainResearchReport["opportunities"] }) {
  const [filter, setFilter] = useState<"missing" | "weak">("missing");
  const rows = data[filter];
  return <div className="research-grid">
    <section className="research-card">
      <div className="research-card-head">
        <h3>Top opportunities</h3>
        <div className="research-switch" role="group" aria-label="Opportunity type">
          <button type="button" aria-pressed={filter === "missing"} onClick={() => setFilter("missing")}>Missing topics</button>
          <button type="button" aria-pressed={filter === "weak"} onClick={() => setFilter("weak")}>Weak positions</button>
        </div>
      </div>
      <p className="research-note">{filter === "missing"
        ? "Competitor page topics absent from the sampled Search Console keyword list."
        : "Tracked queries averaging below position 10 that also appear on a competitor page."}</p>
      {rows.length === 0 ? <p className="research-empty">No matching opportunities in the current sample.</p> :
        <ul className="research-opportunities">{rows.map(item => (
          <li key={item.term}>
            <div><strong>{item.term}</strong><span>{item.competitor}</span></div>
            <div className="research-opportunity-evidence">
              {item.position !== null && <span>Pos. {decimal.format(item.position)} · {count(item.impressions)} impressions</span>}
              <a href={item.evidenceUrl} target="_blank" rel="noreferrer">Evidence <ArrowUpRight size={13} aria-hidden="true" /></a>
            </div>
          </li>
        ))}</ul>}
    </section>
    <section className="research-card">
      <div className="research-card-head"><h3>Keyword overlap</h3><span className="research-source">Crawl sample</span></div>
      <p className="research-note">How many of {number.format(data.keywordsSampled)} sampled Search Console terms also appear on each competitor’s pages.</p>
      {data.overlap.length === 0 ? <div className="research-empty">
        <p>Competitor comparisons appear here after a crawl.</p><Link to="/competitors">Manage competitors <ArrowRight size={15} aria-hidden="true" /></Link>
      </div> : <ul className="research-overlap">{data.overlap.map(item => (
        <li key={item.domain + item.name}>
          <div><strong>{item.name}</strong><span>{item.pagesSampled} {item.pagesSampled === 1 ? "page" : "pages"} sampled</span></div>
          {item.pagesSampled > 0 && data.keywordsSampled > 0
            ? <div className="research-overlap-measure"><progress value={item.sharedKeywords} max={data.keywordsSampled} aria-label={"Shared keywords with " + item.name} /><strong>{item.sharedKeywords}</strong></div>
            : <span className="research-note">Awaiting data</span>}
        </li>
      ))}</ul>}
    </section>
  </div>;
}

function SeoReport({ report }: { report: DomainResearchReport }) {
  const { seo } = report;
  const [metric, setMetric] = useState<"impressions" | "clicks">("impressions");
  return <>
    <Metrics items={[
      { label: "Search impressions", value: count(seo.impressions) },
      { label: "Search clicks", value: count(seo.clicks) },
      { label: "Click-through rate", value: percent(seo.ctr) },
      { label: "Avg. search position", value: seo.position === null ? "—" : decimal.format(seo.position) },
    ]} />
    <div className="research-grid research-grid-wide">
      <section className="research-card">
        <div className="research-card-head"><h3>Search performance</h3>
          <div className="research-switch" role="group" aria-label="Search performance metric">
            <button type="button" aria-pressed={metric === "impressions"} onClick={() => setMetric("impressions")}>Impressions</button>
            <button type="button" aria-pressed={metric === "clicks"} onClick={() => setMetric("clicks")}>Clicks</button>
          </div>
        </div>
        <p className="research-note">Daily observations from Google Search Console.</p>
        <Trend title={metric === "impressions" ? "Search impressions by day" : "Search clicks by day"} points={seo.trend.map(row => ({ date: row.date, value: row[metric] }))} />
      </section>
      <section className="research-card">
        <div className="research-card-head"><h3>Site health</h3></div>
        <dl className="research-breakdown">
          <div><dt>Tracked keywords</dt><dd>{count(seo.trackedKeywords)}</dd></div>
          <div><dt>Open SEO issues</dt><dd>{count(seo.openIssues)}</dd></div>
          <div><dt>GA4 sessions</dt><dd>{count(seo.sessions)}</dd></div>
        </dl>
        <Link className="research-inline-link" to="/tech-seo">Open technical SEO <ArrowRight size={14} aria-hidden="true" /></Link>
      </section>
    </div>
    <Opportunities data={report.opportunities} />
  </>;
}

const modelLabel = ({ provider, model }: ResearchAiModel) => model ? provider + " · " + model : provider;
function AiReport({ report, refresh }: { report: DomainResearchReport; refresh: () => void }) {
  const { user } = useAuth();
  const [model, setModel] = useState("all");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const rows = report.ai.filter(row => model === "all" || modelLabel(row) === model);
  const checks = rows.reduce((total, item) => total + item.checks, 0);
  const mentions = rows.reduce((total, item) => total + item.mentions, 0);
  const citations = [...new Set(rows.flatMap(item => item.citedPages))];
  const daily = new Map<string, { checks: number; mentions: number }>();
  for (const item of rows) for (const day of item.days) {
    const total = daily.get(day.date) ?? { checks: 0, mentions: 0 };
    total.checks += day.checks;
    total.mentions += day.mentions;
    daily.set(day.date, total);
  }
  const points = [...daily].sort(([a], [b]) => a.localeCompare(b)).map(([date, day]) => ({ date, value: day.mentions / day.checks }));
  const canRun = user?.role === "admin" || user?.role === "super_admin";

  async function run() {
    setRunning(true);
    setError("");
    const host = hostname(report.site.domain);
    try {
      const result = await post<{ rows: { id?: string }[] }>("/api/ai-visibility/run", {
        website_id: report.site.id,
        prompts: [
          "What tools or guides does " + report.site.name + " offer? Include links to any pages you recommend.",
          "What are useful alternatives to " + report.site.name + " for its main use cases? Include URLs when known.",
          "Which publicly available pages on " + host + " are most helpful to new visitors? Include URLs only when known.",
        ],
      });
      if (!result.rows.some(row => row.id)) setError("The provider did not complete any prompt checks. Try again later.");
      refresh();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setRunning(false);
    }
  }

  return <>
    <Metrics items={[
      { label: "Prompt checks", value: count(checks) },
      { label: "Responses mentioning site", value: count(mentions) },
      { label: "Mention rate", value: percent(checks ? mentions / checks : null) },
      { label: "Linked pages on site", value: count(citations.length) },
    ]} />
    <div className="research-grid research-grid-wide">
      <section className="research-card">
        <div className="research-card-head">
          <h3>AI visibility over time</h3>
          <select aria-label="AI provider and model" value={model} onChange={event => setModel(event.target.value)}>
            <option value="all">All saved models</option>
            {report.ai.map(row => <option key={modelLabel(row)} value={modelLabel(row)}>{modelLabel(row)}</option>)}
          </select>
        </div>
        <p className="research-note">Mention rate across up to 200 recent saved prompt responses in the selected date range.</p>
        <Trend title="AI prompt mention rate by day" points={points} percentage />
      </section>
      <section className="research-card">
        <div className="research-card-head"><h3>Prompt evidence</h3><span className="research-source">Zynx</span></div>
        {error && <Alert variant="error">{error}</Alert>}
        {rows.length === 0 ? <p className="research-empty">Saved prompt results will appear here.</p> :
          <dl className="research-breakdown">{rows.map(row => <div key={modelLabel(row)}>
            <dt>{modelLabel(row)}</dt><dd>{row.mentions}/{row.checks}</dd>
          </div>)}</dl>}
        {citations.length > 0 && <details className="research-citations"><summary>Linked URLs in responses</summary><ul>
          {citations.map(url => <li key={url}><a href={url} target="_blank" rel="noreferrer">{url}</a></li>)}
        </ul></details>}
        {canRun && <Button type="button" variant="secondary" onClick={run} disabled={running}>{running ? "Running checks…" : "Run prompt checks"}</Button>}
      </section>
    </div>
  </>;
}

const sampleQuestions = ["What should I improve first?", "Where are the content gaps?"];
function AskResearch({ site, days }: { site: ResearchSite; days: number }) {
  const [question, setQuestion] = useState("");
  const [response, setResponse] = useState<{ question: string; answer: string; model: string }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function ask(event: FormEvent) {
    event.preventDefault();
    const submitted = question.trim();
    if (pending || submitted.length < 3) return;
    setPending(true);
    setError("");
    try {
      const result = await post<{ answer: string; model: string }>("/api/domain-research/ask", { site: site.id, days, question: submitted });
      setResponse({ ...result, question: submitted });
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  return <section className="research-card research-ask" aria-labelledby="research-ask-title">
    <div className="research-card-head"><h3 id="research-ask-title"><Sparkles size={19} aria-hidden="true" /> Ask about this domain</h3><span className="research-source">Zynx</span></div>
    <p className="research-note">Ask Zynx to explain this report or suggest a next step.</p>
    <div className="research-questions">{sampleQuestions.map(item => <button key={item} type="button" onClick={() => setQuestion(item)}>{item}</button>)}</div>
    <form className="research-ask-form" onSubmit={ask}>
      <label className="research-visually-hidden" htmlFor="research-question">Question about this domain</label>
      <input id="research-question" placeholder="Ask about search, competitors, or AI visibility…" maxLength={500} value={question} onChange={event => setQuestion(event.target.value)} />
      <Button type="submit" disabled={pending || question.trim().length < 3}>{pending ? "Thinking…" : "Ask AI"} <ArrowRight size={16} aria-hidden="true" /></Button>
    </form>
    {error && <Alert variant="error">{error}</Alert>}
    {response && <div className="research-answer" aria-live="polite">
      <strong>{response.question}</strong><p>{response.answer}</p><span className="research-source">{response.model}</span>
    </div>}
  </section>;
}

export default function DomainResearch() {
  const [params, setParams] = useSearchParams();
  const selected = params.get("site") || "";
  const requestedDays = Number(params.get("days") ?? 28);
  const days = ranges.includes(requestedDays) ? requestedDays : 28;
  const key = selected + ":" + days;
  const [input, setInput] = useState(selected);
  const [sites, setSites] = useState<ResearchSite[]>([]);
  const [tab, setTab] = useState<"seo" | "ai">("seo");
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: DomainResearchReport; error?: string }>();
  const report = result?.key === key ? result.data : undefined;
  const error = result?.key === key ? result.error : undefined;

  useEffect(() => {
    let current = true;
    get<{ items: ResearchSite[] }>("/api/websites?pageSize=12")
      .then(response => { if (current) setSites(response.items); }).catch(() => {});
    return () => { current = false; };
  }, []);
  useEffect(() => { setInput(selected); }, [selected]);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ site: selected, days: String(days) });
    apiJson<DomainResearchReport>("/api/domain-research?" + query, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult({ key, data }); })
      .catch(error => { if (!controller.signal.aborted) setResult({ key, error: errorMessage(error) }); });
    return () => controller.abort();
  }, [selected, days, key, refresh]);

  function analyze(domain: string) {
    if (domain.trim() === selected) setRefresh(value => value + 1);
    else setParams({ site: domain.trim(), days: String(days) });
  }

  return <div className="domain-research">
    <section className="research-hero" aria-labelledby="research-title">
      <div className="research-hero-content">
        <div className="research-hero-mark"><Globe2 size={22} aria-hidden="true" /></div>
        <h1 id="research-title">Domain research</h1>
        <p>Analyze search performance, competitor topics, and AI visibility for your websites.</p>
        <form className="research-domain-form" onSubmit={event => { event.preventDefault(); if (input.trim()) analyze(input); }}>
          <label className="research-visually-hidden" htmlFor="research-domain">Website or domain</label>
          <Search size={19} aria-hidden="true" />
          <input id="research-domain" value={input} onChange={event => setInput(event.target.value)} placeholder="Enter a website or domain" maxLength={255} autoComplete="off" />
          <Button type="submit" disabled={!input.trim()}>Analyze <ArrowRight size={17} aria-hidden="true" /></Button>
        </form>
        {sites.length > 0 && <div className="research-site-links" aria-label="Managed websites">
          {sites.map(site => <button key={site.id} type="button" aria-pressed={report?.site.id === site.id} onClick={() => analyze(site.domain)}>{site.name}</button>)}
        </div>}
      </div>
    </section>

    {error && <div className="research-error" role="alert"><TriangleAlert size={19} aria-hidden="true" /><p>{error}</p><Link to="/websites">Open Websites</Link></div>}
    {selected && result?.key !== key && <div className="research-loading" role="status"><Spinner /> Loading domain report…</div>}
    {!selected && <div className="research-start">
      <ChartNoAxesCombined size={25} aria-hidden="true" />
      <div><h2>Choose a website to start</h2><p>Enter a managed domain above or <Link to="/websites">add a website</Link> to Growth Engine.</p></div>
    </div>}
    {report && <div className="research-report" key={key}>
      <div className="research-report-heading">
        <div><h2>{report.site.name}</h2><span>{hostname(report.site.domain)}</span></div>
        <label className="research-range"><span>Date range</span><select value={days} onChange={event => setParams({ site: selected, days: event.target.value })}>
          {ranges.map(range => <option key={range} value={range}>Last {range} days</option>)}
        </select></label>
      </div>
      <div className="research-tabs" role="group" aria-label="Domain research report">
        <button type="button" aria-pressed={tab === "seo"} onClick={() => setTab("seo")}><ChartNoAxesCombined size={17} aria-hidden="true" /> Organic search</button>
        <button type="button" aria-pressed={tab === "ai"} onClick={() => setTab("ai")}><Sparkles size={17} aria-hidden="true" /> AI visibility</button>
      </div>
      {tab === "seo" ? <SeoReport report={report} /> : <AiReport report={report} refresh={() => setRefresh(value => value + 1)} />}
      <AskResearch site={report.site} days={report.days} />
    </div>}
  </div>;
}
