# Offline Runner — Funky Minimalist Arcade

A zero-dependency, privacy-first HTML5 Canvas endless runner with instant character switching, 8-bit Web Audio sound effects, and a Supabase-backed Global Top 10 leaderboard.

## Features

- **Zero PII & Instant Switching:** Choose between **Shades Rex**, **Astro Cat**, **Neon Fox**, and **Chill Capy** at any time without resetting your alias or personal best.
- **Retro 8-Bit Audio:** Synthesized jump, 100-point milestone chime, and game-over effects via the Web Audio API.
- **Anti-Cheat Global Leaderboard:** Serverless endpoints (`GET /api/leaderboard`, `POST /api/submit-score`) with alias validation, profanity filtering, physics plausibility checks, rate-limiting headers, and graceful offline fallback.

---

## Production Setup (3 Steps)

### 1. Create the Supabase Leaderboard Table
1. Create a new project in [Supabase](https://supabase.com).
2. Open **SQL Editor** and run the contents of [`supabase/schema.sql`](supabase/schema.sql).
   - This creates `public.leaderboard` (`id`, `alias` unique, `animal`, `score` 1–99999, `updated_at`) with Row-Level Security enabled (public `SELECT`, writes restricted to `service_role`).

### 2. Configure Environment Variables
1. Copy `.env.example` to `.env.local` for local development (or fill in `.env.local`).
2. Add your Supabase credentials from **Project Settings → API**:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY` (keep secret — server-side only)

### 3. Deploy to Vercel
1. Push this repository to GitHub (or run `vercel --prod` from the project root).
2. In your Vercel project **Settings → Environment Variables**, add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
3. Deploy — `vercel.json` automatically routes `/api/leaderboard` and `/api/submit-score`.
