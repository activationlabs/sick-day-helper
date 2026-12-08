# Feedback receiver: Google Apps Script

Receives the app's feedback (note, type, optional screenshot, optional reply email) and emails it to the team from
the company Google Workspace account. No server to run and no mail settings to change. Free (Workspace accounts can
send about 1,500 emails a day this way; the script caps itself at 60 an hour).

The alternative receiver is the Cloudflare Worker in `../feedback-worker/`. The app works with either: it posts to
an address ending in `/exec` as Apps Script, anything else as the Worker.

## Set up (about 5 minutes, signed in to the activationlabs Google account)

1. Go to <https://script.google.com> → **New project**. Name it "Sick Day Helper feedback".
2. Replace the contents of `Code.gs` with [`Code.gs`](Code.gs) from this folder. Save.
3. **Project Settings** (gear) → **Script properties** → add:
   - `FEEDBACK_TO`: the inbox that receives feedback.
   - `SHEET_ID` (optional): the id of a Google Sheet to log every message to (the long part of its URL).
4. Back in the editor, pick `testSend` and press **Run**. Approve the permissions (send email as you, and Sheets if
   you set `SHEET_ID`). A test email should arrive.
5. **Deploy → New deployment** → type **Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   Copy the **Web app URL** (ends in `/exec`).
6. Set it as the repo variable `FEEDBACK_URL` (GitHub → Settings → Secrets and variables → Actions → Variables) and
   re-run the deploy. The Feedback tab appears in the app.

Opening the `/exec` URL in a browser shows `{"ok":true,"email":true}` when it's set up.

## Changing it later

- New inbox: change the `FEEDBACK_TO` script property. Nothing else.
- New code: paste the new `Code.gs`, then **Deploy → Manage deployments → Edit → Version: New version**. Editing the
  existing deployment keeps the same URL; a *new* deployment gets a new URL.

## Notes

- If step 5 doesn't offer "Anyone", the Workspace admin has blocked public web apps: Admin console → Apps → Google
  Workspace → Drive and Docs → sharing settings, or ask whoever manages the Workspace.
- Emails come from the deploying account, with Reply-To set to the parent's address when they gave one.
- Screenshots may show a child's name and readings. They stay inside the company Workspace (email, optional Sheet).
