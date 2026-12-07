import Link from "next/link";
export default function NotFound() {
  return <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}><div className="stack"><h1 className="t-title">Lab not found</h1><p className="t-body t-muted">It may have been deleted, or it belongs to another account.</p><Link className="btn btn--primary" href="/lab">Back to Lab</Link></div></div>;
}
