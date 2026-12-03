# Rootless Frontend: Deployment Guide

This guide explains how the React app is tested, built and deployed to
production, mirroring the backend's pipeline (see `backend/DEPLOYMENT.md`).

## How the pipeline works

| Event | What happens |
| --- | --- |
| Push to any branch, or a pull request | GitHub Actions installs dependencies, lints, runs Vitest, and does a production build (`vite build`). A PR from a branch in this repo is tested once, by its push; PRs from forks are tested on the pull request. |
| Pull request merged into `main` | The same checks run on `main`. If they pass, the `deploy` job triggers a Render deploy of that exact commit, then checks that the site is reachable again. |

Files involved:

- `.github/workflows/frontend.yml`: lint + test + build on every push and PR, deploys on `main`
- `render.yaml`: the Render Blueprint that defines the static site (build command, publish directory, the SPA rewrite rule React Router needs, and the public `VITE_API_BASE_URL`)

Render keeps the previous build serving traffic while the new one builds, so
a failed build does not take the live site down.

## One-time setup

### 1. Create the Render static site

**Option A — from the blueprint (recommended):** In Render, New > Blueprint,
point it at this repo. Render reads `render.yaml` at the repo root and
provisions the `team8-rootless-frontend` static site with the right root
directory, build command, publish directory, SPA rewrite rule, and
`VITE_API_BASE_URL` already set.

**Option B — manually,** if you'd rather not use the blueprint, create a new
Static Site with these settings:

| Setting | Value |
| --- | --- |
| Root Directory | `frontend` |
| Build Command | `npm ci && npm run build` |
| Publish Directory | `dist` |
| Auto-Deploy | **Off** (GitHub Actions deploys after the tests pass, same as the backend) |
| Redirect/Rewrite Rule | Source `/*` → Destination `/index.html`, type **Rewrite** (required — without this, refreshing any page but `/`, like `/dashboard` or `/visa-explorer`, 404s instead of loading the app) |

Environment variable (Render > Environment):

| Name | Value |
| --- | --- |
| `VITE_API_BASE_URL` | `https://team8-rootless.onrender.com` |

Either way, confirm `Auto-Deploy` ends up **Off** — GitHub Actions is what
triggers deploys here, the same split responsibility as the backend.

Then copy the service's **Deploy Hook** URL from its Settings page (treat it
like a password) and note the site's public URL (something like
`https://team8-rootless-frontend.onrender.com`).

### 2. GitHub

The backend already has a `production` environment (Settings > Environments)
with `RENDER_DEPLOY_HOOK_URL` and `PRODUCTION_URL`. Add the frontend's values
to that same environment rather than creating a new one:

| Type | Name | Value |
| --- | --- | --- |
| Environment secret | `FRONTEND_RENDER_DEPLOY_HOOK_URL` | The Deploy Hook URL from Render |
| Environment variable | `FRONTEND_URL` | The static site's URL, e.g. `https://team8-rootless-frontend.onrender.com` |

The deploy job checks that the secret is set before it triggers anything, so
a missing value fails fast with a clear message.

## Rolling back

Render's static sites keep every previous build. In the Render dashboard,
open the service > Events/Deploys, find the last good build, and click
**Rollback to this deploy** (or **Redeploy**). There's no GitHub Actions
rollback workflow for the frontend the way there is for the backend, since a
rewind here is just redeploying an older static build rather than restarting
a running server.
