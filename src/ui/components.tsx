import type { ButtonHTMLAttributes, ReactNode } from "react";

/* Shared building blocks. Every screen uses these instead of one-off styles. */

type ButtonVariant = "primary" | "secondary" | "chip";

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return <button className={`btn btn-${variant} ${className}`} {...props} />;
}

export function Card({ title, children, tone }: { title: string; children: ReactNode; tone?: Tone }) {
  return (
    <section className={`card ${tone ? `card-${tone}` : ""}`}>
      <h2 className="card-title">{title}</h2>
      {children}
    </section>
  );
}

export type Tone = "success" | "warning" | "danger" | "neutral";

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="field">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
