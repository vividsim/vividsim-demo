import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Progress, SectionHead } from "@/components/ui";
import { LAB_LABEL, type Curriculum } from "@/lib/types";
import type { LabType } from "@/lab/types";

export function ContinueCard({ scene, topic, course, progress }: { scene: { id: string; title: string; lab_type: LabType }; topic: string; course: string; progress: number }) {
  return (
    <Link href={`/lab/${scene.id}`} className="continue-card" aria-label={`Continue ${topic}`}>
      <span className="continue-card__thumb"><Icon name="lab" size={28} /></span>
      <span className="grow"><span className="t-eyebrow">Continue</span><span className="t-heading" style={{ display: "block" }}>{topic}</span><span className="t-caption t-muted" style={{ display: "block", marginBottom: 6 }}>{course} · {LAB_LABEL[scene.lab_type]}</span><Progress value={progress} /></span>
      <span className="btn btn--primary btn--sm">Continue</span>
    </Link>
  );
}

export function CurriculumRow({ title, href, items, empty }: { title: string; href?: string; items: (Curriculum & { courses?: number })[]; empty?: never }) {
  if (!items.length) return null;
  return (
    <section>
      <SectionHead title={title} href={href} />
      <div className="carousel hide-scroll">
        {items.map((c) => (
          <Link key={c.id} href={`/curriculum/${c.id}`} className="card card--link course-card card-flush">
            <div className="thumb"><Icon name="library" /></div>
            <div style={{ padding: 12 }}>
              <div className="list-title">{c.title}</div>
              <div className="list-sub">{[c.department, c.level ? `${c.level} level` : null].filter(Boolean).join(" · ") || (c.kind === "official" ? "Official" : c.kind === "community" ? "Community" : "Personal")}</div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function InstitutionRow({ title, items }: { title: string; items: { id: string; name: string }[] }) {
  if (!items.length) return null;
  return (
    <section>
      <SectionHead title={title} />
      <div className="carousel hide-scroll">
        {items.map((i) => <Link key={i.id} href={`/school/${i.id}`} className="card card--link center" style={{ width: 120 }}><span className="avatar" style={{ margin: "0 auto 8px" }}>{i.name.slice(0, 1)}</span><div className="list-title">{i.name}</div></Link>)}
      </div>
    </section>
  );
}

export function CommunityRow({ items }: { items: { id: string; name: string; topic: string | null }[] }) {
  if (!items.length) return null;
  return (
    <section>
      <SectionHead title="Communities" />
      <div className="chips">{items.map((c) => <Link key={c.id} href={`/community/${c.id}`} className="chip chip--outline">{c.name}</Link>)}</div>
    </section>
  );
}

export function ComponentSpotlight({ id, name, summary }: { id: string; name: string; summary: string }) {
  return (
    <section>
      <SectionHead title="Learn about this component" />
      <Link href={`/component/${id}`} className="banner"><span className="avatar" style={{ background: "var(--surface)" }}><Icon name="cube" /></span><span className="grow"><span className="t-heading" style={{ display: "block" }}>{name}</span><span className="t-body t-muted">{summary}</span></span><Icon name="chevronRight" /></Link>
    </section>
  );
}
