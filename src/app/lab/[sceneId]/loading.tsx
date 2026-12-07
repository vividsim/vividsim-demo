export default function Loading() {
  return <div style={{ position: "fixed", inset: 0, background: "#20242c", display: "grid", placeItems: "center" }}><span className="spinner" role="status" aria-label="Loading lab" /></div>;
}
