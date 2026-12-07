"use client";
import Link from "next/link";
import { useEffect } from "react";
import { Icon, type IconName } from "./Icon";
import type { Trust } from "@/lib/types";
import { TRUST_LABEL } from "@/lib/types";

export function TrustBadge({ status }: { status: Trust }) {
  const cls = status === "verified" ? "badge--verified" : status === "community" ? "badge--community" : status === "rejected" ? "badge--fault" : "badge--unverified";
  return (
    <span className={`badge ${cls}`}>
      <span className={`dot dot--${status === "rejected" ? "unverified" : status}`} />
      {TRUST_LABEL[status]}
    </span>
  );
}

export function Empty({ icon = "doc", title, body, action }: { icon?: IconName; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="empty">
      <span className="empty__icon"><Icon name={icon} /></span>
      <div className="stack-sm" style={{ gap: 4 }}>
        <div className="t-heading">{title}</div>
        {body && <div className="t-body t-muted" style={{ maxWidth: 320 }}>{body}</div>}
      </div>
      {action}
    </div>
  );
}

export function SectionHead({ title, href, label = "See all" }: { title: string; href?: string; label?: string }) {
  return (
    <div className="section-head">
      <h2 className="t-heading">{title}</h2>
      {href && <Link className="link" href={href}>{label}</Link>}
    </div>
  );
}

/** Bottom sheet on phones, floating panel on wide screens. Closes on Escape and backdrop tap. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet__grab" />
        {title && <h2 className="t-title" style={{ marginBottom: 12 }}>{title}</h2>}
        {children}
      </div>
    </>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: React.ReactNode }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      {children}
      {error ? <span className="error-text">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </label>
  );
}

export function Spinner() { return <span className="spinner" role="status" aria-label="Loading" />; }

export function Progress({ value, thick }: { value: number; thick?: boolean }) {
  return <div className={`progress${thick ? " progress--thick" : ""}`} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>;
}

export function relTime(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString();
}
