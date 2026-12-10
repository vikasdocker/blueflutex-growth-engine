import { useId, useState } from "react";
import { Card, CardBody } from "./ui";
import "./OverviewSearchShare.css";

const metrics = {
  impressions: { button: "Impressions", total: "Total impressions" },
  clicks: { button: "Clicks", total: "Total clicks" },
} as const;
type Metric = keyof typeof metrics;

export interface WebsiteSearchShare {
  days: number;
  sites: { id: string; name: string; impressions: number | null; clicks: number | null }[];
}

const colors = [
  ["#6657f0", "#368df3"],
  ["#0ca68f", "#49c8a7"],
  ["#e972a6", "#ff9a70"],
  ["#f19730", "#efc04e"],
  ["#366fba", "#50bad4"],
  ["#a057cc", "#d48cef"],
] as const;
const count = new Intl.NumberFormat();
const share = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });

export function OverviewSearchShare({ data }: { data: WebsiteSearchShare | undefined }) {
  const [metric, setMetric] = useState<Metric>("impressions");
  const [selected, setSelected] = useState<string>();
  const [hovered, setHovered] = useState<string>();
  const chartId = useId();
  const sites = (data?.sites ?? []).map((site, index) => ({
    id: site.id, name: site.name, value: site[metric], colors: colors[index % colors.length],
  }));
  const total = sites.reduce((sum, site) => sum + (site.value ?? 0), 0);
  const reported = sites.some(site => site.value !== null);
  const active = sites.find(site => site.id === (hovered ?? selected));
  const represented = sites.filter(site => (site.value ?? 0) > 0);
  let offset = 0;
  const arcs = represented.map(site => {
    const portion = ((site.value ?? 0) / total) * 100;
    const gap = represented.length > 1 ? Math.min(1.15, portion * .28) : 0;
    const arc = { ...site, offset: offset + gap / 2, length: portion - gap };
    offset += portion;
    return arc;
  });

  function changeMetric(next: Metric) {
    setMetric(next);
    setSelected(undefined);
    setHovered(undefined);
  }

  const heading = chartId + "-title";
  return <Card className="overview-share">
    <CardBody>
      <section aria-labelledby={heading}>
        <header className="overview-share-heading">
          <div>
            <h2 id={heading}>Search share by website</h2>
            <p>Google Search Console · Last {data?.days ?? 28} days</p>
          </div>
          <div className="overview-share-switch" role="group" aria-label="Search share metric">
            {(Object.keys(metrics) as Metric[]).map(item => (
              <button key={item} type="button" aria-pressed={item === metric} onClick={() => changeMetric(item)}>{metrics[item].button}</button>
            ))}
          </div>
        </header>

        {!data ? <p className="overview-share-empty">Search totals could not be loaded.</p> : sites.length === 0
          ? <p className="overview-share-empty">Add a website to see its share of search activity.</p>
          : <div className="overview-share-content">
            <figure className="overview-share-figure" aria-label={metrics[metric].button + " distribution"}>
              <svg viewBox="0 0 220 220" aria-hidden="true" focusable="false">
                <defs>
                  <mask id={chartId + "-reveal"} maskUnits="userSpaceOnUse" x="0" y="0" width="220" height="220">
                    <circle key={metric} cx="110" cy="110" r="87" fill="none" stroke="white" strokeWidth="30" pathLength="100"
                      strokeDasharray="100" transform="rotate(-90 110 110)" className="overview-share-reveal" />
                  </mask>
                  {arcs.map((arc, index) => <linearGradient key={arc.id} id={chartId + "-color-" + index} x2="100%" y2="100%">
                    <stop stopColor={arc.colors[0]} /><stop offset="100%" stopColor={arc.colors[1]} />
                  </linearGradient>)}
                </defs>
                <circle cx="110" cy="110" r="87" fill="none" stroke="#edf1f8" strokeWidth="25" />
                <g mask={"url(#" + chartId + "-reveal)"}>
                  {arcs.map((arc, index) => (
                    <circle key={arc.id} cx="110" cy="110" r="87" fill="none" stroke={"url(#" + chartId + "-color-" + index + ")"}
                      strokeWidth={active?.id === arc.id ? "29" : "25"} pathLength="100" strokeDasharray={arc.length + " " + (100 - arc.length)}
                      strokeDashoffset={-arc.offset} transform="rotate(-90 110 110)" opacity={active && arc.id !== active.id ? .35 : 1}
                      onPointerEnter={() => setHovered(arc.id)} onPointerLeave={() => setHovered(undefined)} className="overview-share-segment" />
                  ))}
                </g>
              </svg>
              <figcaption className="overview-share-center" aria-live="polite">
                <strong>{active ? (active.value === null || total === 0 ? "—" : share.format(active.value / total)) : reported ? count.format(total) : "—"}</strong>
                <span>{active?.name ?? metrics[metric].total}</span>
              </figcaption>
            </figure>
            <ul className="overview-share-legend" aria-label={"Website " + metrics[metric].button.toLowerCase() + " shares"}>
              {sites.map(site => (
                <li key={site.id}>
                  <button type="button" aria-pressed={site.id === selected} onClick={() => setSelected(site.id === selected ? undefined : site.id)}
                    onPointerEnter={() => setHovered(site.id)} onPointerLeave={() => setHovered(undefined)}>
                    <span className="overview-share-dot" aria-hidden="true" style={{ background: "linear-gradient(135deg, " + site.colors.join(", ") + ")" }} />
                    <span className="overview-share-name">{site.name}</span>
                    <span className="overview-share-count">{site.value === null ? "No data" : count.format(site.value)}</span>
                    <strong className="overview-share-percent">{site.value === null || total === 0 ? "—" : share.format(site.value / total)}</strong>
                  </button>
                </li>
              ))}
            </ul>
          </div>}
      </section>
    </CardBody>
  </Card>;
}
