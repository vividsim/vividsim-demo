"use client";
import { useLab } from "@/lab/store";

export default function InsightBubble() {
  const insight = useLab((s) => s.insight);
  if (!insight) return null;
  return (
    <div className="insight" role="status">
      <div className="t-eyebrow">Tutor noticed something</div>
      <p className="t-body" style={{ margin: "4px 0 12px" }}>{insight.text}</p>
      <div className="row wrap">
        <button className="btn btn--primary btn--sm" onClick={() => { useLab.getState().highlight(insight.partIds); useLab.setState({ panel: "tutor", insight: null }); }}>Explain</button>
        <button className="btn btn--soft btn--sm" onClick={() => { useLab.getState().highlight(insight.partIds); useLab.getState().dismissInsight(); }}>Give me a nudge</button>
        <button className="btn btn--ghost btn--sm" onClick={() => useLab.getState().dismissInsight()}>Dismiss</button>
      </div>
    </div>
  );
}
