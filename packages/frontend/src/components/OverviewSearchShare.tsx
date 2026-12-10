import { useState } from "react";
import { AnimatedDonut } from "./AnimatedDonut";

const metrics = {
  impressions: { button: "Impressions", total: "Total impressions" },
  clicks: { button: "Clicks", total: "Total clicks" },
} as const;
type Metric = keyof typeof metrics;

export interface WebsiteSearchShare {
  days: number;
  sites: { id: string; name: string; impressions: number | null; clicks: number | null }[];
}

export function OverviewSearchShare({ data }: { data: WebsiteSearchShare | undefined }) {
  const [metric, setMetric] = useState<Metric>("impressions");
  const message = !data ? "Search totals could not be loaded."
    : data.sites.length === 0 ? "Add a website to see its share of search activity."
    : undefined;

  return <AnimatedDonut
    title="Search share by website"
    description={"Google Search Console · Last " + (data?.days ?? 28) + " days"}
    totalLabel={metrics[metric].total}
    segments={(data?.sites ?? []).map(site => ({ id: site.id, name: site.name, value: site[metric] }))}
    message={message}
    controls={<div className="animated-donut-switch" role="group" aria-label="Search share metric">
      {(Object.keys(metrics) as Metric[]).map(item => (
        <button key={item} type="button" aria-pressed={item === metric} onClick={() => setMetric(item)}>{metrics[item].button}</button>
      ))}
    </div>}
  />;
}
