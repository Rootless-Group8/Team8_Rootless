# Rootless

**New country, same you.**

Rootless is a web app that helps US and Canadian travelers figure out visas, plan a move abroad, and stay on top of the paperwork once they've decided to go — tourist and student visa lookups, a personalized checklist with deadlines, cost-of-living and affordability estimates, country relocation guides, and document storage, all backed by researched, sourced, and dated visa data rather than an AI guess.

Built for Syracuse University's CIS 454 Capstone (Team 8).

---

## Table of contents

- [What it does](#what-it-does)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Running tests](#running-tests)
- [Data pipeline &amp; seeding](#data-pipeline--seeding)
- [Deployment](#deployment)
- [Team](#team)
- [Sprint schedule](#sprint-schedule)
- [More docs](#more-docs)

## What it does

| Feature | What it covers |
|---|---|
| **Visa Explorer** | Tourist entry rules for all 192 destinations, and student visa programs for 10 countries — both for US and Canadian passports, each answer dated and sourced |
| **Visa Comparison** | Compare visa requirements across destinations side by side |
| **Checklist** | A personalized document/task checklist with calculated due dates, generated from real visa rules — not freeform AI text |
| **Cost of Living &amp; Affordability Calculator** | Monthly cost estimates (housing, groceries, transport, utilities, dining out) by destination, checked against a budget |
| **Relocation Guides** | Housing, healthcare, banking, and transport guidance for 10 destination countries |
| **Visa Life Planner** | Flags life events (new job, move) that could affect a visa |
| **Documents** | Upload and track passport/visa document scans with expiration dates |
| **Community Tips** | Crowdsourced relocation tips from other users |
| **Notifications &amp; reminders** | Deadline reminders surfaced in-app, scheduled server-side |

## Tech stack

- **Frontend:** React 19 + Vite, React Router, plain CSS — deployed as a static site
- **Backend:** Node.js / Express REST API (14 routes), Firebase Admin SDK — deployed on Render
- **Data:** Firebase Realtime Database (visa/cost-of-living/guide data), Firestore (user data), Firebase Storage (documents), Firebase Auth (login)
- **Data pipeline:** a Python scraper (`backend/visa_pipeline/`) that builds visa requirement data from Wikipedia + the open [passport-index-dataset](https://github.com/ilyankou/passport-index-dataset), bootstrapping full 192-country coverage without a paid API; a separate Node scraper (`backend/scraper/`) that checks official government sources daily and logs changes
- **Testing:** Jest + Supertest (backend), Vitest + React Testing Library (frontend) — 570+ tests across both
- **CI/CD:** GitHub Actions — tests run on every push, a passing push to `main` auto-deploys to Render with a health check and automatic rollback on failure

## Project structure

```
Team8_Rootless/
├── frontend/                 React + Vite app
│   ├── src/
│   │   ├── pages/            one file per route (HomePage, VisaExplorerPage, DashboardPage, …)
│   │   ├── components/       shared UI (Toggle, Select, ProgressBar, icons, …)
│   │   ├── auth/              login, auth errors, useAuth hook
│   │   ├── dashboard/         dashboard-specific hooks (checklist progress, document alerts)
│   │   ├── settings/          notification preference hooks
│   │   ├── lib/               apiClient.js — the one place that knows the backend's base URL and auth header format
│   │   └── firebase/          Firebase client config
│   └── package.json
├── backend/                  Express REST API
│   ├── src/
│   │   ├── routes/            one file per resource, mounted under /api/*
│   │   ├── services/          business logic + one Error subclass per service (ChecklistError, DocumentError, …)
│   │   ├── middleware/         auth middleware (verifies the Firebase ID token on every request)
│   │   ├── jobs/               reminderScheduler — the deadline-reminder cron
│   │   └── config/             Firebase Admin initialization
│   ├── seed/                  Python seed scripts for relocation guides, cost of living, visa programs
│   ├── scraper/               Node.js daily visa-change scraper (checks official gov sites, logs diffs)
│   ├── visa_pipeline/         Python pipeline that builds the 192-destination visa requirements dataset
│   └── package.json
├── assignments/               individual coursework artifacts (adapter pattern exercises, etc.)
├── docs/                      supporting documents
├── CONTRIBUTING.md            coding standards, branching, PR rules
├── ARCHITECTURE_NOTES.md      known issues, recent fixes, and why
└── SETUP_AND_VERIFICATION.md  step-by-step first-time setup
```

## Getting started

You'll need Node.js 18+ and a Firebase project (Auth, Firestore, Realtime Database, and Storage enabled). For the full first-time setup — including creating Firebase credentials — see **`SETUP_AND_VERIFICATION.md`**; the short version:

```bash
# clone
git clone https://github.com/Rootless-Group8/Team8_Rootless.git
cd Team8_Rootless

# backend
cd backend
npm install
cp .env.example .env        # fill in your Firebase service account + DB URL
npm start                   # runs on http://localhost:5050

# frontend (new terminal)
cd frontend
npm install
cp .env.example .env         # fill in your Firebase web config + VITE_API_BASE_URL
npm run dev                  # runs on http://localhost:5173
```

## Environment variables

**`backend/.env`**

| Variable | Purpose |
|---|---|
| `PORT` | port the Express server listens on (defaults to 5050) |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | the Firebase service-account key, as one JSON string (recommended for hosts/CI) |
| `FIREBASE_SERVICE_ACCOUNT_PATH` | alternative to the above for local dev — a path to the downloaded key file (must stay out of git) |
| `FIREBASE_STORAGE_BUCKET` | your Storage bucket, e.g. `your-project.firebasestorage.app` |
| `FIREBASE_DATABASE_URL` | your Realtime Database URL |

**`frontend/.env`**

| Variable | Purpose |
|---|---|
| `VITE_FIREBASE_API_KEY` / `_AUTH_DOMAIN` / `_PROJECT_ID` / `_STORAGE_BUCKET` / `_MESSAGING_SENDER_ID` / `_APP_ID` / `_DATABASE_URL` | standard Firebase web SDK config, from Firebase Console → Project Settings |
| `VITE_API_BASE_URL` | base URL of the backend API (e.g. `http://localhost:5050` locally, your Render URL in production) |

Never commit a real `.env` or a service account key — both are already in `.gitignore`.

## Running tests

```bash
# backend — Jest + Supertest
cd backend && npm test

# frontend — Vitest + React Testing Library
cd frontend && npm test
```

Both suites run automatically in CI on every push; see the coding standards and testing conventions in `CONTRIBUTING.md`.

## Data pipeline &amp; seeding

Visa, cost-of-living, and relocation-guide data already lives in the shared dev Firebase instance — you generally don't need to re-run these. If you do need to refresh or extend it:

- `backend/visa_pipeline/` — rebuilds the visa requirements dataset (193 × 192 country pairs) from Wikipedia + passport-index-dataset. See its own `README.md`.
- `backend/scraper/` — the daily Node scraper that checks official government sites and logs changes. See its own `README.md`.
- `backend/seed/` — Python scripts (`seed_relocation_guides.py`, `seed_cost_of_living.py`, `seed_visa_programs.py`) that load JSON data into the Realtime Database, each requiring and writing a `lastVerifiedAt` field so the UI can show "Verified &lt;date&gt;" with a source link.

## Deployment

- **Backend** deploys to Render automatically from `main` via GitHub Actions (`.github/workflows/backend.yml`): tests run on every push, a passing push to `main` deploys, a health check confirms the new version is up, and a failed health check triggers `.github/workflows/backend-rollback.yml` to roll back automatically. Live at `https://team8-rootless.onrender.com`.
- **Frontend** is a Render static site, deployed the same way via GitHub Actions (`.github/workflows/frontend.yml`): lint + Vitest + a production build run on every push, and a passing push to `main` triggers the Render deploy. The static site itself (build command, publish directory, the SPA rewrite rule React Router needs) is defined in `render.yaml`. See `frontend/DEPLOYMENT.md` for one-time setup.

## Team

- Adhishree Viti
- Aramata Trawalley
- Bridgette Lynch
- Danielle Lawton

## Sprint schedule

| Sprint | Dates |
|---|---|
| 1 | 9/8/2026 – 9/10/2026 |
| 2 | 9/15/2026 – 9/17/2026 |
| 3 | 9/22/2026 – 9/24/2026 |
| 4 | 9/29/2026 – 10/1/2026 |
| 5 | 10/6/2026 – 10/8/2026 |
| 6 | 10/13/2026 – 10/15/2026 |
| 7 | 10/20/2026 – 10/22/2026 |
| 8 | 10/27/2026 – 10/29/2026 |
| 9 | 11/3/2026 – 11/5/2026 |
| 10 | 11/10/2026 – 11/12/2026 |
| 11 | 11/17/2026 – 11/19/2026 |
| 12 | 12/1/2026 – 12/3/2026 |

**Midterm Presentations:** 10/15/2026 – 10/20/2026
**Release Demonstrations:** 12/5/2026

## More docs

- **New to the project, or setting it up on a new machine?** → `SETUP_AND_VERIFICATION.md`
- **Contributing code?** → `CONTRIBUTING.md` for coding standards, branching, and PR rules
- **Wondering why something that should work doesn't, or what's been fixed/flagged recently?** → `ARCHITECTURE_NOTES.md`
