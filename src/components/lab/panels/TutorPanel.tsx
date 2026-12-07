"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLab } from "@/lab/store";
import { Icon } from "@/components/ui-icons";
import { askTutor } from "@/lib/aiClient";
import { buildTutorContext } from "@/lab/runtime/tutorContext";
import { reportItem } from "@/lib/components";
import { useToast } from "@/components/Toast";

interface Msg { role: "user" | "assistant"; text: string; partIds?: string[]; formula?: boolean }
type Help = "nudge" | "hint" | "walkthrough";

/** Light markdown: **bold** and `code` only. */
function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return <>{parts.map((p, i) => p.startsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : p.startsWith("`") ? <code key={i} className="mono">{p.slice(1, -1)}</code> : <span key={i}>{p}</span>)}</>;
}

export default function TutorPanel() {
  const s = useLab();
  const toast = useToast();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState<Help>("nudge");
  const end = useRef<HTMLDivElement>(null);
  const sentFault = useRef<string | null>(null);

  const quick = useMemo(() => {
    const out = ["Check my circuit"].map((q) => (s.labType === "electronics" ? q : s.labType === "structural" ? "Check my structure" : "Check my mechanism"));
    if (s.labType === "electronics") { const r = s.scene.parts.find((p) => p.type === "resistor"); if (r) out.push(`What if ${r.label ?? "R1"} doubles?`); }
    if (s.labType === "structural") out.push("Which member is most stressed?");
    if (s.labType === "mechanical") out.push("What is my output speed ratio?");
    if (s.mode === "sandbox") out.push("Suggest an experiment");
    return out.slice(0, 3);
  }, [s.labType, s.scene.parts, s.mode]);

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs, busy]);

  async function send(message: string, level: Help = help) {
    if (!message.trim() || busy) return;
    const history = msgs.map((m) => ({ role: m.role, text: m.text }));
    setMsgs((m) => [...m, { role: "user", text: message }]);
    setText(""); setBusy(true);
    try {
      const r = await askTutor({ message, helpLevel: level, context: buildTutorContext({ help: level }), history });
      setMsgs((m) => [...m, { role: "assistant", text: r.text, partIds: r.partIds, formula: r.actions?.includes("show-formula") }]);
      if (r.partIds.length) useLab.getState().highlight(r.partIds);
    } catch (e) { setMsgs((m) => [...m, { role: "assistant", text: (e as Error).message }]); }
    finally { setBusy(false); }
  }

  // opening from a fault passes the fault as context
  useEffect(() => {
    if (s.fault && sentFault.current !== s.fault.cause && s.panel === "tutor") { sentFault.current = s.fault.cause; send(`Why did this happen? ${s.fault.message}`, "hint"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.fault?.cause, s.panel]);

  const goalsOk = s.goalResults.filter((g) => g.ok).length;
  return (
    <div className="panel tutor">
      <div className="chips" style={{ marginBottom: 12 }} aria-label="What the tutor can see">
        <span className="badge badge--neutral">Sees: {s.scene.parts.length} parts</span>
        <span className="badge badge--neutral">Sim {s.run}</span>
        {s.goalResults.length > 0 && <span className="badge badge--neutral">Goals {goalsOk}/{s.goalResults.length}</span>}
        <span className="badge badge--neutral">Readings {s.readings.length}</span>
      </div>
      <div className="tutor__msgs" role="log" aria-live="polite">
        {msgs.length === 0 && <p className="t-body t-muted">Ask about anything in your lab. I start with a nudge and give more help when you ask.</p>}
        {msgs.map((m, i) => (
          <div key={i} className={`bubble bubble--${m.role}`}>
            <p className="t-body"><Rich text={m.text} /></p>
            {m.role === "assistant" && (
              <div className="chips" style={{ marginTop: 8 }}>
                {m.partIds?.map((id) => <button key={id} className="chip chip--outline" onClick={() => useLab.getState().highlight([id])}>Highlight {s.scene.parts.find((p) => p.id === id)?.label ?? id}</button>)}
                <button className="chip chip--outline" aria-label="Report this answer" onClick={async () => { try { await reportItem({ type: "scene", id: s.sceneId ?? "00000000-0000-0000-0000-000000000000" }, "Incorrect tutor answer", m.text.slice(0, 300)); toast("Thanks, we'll look at it."); } catch (e) { toast((e as Error).message, true); } }}>Report</button>
              </div>
            )}
          </div>
        ))}
        {busy && <div className="bubble bubble--assistant"><span className="spinner" /></div>}
        <div ref={end} />
      </div>
      <div className="chips hide-scroll" style={{ margin: "12px 0 8px" }}>
        {quick.map((q) => <button key={q} className="chip chip--outline" onClick={() => send(q)}>{q}</button>)}
      </div>
      <div className="tabs" role="radiogroup" aria-label="How much help" style={{ marginBottom: 8 }}>
        {([["nudge", "Nudge"], ["hint", "Hint"], ["walkthrough", "Walk me through"]] as [Help, string][]).map(([k, l]) => <button key={k} role="radio" aria-checked={help === k} aria-selected={help === k} className="tab" onClick={() => setHelp(k)}>{l}</button>)}
      </div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask the tutor" aria-label="Message the tutor" maxLength={1200} />
        <button className="icon-btn icon-btn--accent" aria-label="Send" disabled={busy || !text.trim()}><Icon name="send" /></button>
      </form>
    </div>
  );
}
