"use client";
export default function AppError({ error, reset }: { error: Error; reset: () => void }) {
  return <main className="screen"><div className="empty"><div className="t-heading">Something went wrong</div><p className="t-body t-muted">{error.message || "Please try again."}</p><button className="btn btn--primary" onClick={reset}>Try again</button></div></main>;
}
