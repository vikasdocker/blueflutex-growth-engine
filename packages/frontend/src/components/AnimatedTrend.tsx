import { useEffect, useId, useRef, useState } from "react";
import "./AnimatedTrend.css";

interface TrendSeries {
  label: string;
  points: { date: string; value: number | null }[];
}

const colors = ["#0a786e", "#7056bf", "#a04c18"];
const dayMs = 86_400_000;
const dateLabel = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
const ordinary = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const labelDate = (date: string) => dateLabel.format(Date.parse(date));

function ceiling(maximum: number) {
  if (maximum <= 0) return 4;
  const scale = 10 ** Math.floor(Math.log10(maximum / 4));
  const step = [1, 2, 5, 10].find(value => value * scale * 4 >= maximum) ?? 10;
  return step * scale * 4;
}

export function AnimatedTrend({ title, series, percent = false }: {
  title: string;
  series: TrendSeries[];
  percent?: boolean;
}) {
  const id = useId();
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(550);
  const [activeDate, setActiveDate] = useState<string>();

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const resize = () => setWidth(Math.max(150, Math.round(element.getBoundingClientRect().width)));
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const observed = series.map(item => ({
    ...item, values: new Map(item.points.filter(point => point.value !== null && Number.isFinite(point.value) && Number.isFinite(Date.parse(point.date)))
      .map(point => [point.date, point.value as number])),
  }));
  const dates = [...new Set(observed.flatMap(item => [...item.values.keys()]))].sort();
  const format = (value: number | undefined, axis = false) => value === undefined ? "—"
    : percent ? ordinary.format(value * 100) + "%" : (axis ? compact : ordinary).format(value);
  const chartHeight = 218;
  const left = percent ? 49 : 47;
  const right = width - 14;
  const top = 12;
  const bottom = chartHeight - 30;
  const max = percent ? 1 : ceiling(Math.max(0, ...observed.flatMap(item => [...item.values.values()])));
  const start = Date.parse(dates[0] ?? "");
  const span = Date.parse(dates.at(-1) ?? "") - start;
  const x = (date: string) => span > 0 ? left + (Date.parse(date) - start) / span * (right - left) : (left + right) / 2;
  const y = (value: number) => bottom - (bottom - top) * (value / max);
  const active = activeDate && dates.includes(activeDate) ? activeDate : undefined;
  const labelIndices = [0, ...(width > 370 && dates.length > 2 ? [Math.floor(dates.length / 2)] : []), dates.length - 1];
  const ticks = [...new Set(labelIndices)].map(index => dates[index]).filter(Boolean);
  const chartKey = JSON.stringify(series);
  const heightTicks = [0, .25, .5, .75, 1];

  return <figure className="animated-trend" aria-label={title}>
    <div ref={host} className="animated-trend-plot">
      {dates.length === 0 ? <p className="animated-trend-empty">No observations in this date range.</p> : <>
        <span id={id + "-help"} className="animated-trend-hidden">Use the left and right arrow keys to inspect recorded dates.</span>
        <svg
          className="animated-trend-svg" viewBox={"0 0 " + width + " " + chartHeight}
          role="group" tabIndex={0} aria-label={title} aria-describedby={id + "-help"}
          onPointerMove={event => {
            const rect = event.currentTarget.getBoundingClientRect();
            const position = (event.clientX - rect.left) * width / rect.width;
            setActiveDate(dates.reduce((best, date) => Math.abs(x(date) - position) < Math.abs(x(best) - position) ? date : best));
          }}
          onPointerLeave={() => setActiveDate(undefined)}
          onFocus={() => setActiveDate(dates.at(-1))}
          onBlur={() => setActiveDate(undefined)}
          onKeyDown={event => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
            event.preventDefault();
            const index = active ? dates.indexOf(active) : 0;
            const next = event.key === "Home" ? 0 : event.key === "End" ? dates.length - 1
              : Math.max(0, Math.min(dates.length - 1, index + (event.key === "ArrowLeft" ? -1 : 1)));
            setActiveDate(dates[next]);
          }}
        >
          <defs><linearGradient id={id + "-fill"} x1="0%" x2="0%" y1="0%" y2="100%">
            <stop stopColor={colors[0]} stopOpacity={.2} /><stop offset="100%" stopColor={colors[0]} stopOpacity={.015} />
          </linearGradient></defs>
          {heightTicks.map(tick => (
            <g key={tick} className="animated-trend-axis" aria-hidden="true">
              <line x1={left} x2={right} y1={y(tick * max)} y2={y(tick * max)} />
              <text x={left - 8} y={y(tick * max)} textAnchor="end" dominantBaseline="middle">{format(tick * max, true)}</text>
            </g>
          ))}
          {ticks.map((date, index) => <text key={date} className="animated-trend-label" x={x(date)} y={chartHeight - 7} textAnchor={ticks.length === 1 ? "middle" : index === 0 ? "start" : index === ticks.length - 1 ? "end" : "middle"} aria-hidden="true">{labelDate(date)}</text>)}
          <g key={chartKey} aria-hidden="true">
            {observed.map(({ label, values }, index) => {
              const color = colors[index % colors.length];
              const entries = [...values].sort(([a], [b]) => a.localeCompare(b));
              const coordinate = ([date, value]: [string, number]) => x(date) + " " + y(value);
              let solid = "";
              let gaps = "";
              entries.forEach((point, i) => {
                const previous = entries[i - 1];
                const gap = previous && Date.parse(point[0]) - Date.parse(previous[0]) > dayMs;
                solid += (i === 0 || gap ? "M" : "L") + coordinate(point);
                if (gap) gaps += "M" + coordinate(previous) + "L" + coordinate(point);
              });
              const area = index === 0 && entries.length > 1 && !gaps
                ? solid + "L" + x(entries[entries.length - 1][0]) + " " + bottom + "L" + x(entries[0][0]) + " " + bottom + "Z"
                : null;
              return <g key={label}>
                {area && <path d={area} fill={"url(#" + id + "-fill)"} className="animated-trend-appear" />}
                {entries.length > 1 && <path d={solid} fill="none" stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="animated-trend-draw" />}
                {gaps && <path d={gaps} fill="none" stroke={color} strokeWidth={1.6} strokeDasharray="3 5" className="animated-trend-appear" />}

                {entries.map(([date, value]) => <circle key={date} cx={x(date)} cy={y(value)} r={entries.length > 40 ? 2 : 3} fill="white" stroke={color} strokeWidth={1.6} className="animated-trend-appear" />)}
              </g>;
            })}
          </g>
          {active && <g aria-hidden="true">
            <line x1={x(active)} x2={x(active)} y1={top} y2={bottom} className="animated-trend-cursor" />
            {observed.map(({ label, values }, index) => {
              const value = values.get(active);
              return value === undefined ? null : <circle key={label} cx={x(active)} cy={y(value)} r={5} fill={colors[index % colors.length]} stroke="white" strokeWidth={2} />;
            })}
          </g>}
        </svg>
        {active && <div className="animated-trend-tooltip" role="status" style={{ left: "clamp(91px, " + x(active) + "px, calc(100% - 91px))" }}>
          <strong>{labelDate(active)}</strong>
          {observed.map(({ label, values }) => <div key={label}><span>{label}</span><b>{format(values.get(active))}</b></div>)}
        </div>}
      </>}
    </div>
    {dates.length > 0 && <>
      <figcaption className="animated-trend-legend">{observed.map(({ label }, index) => (
        <span key={label}><i style={{ background: colors[index % colors.length] }} />{label}</span>
      ))}</figcaption>
      <details className="animated-trend-data">
        <summary>View chart data</summary>
        <div className="table-wrapper"><table><caption className="animated-trend-hidden">{title}</caption>
          <thead><tr><th scope="col">Date</th>{observed.map(({ label }) => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{dates.map(date => <tr key={date}><td>{labelDate(date)}</td>
            {observed.map(({ label, values }) => <td key={label}>{format(values.get(date))}</td>)}
          </tr>)}</tbody>
        </table></div>
      </details>
    </>}
  </figure>;
}

export function MentionGauge({ rate }: { rate: number | null }) {
  const label = rate === null ? "No observations" : ordinary.format(rate * 100) + "%";
  return <div className="mention-gauge" role="img" aria-label={"AI mention rate: " + label}>
    <svg aria-hidden="true" viewBox="0 0 142 85">
      <path d="M14 73a57 57 0 0 1 114 0" fill="none" stroke="#e4eded" strokeWidth="11" strokeLinecap="round" />
      {rate !== null && rate > 0 && <path key={rate} d="M14 73a57 57 0 0 1 114 0" fill="none" stroke="#0a786e" strokeWidth="11" strokeLinecap="round"
        pathLength={1} strokeDasharray="1" strokeDashoffset={1 - rate} className="mention-gauge-fill" />}
      <text x="71" y="67" textAnchor="middle" className="mention-gauge-value">{rate === null ? "—" : label}</text>
    </svg>
    <span>Mention rate</span>
  </div>;
}
