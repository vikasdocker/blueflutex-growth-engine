import React from "react";
export interface CardProps { children?: React.ReactNode; className?: string; style?: React.CSSProperties; }
export function Card({ children, className, style }: CardProps) { return <div className={`card ${className || ""}`} style={style}>{children}</div>; }
export interface CardBodyProps { children?: React.ReactNode; style?: React.CSSProperties; }
export function CardBody({ children, style }: CardBodyProps) { return <div className="card-body" style={style}>{children}</div>; }
export interface CardHeaderProps { title?: string; children?: React.ReactNode; }
export function CardHeader({ title, children }: CardHeaderProps) { return <div className="card-header">{title ? <div className="card-title">{title}</div> : null}<div className="card-subtitle">{children}</div></div>; }
export interface BadgeProps { children?: React.ReactNode; variant?: "info"|"success"|"warning"|"error"|"neutral"; className?: string; }
export function Badge({ children, variant = "neutral", className }: BadgeProps) {
  const m = { info:"badge-info", success:"badge-success", warning:"badge-warning", error:"badge-error", neutral:"badge-neutral" };
  return <span className={`badge ${m[variant]} ${className || ""}`}>{children}</span>;
}
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> { variant?: "primary"|"secondary"|"ghost"|"danger"; size?: "sm"|"md"; className?: string; }
export function Button({ children, variant = "primary", size = "md", className, ...props }: ButtonProps) {
  const m = { primary:"btn btn-primary", secondary:"btn btn-secondary", ghost:"btn btn-ghost", danger:"btn btn-danger" };
  return <button className={`${m[variant]}${size==="sm"?" btn-sm":""} ${className||""}`} {...props}>{children}</button>;
}
export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> { label?: string; error?: string; helper?: string; required?: boolean; className?: string; }
export function Input({ label, error, helper, required, className, ...props }: InputProps) {
  return (<div className={`input-group ${className || ""}`}>{label && <label>{required ? <span className="required">{label}</span> : label}</label>}<input className={error?"error":undefined} {...props} />{error && <div className="error-text">{error}</div>}{!error && helper && <div className="helper-text">{helper}</div>}</div>);
}
export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> { label?: string; error?: string; options: { value: string; label: string }[]; required?: boolean; className?: string; }
export function Select({ label, error, options, required, className, ...props }: SelectProps) {
  return (<div className={`input-group ${className || ""}`}>{label && <label>{required ? <span className="required">{label}</span> : label}</label>}<select className={error?"error":undefined} {...props}>{options.map((o)=> <option key={o.value} value={o.value}>{o.label}</option>)}</select>{error && <div className="error-text">{error}</div>}</div>);
}
export interface MetricCardProps { label: string; value: string | number; delta?: string; deltaType?: "positive"|"negative"|"neutral"; icon?: React.ReactNode; }
export function MetricCard({ label, value, delta, deltaType = "neutral", icon }: MetricCardProps) {
  const arrow = deltaType === "positive" ? "▲ " : deltaType === "negative" ? "▼ " : "";
  return (<div className="metric-card"><div className="metric-label">{label}</div><div className="metric-value">{value}</div>{delta && <div className={`metric-delta ${deltaType}`}>{arrow}{delta}</div>}{icon && <div className="metric-icon">{icon}</div>}</div>);
}
export interface EmptyStateProps { title: string; description?: string; icon?: React.ReactNode; action?: React.ReactNode; }
export function EmptyState({ title, description, icon, action }: EmptyStateProps) {
  return (<div className="empty-state">{icon || <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 13V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12m2-4h6m-6 4h6"/></svg>}<h2>{title}</h2>{description && <p>{description}</p>}{action && <div style={{ marginTop: "var(--space-4)" }}>{action}</div>}</div>);
}
export interface DataTableProps { columns: { key: string; label: string }[]; data: Record<string, unknown>[]; rowKey?: string; renderCell?: (value: unknown, col: string, row: Record<string, unknown>) => React.ReactNode; }
export function DataTable({ columns, data, rowKey = "id", renderCell }: DataTableProps) {
  if (data.length === 0) return (<table><thead><tr>{columns.map((c)=> <th key={c.key}>{c.label}</th>)}</tr></thead><tbody><tr><td colSpan={columns.length} style={{ textAlign:"center", padding:"var(--space-6)", color:"var(--color-text-secondary)" }}>No records found</td></tr></tbody></table>);
  return (<table><thead><tr>{columns.map((c)=> <th key={c.key}>{c.label}</th>)}</tr></thead><tbody>{data.map((row)=> (<tr key={String(row[rowKey])}>{columns.map((c)=> <td key={c.key}>{renderCell ? renderCell(row[c.key], c.key, row) : String(row[c.key] ?? "-")}</td>)}</tr>))}</tbody></table>);
}
export interface AlertProps { children?: React.ReactNode; variant?: "info"|"error"|"success"; style?: React.CSSProperties; }
export function Alert({ children, variant = "info", style }: AlertProps) { const m = { info:"alert-info", error:"alert-error", success:"alert-success" }; return <div className={`alert ${m[variant]}`} style={style}>{children}</div>; }
export function Spinner() { return <div style={{ width:24, height:24, border:"2px solid var(--color-border)", borderTopColor:"var(--color-primary)", borderRadius:"50%", animation:"spin 0.8s linear infinite" }} />; }
