# Setup guide: from empty folder to a public platform

This guide takes the code in this folder to a live site that students can use. It assumes no prior experience with Supabase, Cloudflare or Vercel. Allow about 90 minutes the first time.

Everything is **empty on purpose**. There are no courses, curriculums, users or components until you add them (Part 6 covers the component library).

The platform is named VividSim. Part 9 lists every place the name appears, in case you ever change it.

---

## 0. What you need

| Account | Used for | Cost |
|---|---|---|
| GitHub | Holds the code so Vercel can deploy it | Free |
| Supabase | Sign-in, database, row-level security | Free tier to start |
| Cloudflare (R2) | Stores uploaded syllabus files | Free tier (10 GB) but needs a card on file |
| Google AI Studio | Gemini API key for the tutor | Free tier, with limits (see Part 4) |
| Google Cloud | "Sign in with Google" | Free |
| Vercel | Hosts the website | Free "Hobby" tier is for non-commercial use; see Part 7 |

On your computer: Node.js 20 or newer (22 recommended) and git.

## 1. Run it locally first

```bash
cd vividsim
npm install
cp .env.example .env.local      # you will fill this in below
npm run dev                     # http://localhost:3000
```

Checks you can run at any time:

```bash
npx tsc --noEmit    # type check
npx vitest run      # 118 tests: engines, validators, AI guards, spec library
npm run build       # production build
```

`/api/health` tells you which services are configured (true/false, never secrets).

## 2. Supabase (accounts and database)

1. Create a project at supabase.com. Pick the region closest to your students. Save the database password.
2. **Run the schema.** Open **SQL Editor → New query**, paste the whole of `supabase/migrations/0001_schema.sql`, and run it. It should finish with "Success". It creates every table, the security rules (row-level security), the staff and reviewer functions, and the trigger that creates a profile when someone signs up. Run it only once on a fresh project.
3. **Copy your keys.** Project Settings → API:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon` public key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` key → `SUPABASE_SERVICE_ROLE_KEY` (secret. Never put it in client code or commit it.)
4. **Auth settings** (Authentication → Sign In / Providers):
   - Email: enabled. Keep **Confirm email** on for a public site.
   - Authentication → URL Configuration:
     - **Site URL**: your live address (for now `http://localhost:3000`; change after Part 7).
     - **Redirect URLs**: add `http://localhost:3000/auth/callback` and, later, `https://YOUR-DOMAIN/auth/callback` and `https://YOUR-PROJECT.vercel.app/auth/callback`.
5. **Email delivery.** Supabase's built-in email sender is limited to a few emails an hour. Before launch, set up your own SMTP (Authentication → Emails → SMTP Settings) with a provider such as Resend, Brevo or Mailgun, otherwise sign-up confirmation emails will stop arriving.
6. **Email templates** (Authentication → Emails): edit the confirm, reset and magic-link templates so they use your platform's name.

### Google sign-in

1. Go to console.cloud.google.com, create a project, then **APIs & Services → OAuth consent screen**. Set the app name to your platform's name, add your support email, and add your domain under authorised domains.
2. **Credentials → Create credentials → OAuth client ID → Web application.**
   - Authorised redirect URI: copy it from Supabase (Authentication → Providers → Google shows `https://YOUR-PROJECT.supabase.co/auth/v1/callback`).
3. Paste the Google client ID and secret into Supabase's Google provider and enable it.
4. While the consent screen is in "Testing" only listed test users can sign in. Click **Publish app** before launch.

### Make yourself the first staff user

Staff cannot be created from the app. The first one is promoted by SQL:

1. Sign up in the running app with the account you want to be staff.
2. In Supabase SQL Editor run (use your email):

```sql
update profiles set roles = array['staff']
where id = (select id from auth.users where email = 'you@example.com');
```

3. Refresh the app. A **Staff dashboard** button appears on your Profile page, leading to `/admin`.

After that, you can give other people roles from **Admin → Users and roles**: `reviewer` (can only use the review queue), `moderator` (reports, suspensions), `staff` (everything, including changing roles).

## 3. Cloudflare R2 (file storage)

Used for uploaded syllabi (PDF or Word) that the AI turns into course outlines. Uploads go through the server, so the bucket can stay **private**.

1. Cloudflare dashboard → R2 → **Create bucket** (any name).
2. R2 → **Manage R2 API Tokens → Create API token**, permission **Object Read & Write**, limited to that bucket. Copy the Access Key ID and Secret.
3. Your **Account ID** is shown on the R2 overview page.
4. Fill in `.env.local`:

```
R2_ACCOUNT_ID=...
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_BUCKET=your-bucket-name
NEXT_PUBLIC_R2_PUBLIC_URL=      # leave empty unless you enable a public bucket domain
```

Uploads are limited to **4 MB** because Vercel caps request bodies at 4.5 MB. Learners can paste text instead for longer documents. If R2 is not configured, the upload option says so and pasting still works.

## 4. Gemini (the AI tutor, component generator and syllabus reader)

1. aistudio.google.com → **Get API key** → create a key. Put it in `GEMINI_API_KEY`.
2. `GEMINI_MODEL` defaults to `gemini-2.5-flash`. You can change it when a newer model is available.
3. `AI_PROVIDER=gemini` (use `mock` to test without a key. Replies are canned).

**Free tier caveats, read before launch.**
- Free-tier requests are rate limited (per minute and per day), and Google may use free-tier content to improve its products. Students' questions are sent without their name, email or school, but the lab context is sent.
- The free tier is fine for development and a small pilot. **Move to a paid key before real classes** so limits do not stop a whole class mid-lab and so your data terms are those of the paid service.
- Per-learner daily caps protect your quota: `AI_DAILY_LIMIT_TUTOR` (60), `AI_DAILY_LIMIT_GENERATE` (15), `AI_DAILY_LIMIT_PARSE` (5). Raise them when you have the budget.
- The AI sits behind a provider interface (`src/lib/ai/provider.ts`). Switching to another model provider means writing one more file next to `gemini.ts`.

## 5. Environment variables

`.env.local` (local) and Vercel's Environment Variables (live) use the same names:

| Variable | Required | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | from Part 2 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | from Part 2 |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | secret |
| `NEXT_PUBLIC_SITE_URL` | yes | `http://localhost:3000` locally, your real address live |
| `AI_PROVIDER` | yes | `gemini` or `mock` |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | for AI | |
| `AI_DAILY_LIMIT_TUTOR / GENERATE / PARSE` | optional | per learner per day |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | for uploads | |
| `NEXT_PUBLIC_R2_PUBLIC_URL` | optional | only if you serve files publicly |

Variables starting `NEXT_PUBLIC_` are visible to the browser. Do not put secrets in them.

## 6. Add the component library (this is what students place in labs)

The folder `specs/` holds 47 ready-made component and instrument specs (resistors, LEDs, batteries, gears, motors, supports, loads, meters and more). They are data files, not code.

1. Sign in as staff and open **Admin → Component library**.
2. Under **Import specs**, select files from `specs/electronics`, `specs/structural` and `specs/mechanical` (you can select all files in a folder at once).
3. Each file is validated and added as **Verified**. A list shows OK or the reason for any failure. Re-importing a file updates it.

Learners then see these parts in every lab. They can also generate their own components with AI (these start Unverified, and can be submitted to your review queue).

To change a spec, edit `scripts/build-specs.mjs`, run `node scripts/build-specs.mjs`, then `npx vitest run scripts` to validate, and re-import. More detail in `specs/README.md`.

## 7. Deploy to Vercel

1. Push the folder to a new **private** GitHub repository (the `.gitignore` already excludes `.env*` and `node_modules`).
2. vercel.com → **Add New → Project** → import the repository. Framework is detected as Next.js.
3. Add every variable from Part 5 under **Environment Variables** (Production, and Preview if you use previews). Set `NEXT_PUBLIC_SITE_URL` to the Vercel address first, for example `https://your-project.vercel.app`.
4. Deploy. When it finishes open `https://your-project.vercel.app/api/health`. Every value should be `true`.
5. Go back to Supabase → Authentication → URL Configuration and set **Site URL** and **Redirect URLs** to the Vercel address, then test sign-up, email confirmation and Google sign-in.

**Plan note.** Vercel's free Hobby plan is for personal, non-commercial projects. A platform used by a school or charging anyone belongs on the Pro plan. Function time limits matter for AI calls; the AI routes ask for up to 60 seconds.

If Vercel gives you trouble, the app is a standard Next.js app and runs anywhere that runs Node 20+ (`npm run build && npm start`).

### Custom domain

Vercel → Project → Settings → Domains → add your domain and follow the DNS instructions. Then update `NEXT_PUBLIC_SITE_URL`, Supabase Site URL and Redirect URLs, and the Google OAuth consent screen's authorised domain. Redeploy after changing environment variables.

## 8. Before you invite students (go-public checklist)

- [ ] `/api/health` shows everything `true`.
- [ ] Schema ran without errors and you are staff (Part 2).
- [ ] Component library imported (Part 6). Open a lab and place a part.
- [ ] Custom SMTP set up and a sign-up email arrives within a minute.
- [ ] Google OAuth consent screen is published.
- [ ] Gemini is on a paid key, or you accept the free limits.
- [ ] Platform name changed everywhere (Part 9).
- [ ] **Legal pages:** `/legal/terms` and `/legal/privacy` are templates. Have a lawyer review them. Fill in your organisation's legal name, address and contact. They are written with Nigeria's data protection law (NDPA) in mind, but they are not legal advice.
- [ ] Set `supportEmail` in `src/config/brand.ts` to a real inbox: data export and deletion requests from Settings go there.
- [ ] If you will have under-18 learners, get advice on consent requirements before launch.
- [ ] Add a school: **Admin → Schools**.
- [ ] Try the whole path on a phone: sign up, onboarding, start a lab, place parts, wire them, run, ask the tutor, and finish a lab.
- [ ] Supabase: turn on daily backups (Pro plan) or schedule your own export.
- [ ] Decide who reviews content. Give the `reviewer` role to those people.

## 9. Rename the platform

The name lives in one config file. Change these:

| Where | What to change |
|---|---|
| `src/config/brand.ts` | `name`, `tagline`, `shortDescription`, `supportEmail`, `institutionPlaceholder`. All page titles, headers, the landing page, auth screens, legal pages and the browser tab pick this up. |
| `package.json` and `package-lock.json` | the `"name"` field (lower-case, no spaces) |
| `README.md`, `docs/*.md`, `specs/README.md` | titles and mentions |
| `supabase/migrations/0001_schema.sql` | first-line comment only (cosmetic) |
| Supabase → Authentication → Emails | template wording and the **sender name** in SMTP settings |
| Google Cloud → OAuth consent screen | App name (shown on the "Sign in with Google" screen) |
| Vercel | project name and domain (Settings → Domains) |
| `NEXT_PUBLIC_SITE_URL`, Supabase Site URL, Redirect URLs | new domain |
| Cloudflare R2 | the bucket name is internal. It can stay. |
| `public/` | add your logo and favicon files (the app ships without any). Put `favicon.ico` in `src/app/` or `public/`. |
| Legal pages | the operator's legal name in the templates, if different from the platform name |

Search the code for the old name to be sure: `grep -ri "vividsim" . --exclude-dir=node_modules --exclude-dir=.next`.

## 10. Running it day to day (staff)

- **Review queue** (`/admin/review`): components submitted for verification show with a 3D preview, the automated checks and the model parameters. Verify, request changes, or reject with a note. The author is notified. Curriculums shared with a school or the public wait here too and are published on approval.
- **Reports** (`/admin/reports`): anything a user reports. Remove content (with a reason the owner sees) or dismiss.
- **Users and roles**: search, assign roles, suspend or reinstate.
- **Schools**: add schools so learners can choose them and school curriculums can be attached.
- **Component library**: import or update platform parts.
- **Audit log**: every role change, suspension and removal.
- **Overview**: counts, and a button that promotes widely used community components.

## 11. Known limits (be honest with yourself about these)

- **Built without live services.** This code was written, type checked, unit tested (118 tests including the simulation engines) and built in a sandbox with no Supabase, R2 or Gemini account. The lab (3D scene, placing parts, selecting, editing values) was opened in a headless browser and works. **Not yet exercised against real accounts:** sign-up and sign-in, row-level-security behaviour end to end, uploads to R2, real Gemini replies, and Google sign-in. Expect to fix small integration issues in the first test session. Run through the checklist in Part 8 and send me whatever fails.
- **Phones.** The lab is mobile-first, but 3D performance and touch precision for wiring on real phones has not been tested on real devices. Test on a mid-range Android phone first.
- **Simulation scope.** Electronics is a lumped, linear/near-linear circuit solver (resistors, capacitors, inductors, diodes, LEDs, sources). It has no transistors or ICs yet. Structural is 2D frames and trusses (static). Mechanical is gear/belt trains, spring-mass and crank-slider. Medical is shown as "coming later".
- **Structural members and wires** are connections, not parts. They have default section properties edited in the inspector.
- **Free-tier AI** may be slow or limited at class-size load (Part 4).
- **Single language (English)** and **web only** for now.
- **No school-specific sign-in.** Learners use email and password or Google, and pick their school during onboarding.
- **Legal text is a template.**

## 12. Troubleshooting

| Symptom | Likely cause |
|---|---|
| Sign-up works but no email arrives | Supabase's default mailer limit. Set up SMTP (Part 2). |
| After Google sign-in you land on an error | Redirect URL missing in Supabase or Google (Parts 2 and 7). |
| Redirect loop to `/login` | `NEXT_PUBLIC_SUPABASE_*` missing or wrong in Vercel. Redeploy after fixing. |
| Parts panel shows empty or "Couldn't load parts" | Components not imported (Part 6) or the schema did not finish. |
| "Staff dashboard" button missing | The `update profiles ... roles` query matched no row. Check the email. |
| AI replies "limit reached" | Per-learner daily cap (Part 4). Raise the variable. |
| AI errors for everyone | Gemini key wrong or free quota exhausted. Check `/api/health`, then AI Studio. |
| Upload says storage isn't set up | R2 variables missing (Part 3). |
| Build fails on Vercel with type errors | Run `npx tsc --noEmit` locally and fix. Make sure Node 20+. |
