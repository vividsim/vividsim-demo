"use client";
import { useLab } from "@/lab/store";
import { Empty } from "@/components/ui";

const fmt = (v: number, unit: string) => `${+v.toPrecision(4)} ${unit}`;
const mmss = (t: number) => `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

export default function ReadingsPanel() {
  const readings = useLab((s) => s.readings);
  const goals = useLab((s) => s.template?.goals ?? []);
  return (
    <div className="panel">
      <div className="row-between" style={{ marginBottom: 12 }}><div className="t-title">Readings</div><span className="badge badge--neutral">{readings.length} logged</span></div>
      {readings.length === 0 ? (
        <Empty icon="chart" title="No readings yet" body="Use the Probe tool or an instrument, then tap Log to save a value here. Readings feed goals and your lab report." />
      ) : (
        <div className="list">
          {readings.map((r, i) => (
            <div key={r.id} className="list-item">
              <span className="list-icon mono">{i + 1}</span>
              <div className="grow"><div className="list-title">{r.point}</div><div className="list-sub mono">{mmss(r.t)}</div></div>
              <span className="mono t-heading">{fmt(r.value, r.unit)}</span>
              <button className="icon-btn" aria-label="Delete reading" onClick={() => useLab.getState().deleteReading(r.id)}>×</button>
            </div>
          ))}
        </div>
      )}
      {goals.some((g) => g.check.type === "readings-logged") && <p className="hint" style={{ marginTop: 12 }}>Some goals in this lab need logged readings.</p>}
    </div>
  );
}
