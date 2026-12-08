# Sick Day Helper (Type 1 diabetes) – prototype

A free, mobile-first web app for parents of children with type 1 diabetes. When a child is sick, the app:

1. Screens for **danger signs** first (→ call 000).
2. Takes **glucose + ketones** (blood mmol/L or urine strip).
3. Works out **extra insulin as % of total daily dose (TDD)**, in units, rounded down, capped at 15 u.
4. Shows **where they are on the sick day flowchart** (chosen path highlighted).
5. Gives pump-specific or injection-specific actions, including **auto-mode steps per pump** (780G SmartGuard,
   t:slim X2 / Mobi Control-IQ, Omnipod 5 Automated Mode, YpsoPump CamAPS FX) from NDSS clinical guide v4.1.0
   Appendix 3 (`src/lib/pumps.ts`).
6. Shows a **next-check timer** with a calendar alarm (“Remind me”: .ics or Google Calendar).
7. Sends the log to a carer by **email** (Gmail app / Gmail web, or the phone's mail app): the whole record of the last 7 days, oldest check first, with a summary and how to read it, with optional saved recipients.
8. Installs to the home screen and **works offline** (manifest + `public/sw.js`).
9. **Updates itself**: when the app comes back to the screen (and every 30 min) it checks for a newer deploy and refreshes, or asks with “Refresh now” if a check is half entered (`src/lib/update.ts`).
10. **Feedback** tab on the right edge (drag to move): captures the screen, takes a note, and emails it to the team through a Google Apps Script web app (`feedback-apps-script/`) or the Cloudflare Worker (`feedback-worker/`). Hidden until `FEEDBACK_URL` is set.

Personal and health data stay on the device (localStorage). No backend, no accounts. Anonymous usage events only (below).

Stack: React 19 + TypeScript + Vite, Tailwind CSS v4 + shadcn/ui (Radix, Nova preset), lucide icons.
“Call 000” shows a demo dialog unless the build sets `VITE_DEMO_MODE=false` (repo variable `DEMO_MODE` in the deploy
workflow); then it is a real `tel:000` link.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # rules engine unit tests (vitest)
npm run test:e2e   # 64 end-to-end tests on a phone-sized Chrome (Playwright, uses installed Chrome)
npm run build      # static site in dist/, deployable to any static host
```

## Usage analytics

Anonymous events go to PostHog (`src/lib/analytics.ts`, plain capture API: no SDK, autocapture or session replay).
They are off unless `VITE_POSTHOG_KEY` is set at build time. The deploy workflow reads the repo variables
`POSTHOG_KEY` and optionally `POSTHOG_HOST` (default `https://us.i.posthog.com`).

- Events: `app_opened`, `consent_accepted`, `tab_viewed`, `setup_saved`, `check_result`, `check_saved`,
  `log_shared`, `call_000_tapped`, `team_call_tapped`, `analytics_opt_out`.
- They carry bands and outcomes (severity, glucose band, ketone band, pump model), never names, phone numbers,
  notes or exact readings. An e2e test checks this.
- A random device id identifies a device, and users can switch it off in Setup.

## Clinical source

Rules follow the **ADEA “My diabetes sick day action plan – Type 1 diabetes”** (insulin pump therapy 000844-NDSS and
multiple daily injections 000846-NDSS, **v2.1.1, January 2026**), linked from
[NDSS: sick day management for health professionals](https://www.ndss.com.au/about-diabetes/resources/find-a-resource/sick-day-management-for-health-professionals/).

| Ketones \ Glucose | < 4 | 4.1–8.0 | 8.1–13.0 | > 13.0 |
|---|---|---|---|---|
| < 0.6 (neg/trace) | treat hypo | usual insulin, monitor (pump 2 h glucose / 4 h ketones; MDI 4 h) | | |
| 0.6–1.5 (small) | treat hypo, recheck ketones 2 h | 15–20 g carbs + usual bolus | **5–10% TDD** | **10–15% TDD** |
| > 1.5 (mod/large) | treat hypo, recheck ketones 2 h | 15–20 g carbs + usual bolus | **10–15% TDD** | **15–20% TDD** |

- Pump: first extra dose by **pen/syringe**, change set + cartridge, then repeat via pump every 2 h. Temp basal +10–50% per table.
- MDI: rapid-acting every 2 h until ketones < 0.6; basal +10% / +20% if glucose stays > 13.
- Hospital: ketones > 1.5 and glucose > 13 after **two extra doses 2 h apart**; glucose < 4 after two hypo treatments; any danger sign.

Logic lives in [`src/lib/engine.ts`](src/lib/engine.ts) (pure functions); numbers live in
[`src/lib/guidelines.ts`](src/lib/guidelines.ts); tests in [`src/lib/engine.test.ts`](src/lib/engine.test.ts).

## ⚠️ Questions for the clinical reviewer

1. **The ADEA plan is written for adults.** Should children use different % (e.g. ISPAD paediatric guidance)? All
   percentages, the 15 u cap and rounding are editable under *Setup → Plan settings*, but the defaults matter.
2. **Ketones ≥ 3.0 mmol/L → go to hospital now** is an extra safety rule *not* in the ADEA table. Keep it?
3. **Fluids 125–250 mL/hour** is the adult figure. Paediatric amounts by age/weight?
4. Boundary at exactly 1.5 mmol/L: the plan says “0.6–1.5” and “above 1.5”, so 1.5 counts as the lower band. OK?
5. Should hypo-with-vomiting include **mini-dose glucagon** dosing by age?
6. Wording: is the reading level right for a panicking parent at 2 am?

## Roadmap ideas

- Pump steps for manual mode / non-auto pumps (where to find TDD, temp basal menus for DASH, etc.).
- Push notifications for the next check (needs a backend; calendar alarms cover it for now).
- mg/dL support; translated versions.
- Shared live log for the whole care group (parents, grandparents, school); a printable plan the team signs off.

## Published preview

Private artifact (owner only until shared from claude.ai): https://claude.ai/artifact/6pwepodnrVqMNQd6xFaeEM
Republish after `npm run build` with the files in `dist/` (asset names change on every build).
