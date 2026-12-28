# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **Noruj CMS**, please **do not** open a public GitHub issue with exploit details.

Instead, report it privately via **GitHub Security Advisories** on this repository (Security → Advisories → Report a vulnerability).

Include:
- A clear description of the issue and affected component (`apps/cms/`, `apps/website/`, `packages/ui/`, `packages/mcp/`, or `packages/create-noruj-cms/`).
- Steps to reproduce or a proof of concept.
- Potential impact and any suggested mitigation.

## Security Architecture Highlights

- **Owner-only CMS:** Better Auth session + `ALLOWED_EMAILS` allowlist re-verified on every request.
- **Tenant isolation:** Every CMS D1 query scopes data by `user_id`.
- **Zero-DB public website:** The public website (`apps/website/`) has no D1 or R2 bindings and reads only `/api/public/*` JSON over HTTP.
- **Strict CSP & headers:** Nonce-based CSP in `apps/cms/`, dynamic origin-scoped CSP in `apps/website/`, CSRF origin checks on mutations, and no untrusted `{@html}`.
- **Secrets:** Never commit `.env`, `.env.production`, `.dev.vars`, or local `.cloudflare/state` directories.
