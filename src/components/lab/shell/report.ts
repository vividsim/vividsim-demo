import type { Evaluated, Goal, Reading, Scene } from "@/lab/types";

/** Build the lab report PDF client-side from logged readings, the scene, goals and the learner's notes. */
export async function buildReport(o: { title: string; course?: string; labType: string; scene: Scene; goals: Goal[]; results: Evaluated[]; readings: Reading[]; notes: string; brand: string }) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  let y = 56;
  const line = (text: string, size = 11, bold = false, gap = 6) => {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size);
    for (const l of doc.splitTextToSize(text, 480) as string[]) { if (y > 780) { doc.addPage(); y = 56; } doc.text(l, 56, y); y += size + gap; }
  };
  line(`${o.brand} · Lab report`, 10, true, 10);
  line(o.title, 20, true, 8);
  line([o.course, `${o.labType} lab`, new Date().toLocaleDateString()].filter(Boolean).join(" · "), 10, false, 14);
  line("Goals", 14, true);
  if (!o.goals.length) line("This lab had no goals.");
  o.goals.forEach((g) => line(`${o.results.find((r) => r.id === g.id)?.ok ? "[met]" : "[not met]"}  ${g.label}`));
  y += 8; line("Readings", 14, true);
  if (!o.readings.length) line("No readings were logged.");
  o.readings.forEach((r, i) => line(`${i + 1}. ${r.point}: ${+r.value.toPrecision(4)} ${r.unit} (t = ${r.t.toFixed(1)} s)`));
  y += 8; line("Scene", 14, true);
  line(o.scene.parts.length ? o.scene.parts.map((p) => `${p.label ?? p.id} (${p.type}${Object.entries(p.params).slice(0, 2).map(([k, v]) => `, ${k}=${v}`).join("")})`).join("; ") : "Empty scene.");
  line(`${o.scene.connections.length} connection${o.scene.connections.length === 1 ? "" : "s"}.`);
  y += 8; line("Notes", 14, true);
  line(o.notes.trim() || "—");
  doc.save(`lab-report-${o.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}.pdf`);
}
