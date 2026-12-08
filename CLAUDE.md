# Sick Day Helper

Mobile web app (React 19 + TypeScript + Vite, Tailwind v4 + shadcn/ui) that guides parents of children with type 1
diabetes through sick days. See README.md for features, clinical sources and open questions for the clinician.

## Commands

```bash
npm test           # vitest: rules engine, share text, analytics helpers
npm run test:e2e   # Playwright on phone-sized system Chrome (builds + previews on :5174)
npm run build      # tsc -b && vite build → dist/
npm run lint       # oxlint
```

Run both test suites before committing. New behaviour gets a test (unit for logic in `src/lib`, e2e for UI).

## Secrets: 1Password service account

Secrets come from 1Password through a service account, never from chat or files in git.

- The token lives in `.env.local` (gitignored by `*.local`, mode 600) as `OP_SERVICE_ACCOUNT_TOKEN`
  (service account "min-ubuntu-desktop-2", item in the Employee vault of activationlabs.1password.com).
- Load it, then read secrets with `op read`, straight into the command that needs them:

  ```bash
  set -a; . ./.env.local; set +a
  CF=$(op read "op://Cloudflare/q73wbxykfjxxfdvunotuqa6nge/credential")   # Cloudflare API token
  curl -s -H "Authorization: Bearer $CF" https://api.cloudflare.com/client/v4/...
  unset CF
  ```

- Never print, echo, log or commit a secret value, and never paste one into a commit, PR, issue or chat.
- Vaults the service account can read: ActivationLabs, AWS infrastructure, Cloudflare, GCP infrastructure, iWORLD,
  JHP, Solomons.

## Hosting and DNS

- GitHub Pages from `activationlabs/sick-day-helper` (public), deployed by `.github/workflows/deploy.yml` on every
  push to `main`. Custom domain `sickday-beta.activationlabs.au` (`public/CNAME`).
- DNS: Cloudflare zone `activationlabs.au`. `sickday-beta` is a CNAME to `activationlabs.github.io`, **DNS only**
  (grey cloud) so GitHub can issue the HTTPS certificate.
- The same Cloudflare token is used by Terraform in `activationlabs/infra` for the iworld and matterbook records,
  tunnels and Access apps. Don't touch those records; change them through that repo.
- activationlabs.au itself is the company website. Never point the bare domain at this app.
- activationlabs.au email is Google Workspace (root MX → Google). Never enable Cloudflare Email Routing on the root
  domain; feedback email uses the `feedback.activationlabs.au` subdomain.

## Build-time settings (repo variables used by the deploy workflow)

- `POSTHOG_KEY` / `POSTHOG_HOST`: anonymous analytics and error tracking (off when unset).
- `DEMO_MODE=false`: makes "Call 000" really dial. Unset means the demo popup.
- `FEEDBACK_URL`: the feedback receiver. An Apps Script `/exec` URL (`feedback-apps-script/`, the current plan) or the
  Cloudflare Worker (`feedback-worker/`); see each README. Unset hides the Feedback tab.

## Clinical rules

- Dosing and actions come from the ADEA/NDSS sick day plans (`src/lib/engine.ts`, `src/lib/guidelines.ts`) and NDSS
  clinical guide v4.1.0 Appendix 3 for auto-mode pumps (`src/lib/pumps.ts`). Don't change clinical content without a
  source; list anything that needs the clinician's review in README.md.
- Analytics never send names, phone numbers, emails, notes or exact readings (bands only). An e2e test checks this.

## Demo artifact

A claude.ai artifact mirrors the app for sharing: slug `2f2f54c0-ed60-4729-bf82-bc25431846e2`. Republish from
`dist/` after `npm run build` (asset names change each build; remove the old hashed files). The artifact sandbox
blocks mailto/sms/tel links, downloads and service workers, so test those on the real site.
