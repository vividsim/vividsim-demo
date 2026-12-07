# Architecture and file ownership

Next.js 16 (App Router, React 19, TypeScript strict), Three.js, Supabase (auth + Postgres + RLS), Cloudflare R2, Gemini (behind a provider interface), simulation engines in Web Workers.

Product design: `/home/claude/Platform_Design_Document.pdf` (text at `/tmp/pdd.txt` if it still exists; otherwise `pdftotext -layout`).
Platform name comes ONLY from `src/config/brand.ts` (`BRAND.name`). Never hardcode the name in UI text, metadata or emails.
There is NO dummy data anywhere: every list has a real empty state (`Empty` in `src/components/ui.tsx`).

## Already written (shared contracts: read, do not change without a strong reason)
- `src/lab/types.ts`   Scene, Part, Connection, Command, Engine interface, Snapshot, goals/steps/readings.
- `src/lab/specSchema.ts`  ComponentSpec (zod) = what the AI generates, what the DB stores, what Three.js builds.
- `src/lab/validator.ts`   validateSpec() (schema + geometry + behaviour checks + safe repairs). SUPPORTED_MODELS per lab type.
- `src/lab/commands.ts`    pure undo/redo command logic. `src/lab/goals.ts` goal/step evaluation from state.
- `src/lab/store.ts`       zustand lab store (scene, history, selection, panels, readings, goals, insights, save state).
- `src/engines/*`          electronics / structural / mechanical engines + worker (`src/engines/worker.ts`, messages in `types.ts`). Contract: `docs/MODELS.md`.
- `src/lib/types.ts`       DB row types. `src/lib/auth.ts` server auth/role helpers. `src/lib/supabase/{client,server}.ts`.
- `src/middleware.ts`      session refresh + auth redirect. `src/components/{Icon,ui,Toast}.tsx`. `src/styles/globals.css` (design tokens + shared classes; add new classes at the END of the file under a clearly marked section for your area, never edit existing rules).
- `supabase/migrations/0001_schema.sql` full schema + RLS + staff/reviewer RPC functions (`review_component`, `review_curriculum`, `staff_remove_content`, `staff_set_roles`, `staff_set_suspended`, `bump_ai_usage`, `curriculum_usage`).

## Workstreams and the files each owns
| Area | Owns |
|---|---|
| 3D layer | `src/lab/three/**` (spec -> THREE builders, Stage, overlays, interaction, SpecPreview) |
| Lab shell UI | `src/components/lab/**`, `src/lab/runtime/**` (worker bridge, autosave), `src/app/lab/**`, `src/app/demo/**` |
| AI + server | `src/lib/ai/**`, `src/app/api/**`, `src/lib/r2.ts`, `src/lib/aiClient.ts` |
| App screens | `src/app/(app)/**`, `src/app/(auth)/**`, `src/app/page.tsx`, `src/app/legal/**`, `src/components/app/**` |
| Staff admin | `src/app/admin/**`, `src/components/admin/**` |
| Specs + guide | `specs/**`, `scripts/**`, `docs/SETUP.md` |

## Cross-area interfaces (agreed names, so areas can be built in parallel)
- `src/lab/three/SpecPreview.tsx`: `export default function SpecPreview(props: { spec: ComponentSpecT; exploded?: number; height?: number; autoRotate?: boolean; showPins?: boolean })` client component; renders one spec on a dark stage (used by the learn sheet, generate sheet, reviewer queue, admin).
- `src/lab/three/Stage.tsx`: `export default function Stage()` client component; fills its parent; reads/writes `useLab` from `src/lab/store.ts` (scene, specs, selection, tool, view, overlays, snapshot, highlights, placing). Never imports React UI from `components/lab`.
- `src/lab/runtime/useLabRuntime.ts`: `export function useLabRuntime(): { play(): void; pause(): void; stop(): void; step(): void; probe(requests: ProbeRequest[]): Promise<Record<string, number>> }` owns the simulation Worker, autosave (local first, then Supabase) and writes `run/snapshot/fault/recentEvents/simTime` to the store via `setSim`.
- `src/lib/aiClient.ts`: browser helpers that call the server routes (see AI area brief): `askTutor`, `generateComponent`, `parseCurriculum`, `requestInsight`, plus `uploadFile`.
- Server routes (all POST JSON unless noted, all require a session, all rate limited through `bump_ai_usage`):
  `/api/ai/tutor`, `/api/ai/generate`, `/api/ai/parse-curriculum`, `/api/ai/insight`, `/api/upload` (multipart -> R2, returns `{ assetId, key, url }`), `/api/lab-report` (GET ?scene=<id> -> PDF is built client side; this route is not needed).
- Component library helpers (`src/lib/components.ts`, owned by AI area): `fetchComponents(labType, {kind?, q?})`, `fetchComponentBySlugOrId(id)`, `submitForReview(id)` using the browser Supabase client; returns `ComponentRow[]`.
- Learning content helpers (`src/lib/content.ts`, owned by App screens area): `loadTopicForLab(topicId)` returns `{ course, topic, template }` for the lab page.
- Routes: `/` landing, `/login`, `/signup`, `/auth/callback`, `/onboarding`, `/home`, `/lab` (launch pad), `/lab/[sceneId]` (the lab), `/demo` (no-account sandbox), `/library`, `/library/new` (curriculum creation), `/profile`, `/search`, `/notifications`, `/curriculum/[id]`, `/course/[id]`, `/topic/[id]` (brief), `/component/[id]` (learn page), `/school/[id]`, `/tutor/[id]`, `/community/[id]`, `/settings`, `/legal/terms`, `/legal/privacy`, `/suspended`, `/admin/**`.
