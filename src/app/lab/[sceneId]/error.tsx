"use client";
export default function LabError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div style={{ position: "fixed", inset: 0, background: "#20242c", color: "#fff", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
      <div className="stack"><h1 className="t-title">The lab couldn't open</h1><p className="t-body" style={{ color: "rgba(255,255,255,.7)" }}>{error.message || "Something went wrong."} Your work is saved.</p><button className="btn btn--primary" onClick={reset}>Try again</button><a className="btn btn--soft" href="/lab">Back to Lab</a></div>
    </div>
  );
}
