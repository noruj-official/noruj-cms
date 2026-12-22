# Flow — program of work (queued instructions, in order)

This file records what was asked, in order, so the work survives long sessions. Nothing here has been deployed;
deploying stays a manual step by the owner (see DEPLOY.md).

## Standing rules

- Never deploy or touch anything remote on Cloudflare; the owner runs DEPLOY.md themselves.
- No AppFlowy branding, names, code or assets (AGPL; AppFlowy is a feature reference only).
- The desktop app is OUT OF SCOPE. Everything else AppFlowy offers is in scope.
- Every feature ships with real tests (API + browser, dark and light, phone/tablet/desktop) and a clean console.
- Secrets (API keys) live only in Cloudflare secrets / git-ignored files, never in the repo or the client bundle.
- The owner does not want to be asked for approvals during development; decisions are made, written down, and reported.

## Phases

1. **Feature agents (running):** editor blocks, sidebar tree (move/reorder/duplicate), page view (history, menu,
   outline, breadcrumbs), export/import/settings/cleanup. Then integrate and run the full suite incl. the
   production-build run (needs port 5173 free: ask the owner to stop their dev server).
2. **Organising review:** compare AppFlowy's editor/pages/organising features with Flow, list gaps, plan and build them.
3. **Complete review document:** what AppFlowy has, what Flow has, what was built, what is missing, what was and was
   not tested.
4. **Databases team:** AppFlowy vs Flow database features (field types, filters, sorts, grouping, row pages, calendar
   and other views, …): build everything missing, test, clean UI/UX.
5. **Platform program ("company" structure):** a CEO/master agent organises several teams of agents, each team owning
   an area (see below). Scope: every remaining AppFlowy *platform* feature except the desktop app, plus LLM support.
6. **Final verification and docs.**

## Phase 5 — company structure

- **CEO (master agent):** owns the roadmap, assigns file ownership so teams never edit the same files, resolves
  conflicts, integrates, and runs the full suite at the end. Teams report to the CEO; the CEO reports to the owner.
- **Teams (each with a lead + specialists + a reviewer/tester):**
  1. Research/Review — AppFlowy platform features vs Flow, ranked gap list.
  2. AI/LLM — provider configuration for **OpenRouter** (API key as a Worker secret, model list + chosen model) and
     **Cloudflare Workers AI** (the `AI` binding, model list); server-side proxy only (the browser never sees keys and
     CSP `connect-src 'self'` stays); streaming responses; per-user rate and size limits; prompt-injection-safe
     handling of page content; off by default until configured; features on top: ask/summarise/rewrite/continue in the
     editor, chat over the workspace. Tests use a mocked provider — no real network calls in tests.
  3. Platform/product — settings, shortcuts, themes, notifications, templates, sharing/publish (read-only public
     links with explicit opt-in), quick notes, mobile/tablet web UX, offline/PWA where it fits Workers.
  4. Design/UX — design system, responsive layouts, motion, accessibility audit, dark/light polish.
  5. QA/Security — end-to-end tests, tenant isolation, CSP, abuse cases, performance budget, final regression.
  6. DevEx/Docs — README/PLAN/DEPLOY, deploy checklist, migration safety.
- Every team ends with a written report; the CEO merges them into one review document.
