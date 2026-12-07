# VividSim

Interactive 3D engineering learning platform: learners turn course topics into labs where they place parts, connect them, run simulations, break things and get help from an AI tutor.

Next.js 16 · React 19 · TypeScript · Three.js · Supabase (auth, Postgres, RLS) · Cloudflare R2 · Gemini (behind a provider interface) · simulation engines in Web Workers.

- **Set up and deploy:** `docs/SETUP.md`
- **Architecture and file ownership:** `docs/ARCHITECTURE.md`
- **Simulation model contract:** `docs/MODELS.md`
- **Component spec library:** `specs/`
- **Rename the platform:** `src/config/brand.ts` and SETUP part 9

```bash
npm install && cp .env.example .env.local && npm run dev
npx tsc --noEmit && npx vitest run
```
