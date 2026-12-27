# AEO Snapshot

A small standalone web app: enter a company's website and get a report on how visible it is in AI answers
(ChatGPT, Gemini, Perplexity and Google AI Overviews), who wins the questions it loses, which pages the
assistants cite instead, and a ranked list of what to fix.

It runs on its own: a Next.js app on Vercel, a Supabase Postgres database, and a once-a-minute scheduler in
Supabase. No other service or person needs to be online.

## How an audit works

1. **New audit.** You enter the website, the buyers' country and, if you like, the main competitors.
2. **Draft (about a minute).** The app reads the home page and up to six key pages (pricing, product, about…),
   runs site checks (AI crawlers in `robots.txt`, `llms.txt`, sitemap, schema markup), and asks Claude to draft
   the brand name, five competitors, about 40 buyer questions and 20 Google searches.
3. **You check the draft.** Edit the name, competitors, questions and searches. The page shows the estimated cost.
4. **Run (10 to 30 minutes).** Each question goes to ChatGPT and Gemini (1 to 3 answers each, your choice) and to
   Perplexity (one answer: its API with web search), and each search is run on Google with AI Overviews.
   The answers come from the treg capture service, the same endpoints the AI Accountant dashboard uses.
5. **Report.** Named and linked rates per assistant with likely ranges, share of voice against competitors, a
   per-question table, the most-cited outside pages checked for the brand's name (listing and outreach targets),
   the brand's own pages that get cited, Google searches, site checks, and a top-10 action plan written by Claude
   from those findings only. Save as PDF from the browser, or copy a read-only share link.

## Setup (once, about 20 minutes)

You need: a GitHub account with this repository, a Vercel account, a Supabase account, a treg key and a Claude API key.

### 1. Database (Supabase)
1. Create a **new** Supabase project, so client audits are kept apart from any other data.
2. Open **SQL Editor**, paste all of [`db/schema.sql`](db/schema.sql) and run it. Everything is created in the schema `snap`.
3. Copy the connection string: **Project Settings → Database → Connection string → Transaction pooler** (port 6543),
   with the database password filled in. This is `DATABASE_URL`.

### 2. App (Vercel)
1. In Vercel, **Add New → Project → Import** this GitHub repository. Framework: Next.js (detected). No build settings to change.
2. Under **Environment Variables**, add the values from [`.env.example`](.env.example):

| Name | What it is |
|---|---|
| `DATABASE_URL` | the Supabase connection string from step 1 |
| `APP_PASSWORD` | the password for the app's sign-in page |
| `WORKER_SECRET` | any long random string; the scheduler sends it |
| `TREG_TOKEN` | the treg team key used for answer capture |
| `ANTHROPIC_API_KEY` | a Claude API key (console.anthropic.com → API keys) |
| `MONTHLY_CAP_USD` | optional, default 25: the app stops starting new captures past this monthly spend |
| `ANTHROPIC_MODEL` | optional, default `claude-opus-5-6` |

3. Deploy. Open the app, sign in with `APP_PASSWORD`. The home page lists any missing setting by name.

Never put these values in the repository or in a chat.

### 3. Scheduler (Supabase)
With the app deployed, run the commented block at the end of `db/schema.sql` in the Supabase SQL Editor, with your
app's address and `WORKER_SECRET` filled in. It calls `/api/worker` once a minute so audits finish while nobody
has the app open. (Without it, audits still progress while someone keeps the progress page open.)

## Costs

- **Answer capture:** the estimate uses these per-answer rates, from the AI Accountant dashboard's records:
  ChatGPT $0.002, Gemini $0.0024, Perplexity $0.00586, Google $0.002 (set `COST_*` to change them). A default
  audit (40 questions, 20 searches, 2 answers each) is about **$0.67**. Confirm the real figure against treg's
  billing after the first audit and adjust the rates.
- **Claude:** two calls per audit (the draft and the action plan), a few cents each on Claude Opus 5.6.
  Claude Opus 5.6 requires 30-day data retention on the Anthropic account. Server-side fallbacks are on: if the
  model declines a request, the API re-runs it on a fallback model in the same call.
- **Hosting:** Vercel and Supabase free tiers are enough at low volume. Functions here run up to 300 seconds;
  check that your Vercel plan allows that (Gemini captures can take up to 3 minutes each).

The monthly cap counts captured answers. When an audit would pass it, the app refuses to start it and says why.

## What the numbers mean

- **Named:** the answer mentions the brand name or one of its other spellings (whole words; names of three
  letters or fewer must match case). Check the brand name and spellings on the draft page: a generic name can
  over-count.
- **Linked:** the answer cites a page on the company's domain.
- **Share of voice:** answers that name each company, across all assistants, as a share of all such mentions.
- **Likely range:** a 95% Wilson interval. One snapshot with 2 answers per question is a rough picture; treat
  differences inside the ranges as noise.
- **Perplexity** is its API model (sonar, with web search), not a capture of the perplexity.ai app.

## Code map

| Path | What it does |
|---|---|
| `lib/site.js` | reads the website and runs the site checks |
| `lib/llm.js` | Claude calls: draft the audit, write the action plan (structured output) |
| `lib/capture.js` | treg calls for the four assistants and parsing of answers and sources |
| `lib/jobs.js` | the capture queue, retries, spending cap, and starting the report |
| `lib/analyze.js` | turns answers into scores, gaps and the report |
| `components/Report.js` | the report page (also used for share links) |
| `app/api/worker` | one worker run; called by the scheduler or the progress page |
| `db/schema.sql` | tables, the monthly-spend view and the scheduler snippet |

## Privacy

Every page except the share links needs the password. Share links are long random addresses that show one
finished report. All pages send `noindex`. Reports name other companies, so share links only with the client.
