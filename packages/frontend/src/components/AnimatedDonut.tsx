import { useId, useState, type ReactNode } from "react";
import { Card, CardBody } from "./ui";
import "./AnimatedDonut.css";

export interface DonutSegment {
  id: string;
  name: string;
  value: number | null;
}

interface DonutProps {
  title: string;
  description: string;
  totalLabel: string;
  segments: DonutSegment[];
  controls?: ReactNode;
  message?: string;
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

export function AnimatedDonut({ title, description, totalLabel, segments, controls, message }: DonutProps) {
  const heading = useId();
  return <Card className="animated-donut">
    <CardBody>
      <section aria-labelledby={heading}>
        <header className="animated-donut-heading">
          <div>
            <h2 id={heading}>{title}</h2>
            <p>{description}</p>
          </div>
          {controls}
        </header>
        {message
          ? <p className="animated-donut-empty" role="status">{message}</p>
          : <DonutPlot key={totalLabel} title={title} segments={segments} totalLabel={totalLabel} />}
      </section>
    </CardBody>
  </Card>;
}

function DonutPlot({ title, segments, totalLabel }: Pick<DonutProps, "title" | "segments" | "totalLabel">) {
  const [selected, setSelected] = useState<string>();
  const [hovered, setHovered] = useState<string>();
  const chartId = useId();
  const entries = segments.map((segment, index) => ({ ...segment, colors: colors[index % colors.length] }));
  const total = entries.reduce((sum, entry) => sum + (entry.value ?? 0), 0);
  const reported = entries.some(entry => entry.value !== null);
  const active = entries.find(entry => entry.id === (hovered ?? selected));
  const represented = entries.filter(entry => (entry.value ?? 0) > 0);
  let offset = 0;
  const arcs = represented.map(entry => {
    const portion = ((entry.value ?? 0) / total) * 100;
    const gap = represented.length > 1 ? Math.min(1.15, portion * .28) : 0;
    const arc = { ...entry, offset: offset + gap / 2, length: portion - gap };
    offset += portion;
    return arc;
  });

  return <div className="animated-donut-content">
    <figure className="animated-donut-figure" aria-label={title + " distribution"}>
      <svg viewBox="0 0 220 220" aria-hidden="true" focusable="false">
        <defs>
          <mask id={chartId + "-reveal"} maskUnits="userSpaceOnUse" x="0" y="0" width="220" height="220">
            <circle cx="110" cy="110" r="87" fill="none" stroke="white" strokeWidth="30" pathLength="100"
              strokeDasharray="100" transform="rotate(-90 110 110)" className="animated-donut-reveal" />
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
              onPointerEnter={() => setHovered(arc.id)} onPointerLeave={() => setHovered(undefined)} className="animated-donut-segment" />
          ))}
        </g>
      </svg>
      <figcaption className="animated-donut-center" aria-live="polite">
        <strong>{active ? (active.value === null || total === 0 ? "—" : share.format(active.value / total)) : reported ? count.format(total) : "—"}</strong>
        <span>{active?.name ?? totalLabel}</span>
      </figcaption>
    </figure>
    <ul className="animated-donut-legend" aria-label={title + " breakdown"}>
      {entries.map(entry => (
        <li key={entry.id}>
          <button type="button" aria-pressed={entry.id === selected} onClick={() => setSelected(entry.id === selected ? undefined : entry.id)}
            onPointerEnter={() => setHovered(entry.id)} onPointerLeave={() => setHovered(undefined)}>
            <span className="animated-donut-dot" aria-hidden="true" style={{ background: "linear-gradient(135deg, " + entry.colors.join(", ") + ")" }} />
            <span className="animated-donut-name">{entry.name}</span>
            <span className="animated-donut-count">{entry.value === null ? "No data" : count.format(entry.value)}</span>
            <strong className="animated-donut-percent">{entry.value === null || total === 0 ? "—" : share.format(entry.value / total)}</strong>
          </button>
        </li>
      ))}
    </ul>
  </div>;
}
