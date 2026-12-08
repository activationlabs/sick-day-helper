# Feedback Worker (`sickday-feedback`)

Receives feedback from the app's **Feedback** bookmark (note, optional category, optional screenshot, optional reply
email) and:

1. keeps it in KV (`sickday-feedback`) for 90 days, so nothing is lost if email fails, and
2. emails it to the team (`FEEDBACK_TO`, a Worker secret) from `FEEDBACK_FROM`, with the screenshot inline.

Rate limited to 5 per minute per IP; browsers can only call it from the app's origin (and localhost).
Free on the Workers free plan (100k requests/day for the whole account).

## One-time setup

activationlabs.au mail is Google Workspace (root MX → Google). **Don't enable Email Routing on the root domain**:
it would replace those MX records. Email goes out from the `feedback.activationlabs.au` subdomain only.

1. Cloudflare API token (1Password, Cloudflare vault) with: Account › Workers Scripts Edit, Workers KV Storage Edit,
   Email Routing Addresses Edit; Zone activationlabs.au › Workers Routes Edit, DNS Edit, Email Routing Rules Edit,
   Zone Settings Edit.
2. Dashboard › Email › Email Routing › Destination addresses: add the team inbox and click the link Cloudflare emails.
3. Dashboard › Email Sending (or Email Routing › Settings › Subdomains): onboard `feedback.activationlabs.au`.
   Check afterwards that `dig MX activationlabs.au` still shows Google.
4. `npx wrangler kv namespace create sickday-feedback` → put the id in `wrangler.toml`.
   `npx wrangler secret put FEEDBACK_TO` (the team inbox; kept out of git because the repo is public).
5. `npm run deploy` (with `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` from 1Password, see the root CLAUDE.md).
6. GitHub repo variable `FEEDBACK_URL=https://sickday-feedback.activationlabs.au`, then redeploy the app. Until
   it's set the bookmark stays hidden.

Read stored feedback: `npx wrangler kv key list --binding FEEDBACK --remote`, then
`npx wrangler kv key get --binding FEEDBACK --remote "<key>"`.

Unit tests (`src/mail.test.ts`) run with the app's `npm test`.
