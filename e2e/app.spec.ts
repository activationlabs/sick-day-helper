import { expect, test, type Page } from '@playwright/test';

/* ---------------- helpers ---------------- */

type ProfileSeed = Partial<{
  childName: string;
  method: 'pump' | 'mdi';
  hybridClosedLoop: boolean;
  tdd: number | null;
  teamPhone: string;
  pumpModel: string;
}>;

/** Start the app with the disclaimer accepted and a profile saved. */
async function start(page: Page, profile: ProfileSeed = {}, extra: Record<string, unknown> = {}) {
  await page.goto('/');
  await page.evaluate(
    ([p, e]) => {
      localStorage.clear();
      localStorage.setItem('sickday.accepted.v2', 'true');
      localStorage.setItem(
        'sickday.profile.v1',
        JSON.stringify({ childName: 'Sam', method: 'pump', tdd: 30, pumpModel: 'Omnipod 5', teamPhone: '03 9000 0000', ...p }),
      );
      for (const [k, v] of Object.entries(e)) localStorage.setItem(k, JSON.stringify(v));
    },
    [profile, extra] as const,
  );
  await page.reload();
}

const main = (page: Page) => page.locator('main');

async function answerNo(page: Page) {
  await page.getByRole('button', { name: 'No', exact: true }).click();
}

async function enterNumbers(page: Page, glucose: string, ketones?: string) {
  await page.getByLabel('Glucose').fill(glucose);
  if (ketones !== undefined) await page.getByLabel('Blood ketones').fill(ketones);
}

async function whatToDo(page: Page) {
  await page.getByRole('button', { name: 'What to do' }).click();
}

async function runCheck(page: Page, glucose: string, ketones: string) {
  await answerNo(page);
  await enterNumbers(page, glucose, ketones);
  await whatToDo(page);
}

/** The big dose number on the result screen, e.g. "3–4.5". */
const doseText = (page: Page) => page.getByText('Extra insulin now').locator('..').locator('div').nth(1);

type Ev = { event: string; distinct_id: string; properties: Record<string, unknown> };
/** Analytics events sent by the page (the e2e build points analytics at analytics.test). */
const events = (page: Page) => (page as unknown as { _events: Ev[] })._events;

/** Fail any test that logs a console error or throws. */
test.beforeEach(async ({ page }) => {
  const sent: Ev[] = [];
  (page as unknown as { _events: Ev[] })._events = sent;
  await page.route('https://analytics.test/**', async (route) => {
    const req = route.request();
    if (req.method() === 'POST') sent.push(JSON.parse(req.postData() ?? '{}'));
    await route.fulfill({
      status: 200,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'content-type',
        'access-control-allow-methods': 'POST, OPTIONS',
      },
      body: '{}',
    });
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  (page as unknown as { _errors: string[] })._errors = errors;
});
test.afterEach(async ({ page }) => {
  expect((page as unknown as { _errors: string[] })._errors).toEqual([]);
});

/* ---------------- onboarding & setup ---------------- */

test.describe('onboarding and setup', () => {
  test('first run: disclaimer → setup → save → check', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Sick Day Helper' })).toBeVisible();
    await page.getByRole('button', { name: 'I understand' }).click();

    // No TDD yet → Setup tab, save disabled
    await expect(page.getByText('Patient name')).toBeVisible();
    const save = page.getByRole('button', { name: 'Enter TDD to continue' });
    await expect(save).toBeDisabled();

    await page.getByLabel('Total daily dose in units').fill('30');
    await expect(main(page).getByText('1.5 u')).toBeVisible(); // 5%
    await expect(main(page).getByText('6 u')).toBeVisible(); // 20%
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Any danger signs?')).toBeVisible();
  });

  test('pump TDD calculator averages days', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Setup' }).click();
    await page.getByText('Work it out').click();
    await page.getByPlaceholder('Day 1 (u)').fill('28');
    await page.getByPlaceholder('Day 2 (u)').fill('32');
    await page.getByPlaceholder('Day 3 (u)').fill('33');
    await expect(main(page).getByText('31 u')).toBeVisible();
    await page.getByRole('button', { name: 'Use', exact: true }).click();
    await expect(page.getByLabel('Total daily dose in units')).toHaveValue('31');
  });

  test('pens TDD calculator adds doses', async ({ page }) => {
    await start(page, { method: 'mdi' });
    await page.getByRole('button', { name: 'Setup' }).click();
    await page.getByText('Work it out').click();
    await page.getByPlaceholder('Long-acting per day (u)').fill('12');
    await page.getByPlaceholder('Rapid-acting dose 1 (u)').fill('4');
    await page.getByPlaceholder('Rapid-acting dose 2 (u)').fill('5.5');
    await expect(main(page).getByText('21.5 u')).toBeVisible();
  });

  test('negative numbers and letters cannot be typed anywhere', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Setup' }).click();
    const tdd = page.getByLabel('Total daily dose in units');
    await tdd.fill('');
    await tdd.pressSequentially('-25e');
    await expect(tdd).toHaveValue('25');

    await page.getByRole('button', { name: 'Check' }).click();
    await answerNo(page);
    const g = page.getByLabel('Glucose');
    await g.pressSequentially('-12.5');
    await expect(g).toHaveValue('12.5');
    const k = page.getByLabel('Blood ketones');
    await k.pressSequentially('-0.8');
    await expect(k).toHaveValue('0.8');
    // pasted negative is cleaned too
    await g.fill('-7');
    await expect(g).toHaveValue('7');
  });

  test('setup persists after reload', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Setup' }).click();
    await page.getByLabel('Patient name').fill('Mia');
    await page.reload();
    await expect(page.locator('header')).toContainText('Mia');
  });

  test('“Change” link goes to Setup', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Change' }).click();
    await expect(page.getByText('Patient name')).toBeVisible();
  });

  test('plan settings change the dose', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Setup' }).click();
    await page.getByText('Plan settings').click();
    // first row: ketones 0.6–1.5, BG 8–13 → change 5–10 to 10–20
    const row = page.getByText('Ket 0.6–1.5 · BG 8–13').locator('..');
    await row.getByRole('textbox').nth(0).fill('10');
    await row.getByRole('textbox').nth(1).fill('20');
    await page.getByRole('button', { name: 'Check' }).click();
    await runCheck(page, '10', '1.0');
    await expect(doseText(page)).toContainText('3–6');
  });
});

/* ---------------- danger signs ---------------- */

test.describe('danger signs', () => {
  test('Yes then What to do with nothing picked → go to hospital (never blocked)', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Yes', exact: true }).click();
    const go = page.getByRole('button', { name: 'What to do' });
    await expect(go).toBeEnabled();
    await go.click();
    await expect(main(page)).toContainText('Go to hospital emergency now');
    await expect(main(page)).toContainText('Danger signs reported.');
  });

  test('Yes + drowsy → Call 000 now', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Yes', exact: true }).click();
    await page.getByRole('button', { name: /Drowsy or confused/ }).click();
    await expect(page.getByRole('button', { name: /Drowsy or confused/ })).toHaveAttribute('aria-pressed', 'true');
    await whatToDo(page);
    await expect(main(page).getByRole('heading', { name: 'Call 000 now' })).toBeVisible();
  });

  test('Yes + stomach pain → hospital, and back keeps the selection', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Yes', exact: true }).click();
    await page.getByRole('button', { name: /Stomach pain/ }).click();
    await whatToDo(page);
    await expect(main(page)).toContainText('Danger sign: Stomach pain.');
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByText('Which ones?')).toBeVisible();
    await expect(page.getByRole('button', { name: /Stomach pain/ })).toHaveAttribute('aria-pressed', 'true');
  });

  test('tapping a sign twice unselects it', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Yes', exact: true }).click();
    const tile = page.getByRole('button', { name: /Strange breathing/ });
    await tile.click();
    await tile.click();
    await expect(tile).toHaveAttribute('aria-pressed', 'false');
  });

  test('Back from “Which ones?” returns to the question', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Yes', exact: true }).click();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByText('Any danger signs?')).toBeVisible();
    await expect(page.getByRole('button', { name: 'No', exact: true })).toBeVisible();
  });
});

/* ---------------- glucose & ketone scenarios (ADEA table) ---------------- */

test.describe('glucose and ketones', () => {
  const cases: { g: string; k: string; title: string; dose?: string; sev: string }[] = [
    { g: '6', k: '0.2', title: 'No ketones: keep watching', sev: 'Keep watching' },
    { g: '16', k: '0.3', title: 'No ketones: keep watching', sev: 'Keep watching' },
    { g: '10', k: '1.0', title: 'Ketones: give extra insulin', dose: '1.5–3', sev: 'Action needed' },
    { g: '18', k: '1.0', title: 'Ketones: give extra insulin', dose: '3–4.5', sev: 'Action needed' },
    { g: '11', k: '2.0', title: 'Ketones: give extra insulin', dose: '3–4.5', sev: 'Urgent' },
    { g: '18', k: '2.0', title: 'Ketones: give extra insulin', dose: '4.5–6', sev: 'Urgent' },
    { g: '6', k: '1.0', title: 'Ketones with lower glucose: give carbs', sev: 'Action needed' },
    { g: '6', k: '2.0', title: 'Ketones with lower glucose: give carbs', sev: 'Urgent' },
    { g: '3.2', k: '0.1', title: 'Treat the hypo first', sev: 'Action needed' },
    { g: '3.2', k: '1.0', title: 'Treat the hypo first', sev: 'Urgent' },
    { g: '18', k: '3.2', title: 'Go to hospital emergency now', sev: 'Emergency' },
  ];
  for (const c of cases) {
    test(`BG ${c.g}, ketones ${c.k} → ${c.title}`, async ({ page }) => {
      await start(page);
      await runCheck(page, c.g, c.k);
      await expect(main(page).getByRole('heading', { name: c.title })).toBeVisible();
      await expect(main(page)).toContainText(c.sev, { ignoreCase: true });
      if (c.dose) await expect(doseText(page)).toContainText(c.dose);
      else await expect(page.getByText('Extra insulin now')).toHaveCount(0);
      // flowchart is drawn with the outcome
      await expect(page.getByLabel('Decision flowchart')).toContainText(c.title);
    });
  }

  test('urine ketones moderate + BG 18 → 15–20%', async ({ page }) => {
    await start(page);
    await answerNo(page);
    await enterNumbers(page, '18');
    await page.getByRole('radio', { name: 'Urine' }).click();
    await page.getByRole('radio', { name: 'Mod' }).click();
    await whatToDo(page);
    await expect(doseText(page)).toContainText('4.5–6');
  });

  test('ketones not tested → check ketones now', async ({ page }) => {
    await start(page);
    await answerNo(page);
    await enterNumbers(page, '15');
    await page.getByRole('radio', { name: 'Not tested' }).click();
    await whatToDo(page);
    await expect(main(page).getByRole('heading', { name: 'Check ketones now' })).toBeVisible();
  });

  test('pump vs pens give different instructions', async ({ page }) => {
    await start(page, { method: 'pump', pumpModel: 'Tandem t:slim X2' });
    await runCheck(page, '18', '1.0');
    await expect(main(page)).toContainText('by pen');
    await expect(main(page)).toContainText('Change infusion set');

    await start(page, { method: 'mdi' });
    await runCheck(page, '18', '1.0');
    await expect(main(page)).toContainText('rapid-acting insulin now');
    await expect(main(page)).not.toContainText('infusion set');
  });

  test('Omnipod says “Change the pod”', async ({ page }) => {
    await start(page, { pumpModel: 'Omnipod 5' });
    await runCheck(page, '18', '1.0');
    await expect(main(page)).toContainText('Change the pod');
  });

  test('auto mode Omnipod 5 → 8–10 g for a hypo, Activity if staying low', async ({ page }) => {
    await start(page, { hybridClosedLoop: true });
    await runCheck(page, '3.1', '0.1');
    await expect(main(page)).toContainText('Give 8–10 g of fast sugar');
    await expect(main(page)).toContainText('Staying low? Turn on Activity');
  });

  test('auto mode Omnipod 5 with ketones → Manual Mode steps with menu paths', async ({ page }) => {
    await start(page, { hybridClosedLoop: true });
    await runCheck(page, '16', '1.0');
    await expect(main(page)).toContainText('Switch to Manual Mode');
    await expect(main(page)).toContainText('Home Screen > Switch Mode > Manual Mode');
    await expect(main(page)).toContainText('Menu > Temp Basal');
    await expect(main(page)).toContainText('Back to Automated Mode when ketones are below 0.6');
  });

  test('auto mode 780G with ketones → turn off SmartGuard', async ({ page }) => {
    await start(page, { hybridClosedLoop: true, pumpModel: 'Medtronic MiniMed 780G' });
    await runCheck(page, '16', '2.0');
    await expect(main(page)).toContainText('Turn off SmartGuard');
    await expect(main(page)).toContainText('Change infusion set and insulin cartridge');
  });

  test('Omnipod DASH has no Auto mode switch', async ({ page }) => {
    await start(page, { pumpModel: 'Omnipod DASH' });
    await page.getByRole('button', { name: 'Setup' }).click();
    await expect(page.getByRole('switch', { name: 'Auto mode' })).toHaveCount(0);
    await page.getByRole('combobox').click();
    await page.getByRole('option', { name: 'Omnipod 5' }).click();
    await expect(page.getByRole('switch', { name: 'Auto mode' })).toBeVisible();
  });

  test('2 extra doses already given, ketones high, BG high → hospital', async ({ page }) => {
    await start(page);
    await answerNo(page);
    await enterNumbers(page, '18', '2.0');
    await page.getByRole('radio', { name: '2+' }).click();
    await whatToDo(page);
    await expect(main(page).getByRole('heading', { name: 'Go to hospital emergency now' })).toBeVisible();
  });

  test('still low after 2 hypo treatments → emergency', async ({ page }) => {
    await start(page);
    await answerNo(page);
    await enterNumbers(page, '3.0', '0.1');
    await page.getByRole('radio', { name: '2+' }).click();
    await whatToDo(page);
    await expect(main(page)).toContainText('Emergency', { ignoreCase: true });
  });

  test('What to do is disabled until numbers are valid', async ({ page }) => {
    await start(page);
    await answerNo(page);
    const go = page.getByRole('button', { name: 'What to do' });
    await expect(go).toBeDisabled();
    await enterNumbers(page, '0', '0.5');
    await expect(go).toBeDisabled(); // glucose 0 is not valid
    await enterNumbers(page, '45', '0.5');
    await expect(go).toBeDisabled(); // out of range
    await enterNumbers(page, '9', '');
    await expect(go).toBeDisabled(); // blood ketones empty
    await enterNumbers(page, '9', '.');
    await expect(go).toBeDisabled();
    await enterNumbers(page, '9', '0.4');
    await expect(go).toBeEnabled();
  });

  test('no TDD → shows % only and a warning', async ({ page }) => {
    await start(page, { tdd: null });
    await page.getByRole('button', { name: 'Check' }).click();
    await runCheck(page, '10', '1.0');
    await expect(page.getByText('Extra insulin now')).toHaveCount(0);
    await expect(main(page)).toContainText('Enter your child’s total daily dose');
  });

  test('Back from numbers returns to danger signs', async ({ page }) => {
    await start(page);
    await answerNo(page);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByText('Any danger signs?')).toBeVisible();
  });

  test('Back from result returns to numbers with values kept', async ({ page }) => {
    await start(page);
    await runCheck(page, '12', '0.9');
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByLabel('Glucose')).toHaveValue('12');
    await expect(page.getByLabel('Blood ketones')).toHaveValue('0.9');
  });
});

/* ---------------- log ---------------- */

test.describe('log', () => {
  test('save → log entry, next-check timer, and extra doses prefilled next time', async ({ page }) => {
    await start(page);
    await runCheck(page, '18', '1.0');
    await page.getByRole('textbox').filter({ hasText: '' }).first(); // ensure inputs rendered
    await main(page).getByPlaceholder('0').fill('3');
    await page.getByPlaceholder('Note (optional)').fill('Changed pod');
    await page.getByRole('button', { name: 'Save' }).click();

    await expect(page.getByRole('link', { name: 'Gmail' })).toBeVisible();
    await expect(main(page)).toContainText('Changed pod');
    await expect(main(page)).toContainText('3 u');
    await expect(main(page)).toContainText('Next check in');

    // Next check: 1 extra dose already recorded → prefilled
    await page.getByRole('button', { name: 'Check' }).click();
    await answerNo(page);
    await enterNumbers(page, '17', '1.2');
    await expect(page.getByRole('radio', { name: '1' })).toHaveAttribute('aria-checked', 'true');
  });

  test('save card sits right after “What to do”, with suggested doses to tap', async ({ page }) => {
    await start(page);
    await runCheck(page, '15.2', '1.3');
    const titles = await main(page).locator('[data-slot=card-title]').allTextContents();
    expect(titles.indexOf('Save to log')).toBe(titles.indexOf('What to do') + 1);
    await page.getByRole('button', { name: '4.5 u' }).click();
    await expect(page.getByLabel('Extra insulin given')).toHaveValue('4.5');
  });

  test('danger-sign entry shows “—” for glucose', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Yes', exact: true }).click();
    await whatToDo(page);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(main(page)).toContainText('Glucose—');
    await expect(main(page)).toContainText('Ketones—');
    await expect(page.getByRole('img', { name: /over time/ })).toHaveCount(0); // nothing to draw
  });

  test('delete entry and clear log', async ({ page }) => {
    await start(page);
    for (const g of ['9', '10']) {
      await runCheck(page, g, '0.2');
      await page.getByRole('button', { name: 'Save' }).click();
      await page.getByRole('button', { name: 'Check' }).click();
    }
    await page.getByRole('button', { name: 'Log' }).click();
    await expect(page.getByRole('button', { name: 'Delete entry' })).toHaveCount(2);
    await page.getByRole('button', { name: 'Delete entry' }).first().click();
    await expect(page.getByRole('button', { name: 'Delete entry' })).toHaveCount(1);

    await page.getByRole('button', { name: 'Clear log' }).click();
    await expect(page.getByRole('dialog')).toContainText('Clear the whole log?');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('button', { name: 'Delete entry' })).toHaveCount(1);
    await page.getByRole('button', { name: 'Clear log' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Clear' }).click();
    await expect(main(page)).toContainText('No checks yet');
  });

  test('share copies the log when Web Share is not available', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await start(page);
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }));
    await runCheck(page, '9', '0.2');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }));
    await page.getByRole('button', { name: 'Copy' }).click();
    await expect(page.getByRole('button', { name: /Copied/ })).toBeVisible();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain('Sick day log: Sam');
    expect(text).toContain('insulin pump (Omnipod 5)');
    expect(text).toContain('glucose 9 mmol/L (above range), ketones 0.2 mmol/L blood (normal)');
    expect(text).toContain('HOW TO READ THIS');
    expect(text).toContain('Diabetes team: 03 9000 0000');
    expect(text).toContain('Sent from Sick Day Helper: https://sickday-beta.activationlabs.au');
    expect(text).not.toContain('guide only');
  });

  test('“Remind me” adds a calendar alarm at the next check time', async ({ page }) => {
    await start(page);
    await runCheck(page, '9', '0.2');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: 'Remind me' }).click();
    const google = await page.getByRole('link', { name: 'Google Calendar' }).getAttribute('href');
    expect(google).toContain('calendar.google.com');
    expect(decodeURIComponent(google!)).toContain('text=Check Sam’s glucose & ketones');
    expect(google).toMatch(/dates=\d{8}T\d{6}Z\/\d{8}T\d{6}Z/);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Phone calendar' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('sick-day-check.ics');
    const ics = await (await import('node:fs/promises')).readFile((await download.path())!, 'utf8');
    expect(ics).toContain('SUMMARY:Check Sam’s glucose & ketones');
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('TRIGGER:PT0M');
    await expect(page.getByRole('button', { name: 'Added' })).toBeVisible();
  });

  test('carer email from Setup is filled in as the recipient', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Setup' }).click();
    await page.getByLabel('Carer email').fill('nan@example.com');
    await page.getByRole('button', { name: 'Save' }).click();
    await runCheck(page, '9', '0.2');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('link', { name: 'Mail app' })).toHaveAttribute('href', /^mailto:nan%40example\.com\?subject=/);
  });

  test('Gmail and Mail app open a draft with the whole log; no text message option', async ({ page }) => {
    await start(page);
    await runCheck(page, '9', '0.2');
    await page.getByRole('button', { name: 'Save' }).click();
    const gmail = page.getByRole('link', { name: 'Gmail' });
    const href = (await gmail.getAttribute('href'))!;
    expect(href).toMatch(/^https:\/\/mail\.google\.com\/mail\/\?view=cm&fs=1&to=&su=Sick%20day%20log%3A%20Sam&body=/);
    expect(decodeURIComponent(href.split('body=')[1])).toContain('ALL CHECKS (oldest first)');
    await expect(gmail).toHaveAttribute('target', '_blank');
    const mail = await page.getByRole('link', { name: 'Mail app' }).getAttribute('href');
    expect(mail).toMatch(/^mailto:\?subject=Sick%20day%20log%3A%20Sam&body=/);
    expect(decodeURIComponent(mail!.split('body=')[1])).toContain('ALL CHECKS (oldest first)\r\n');
    await expect(page.getByRole('link', { name: 'Text' })).toHaveCount(0);
    await expect(page.locator('a[href^="sms:"]')).toHaveCount(0);
  });

  test('on iPhone, Gmail opens the Gmail app', async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' }),
    );
    await start(page);
    await runCheck(page, '9', '0.2');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('link', { name: 'Gmail' })).toHaveAttribute('href', /^googlegmail:\/\/\/co\?to=&subject=Sick%20day%20log%3A%20Sam&body=/);
  });

  test('carer email is filled in for Gmail too', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Setup' }).click();
    await expect(page.getByLabel('Carer mobile')).toHaveCount(0);
    await page.getByLabel('Carer email').fill('nan@example.com');
    await page.getByRole('button', { name: 'Save' }).click();
    await runCheck(page, '9', '0.2');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('link', { name: 'Gmail' })).toHaveAttribute('href', /&to=nan%40example\.com&/);
  });
});

/* ---------------- header, help, layout ---------------- */

test.describe('header, help and layout', () => {
  test('Call 000 opens demo dialog and does not dial', async ({ page }) => {
    await start(page);
    await page.locator('header').getByRole('button', { name: 'Call 000' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Demo only');
    await dialog.getByRole('button', { name: 'OK' }).click();
    await expect(dialog).toHaveCount(0);
    expect(page.url()).toBe('http://localhost:5174/');
  });

  test('Call 000 on the emergency result also shows the demo dialog', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Yes', exact: true }).click();
    await whatToDo(page);
    await main(page).getByRole('button', { name: 'Call 000' }).click();
    await expect(page.getByRole('dialog')).toContainText('Demo only');
  });

  test('? opens an explanation', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Setup' }).click();
    await page.getByRole('button', { name: 'What is TDD?' }).click();
    await expect(page.getByText('all insulin in 24 hours')).toBeVisible();
  });

  test('team button only shows when a phone number is set', async ({ page }) => {
    await start(page, { teamPhone: '' });
    await expect(page.locator('header').getByRole('button', { name: 'Team' })).toHaveCount(0);
    await start(page, { teamPhone: '03 9000 0000' });
    await page.locator('header').getByRole('button', { name: 'Team' }).click();
    await expect(page.getByText('03 9000 0000')).toBeVisible(); // number shown as text
    await expect(page.getByRole('link', { name: 'Call', exact: true })).toHaveAttribute('href', 'tel:0390000000');
  });

  test('no screen scrolls sideways on a phone', async ({ page }) => {
    await start(page);
    const noSideScroll = async () =>
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await noSideScroll();
    for (const tab of ['Log', 'Setup', 'Check']) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      await noSideScroll();
    }
    await runCheck(page, '18', '2.0');
    await noSideScroll();
  });

  test('switching tabs starts at the top', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Setup' }).click();
    await page.evaluate(() => window.scrollTo(0, 2000));
    await page.getByRole('button', { name: 'Log' }).click();
    await page.getByRole('button', { name: 'Setup' }).click();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('tapping Check while on Check restarts the check', async ({ page }) => {
    await start(page);
    await answerNo(page);
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByText('Any danger signs?')).toBeVisible();
  });
});

test('storage blocked: app still works', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('blocked');
      },
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'I understand' }).click();
  await page.getByLabel('Total daily dose in units').fill('30');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Any danger signs?')).toBeVisible();
});

test('host data-theme=dark switches to dark mode', async ({ page }) => {
  await start(page);
  await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.evaluate(() => (document.documentElement.dataset.theme = 'light'));
  await expect(page.locator('html')).not.toHaveClass(/dark/);
});

test.describe('trend chart', () => {
  test('3 hours fill the width exactly', async ({ page }) => {
    const now = Date.now();
    await start(page, {}, { 'sickday.log.v1': [entry(now, 0.001, 15, 1.1), entry(now, 3, 12, 0.4)] });
    await page.getByRole('button', { name: 'Log' }).click();
    const [c] = await chartState(page);
    expect(c.scrollable).toBe(false);
    expect(c.firstFromLeft).toBeLessThan(16);
    expect(c.lastFromRight).toBeLessThan(40);
  });

  test('first check → chart with one point, and the Log shows it after saving', async ({ page }) => {
    await start(page);
    await runCheck(page, '11', '0.7');
    const g = page.getByRole('img', { name: 'Glucose over time' });
    await expect(g).toBeVisible();
    await expect(g.locator('circle[r="6"]')).toHaveCount(1); // the current reading
    await expect(page.getByRole('img', { name: 'Blood ketones over time' })).toBeVisible();
    await expect(main(page)).toContainText('Save each check to build the trend.');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('img', { name: 'Glucose over time' })).toBeVisible();
  });

  test('danger signs with no readings and no history → hint instead of a chart', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Yes', exact: true }).click();
    await whatToDo(page);
    await expect(main(page)).toContainText('Save each check to see glucose and ketones over time.');
    await expect(page.getByRole('img', { name: 'Glucose over time' })).toHaveCount(0);
  });

  const entry = (now: number, agoH: number, g: number, k: number) => ({
    id: String(agoH),
    time: new Date(now - agoH * 3600e3).toISOString(),
    input: { glucose: g, ketones: { kind: 'blood', value: k }, redFlags: [], extraDosesGiven: 0, hypoTreatmentsGiven: 0 },
    severity: 'action',
    title: 'Ketones: give extra insulin',
    dose: null,
    doseGiven: null,
    note: '',
    recheckMinutes: 120,
  });
  /** Scroll state of the chart scrollers, and where the first / newest points sit inside the visible area. */
  const chartState = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-chart-scroll]')].map((el) => {
        const box = el.getBoundingClientRect();
        const dots = [...el.querySelectorAll('circle[stroke-width="2"]')].map((c) => c.getBoundingClientRect());
        return {
          scrollable: el.scrollWidth > el.clientWidth + 1,
          atRightEnd: Math.abs(el.scrollLeft + el.clientWidth - el.scrollWidth) <= 1,
          scrollLeft: el.scrollLeft,
          firstFromLeft: dots[0].left - box.left,
          lastFromRight: box.right - dots.at(-1)!.right,
          gaps: dots.slice(1).map((d, i) => Math.round(d.left + d.width / 2 - (dots[i].left + dots[i].width / 2))),
          newestVisible: dots.at(-1)!.right <= box.right + 1 && dots.at(-1)!.left >= box.left - 1,
        };
      }),
    );

  test('few checks: plotted by time from the left, newest not pushed to the right edge', async ({ page }) => {
    const now = Date.now();
    await start(page, {}, { 'sickday.log.v1': [entry(now, 0.5, 15, 1.1), entry(now, 1, 17, 1.6)] });
    await runCheck(page, '12', '0.8');
    await page.getByRole('img', { name: 'Glucose over time' }).scrollIntoViewIfNeeded();
    for (const c of await chartState(page)) {
      expect(c.scrollable).toBe(false);
      expect(c.firstFromLeft).toBeLessThan(16); // oldest check at the left
      expect(c.lastFromRight).toBeGreaterThan(60); // 1 hour of checks uses a third of the 3 h window
      expect(Math.max(...c.gaps) - Math.min(...c.gaps)).toBeLessThanOrEqual(2); // checks 30 min apart → equal gaps
      expect(c.newestVisible).toBe(true);
    }
    await expect(page.locator('.lucide-chevron-left')).toHaveCount(0);
  });

  test('more than 3 hours: scrolls sideways, opens at the newest, both charts scroll together', async ({ page }) => {
    const now = Date.now();
    // 20 checks, 3 hours apart = 57 hours (newest first, like the real log)
    const log = Array.from({ length: 20 }, (_, i) => entry(now, 1 + i * 3, 14 + (i % 3), 0.7 + (i % 4) * 0.3));
    await start(page, {}, { 'sickday.log.v1': log });
    await runCheck(page, '12', '0.8');
    await page.getByRole('img', { name: 'Glucose over time' }).scrollIntoViewIfNeeded();
    const before = await chartState(page);
    expect(before).toHaveLength(2);
    for (const c of before) {
      expect(c.scrollable).toBe(true);
      expect(c.atRightEnd).toBe(true);
      expect(c.newestVisible).toBe(true);
    }
    await expect(page.locator('.lucide-chevron-left')).toHaveCount(2); // “earlier checks to the left” hint
    // scroll the glucose chart back in time → the ketone chart follows, hint goes away at the start
    await page.locator('[data-chart-scroll]').first().evaluate((el) => (el.scrollLeft = 0));
    await expect.poll(async () => (await chartState(page)).map((c) => c.scrollLeft)).toEqual([0, 0]);
    await expect(page.locator('.lucide-chevron-left')).toHaveCount(0);
    // the Log opens at the newest too
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('img', { name: 'Glucose over time' }).scrollIntoViewIfNeeded();
    for (const c of await chartState(page)) expect(c.atRightEnd).toBe(true);
  });

  test('history + current reading → glucose and ketone charts with doses', async ({ page }) => {
    const now = Date.now();
    const mk = (agoH: number, g: number, k: number, dose: number | null) => ({
      id: String(agoH),
      time: new Date(now - agoH * 3600e3).toISOString(),
      input: { glucose: g, ketones: { kind: 'blood', value: k }, redFlags: [], extraDosesGiven: 0, hypoTreatmentsGiven: 0 },
      severity: 'action',
      title: 'Ketones: give extra insulin',
      dose: null,
      doseGiven: dose,
      note: '',
      recheckMinutes: 120,
    });
    await start(page, {}, { 'sickday.log.v1': [mk(2, 15.1, 1.1, 3), mk(4, 17.8, 1.8, 5), mk(30, 9, 0.1, null)] });
    await runCheck(page, '11.2', '0.7');
    const g = page.getByRole('img', { name: 'Glucose over time' });
    await expect(g).toBeVisible();
    await expect(page.getByRole('img', { name: 'Blood ketones over time' })).toBeVisible();
    await expect(g.locator('path[class*="fill-violet"]')).toHaveCount(2); // both doses marked
    await expect(g).toContainText('3u'); // newest dose labelled
    await expect(g.locator('circle[r="4"]')).toHaveCount(3); // the 30 h old check is within the 7-day history
    await expect(main(page)).toContainText('Now 11.2');

    // tap a point → value shown
    await g.scrollIntoViewIfNeeded();
    const box = (await g.locator('circle[r="6"]').boundingBox())!; // the current reading
    await page.touchscreen.tap(box.x + box.width / 2, box.y + 60);
    await expect(main(page)).toContainText('Now · 11.2 mmol/L');

    // Log tab shows the chart too
    await page.getByRole('button', { name: 'Log' }).click();
    await expect(page.getByRole('img', { name: 'Glucose over time' })).toBeVisible();
  });
});

/* ---------------- analytics ---------------- */

test.describe('analytics', () => {
  test('consent screen says usage data is collected and details stay on the phone', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.getByText('Your details stay on this phone.')).toBeVisible();
    await expect(page.getByText('Anonymous usage data is collected to improve the app.')).toBeVisible();
    await page.getByRole('button', { name: 'I understand' }).click();
    await expect.poll(() => events(page).map((e) => e.event)).toContain('consent_accepted');
  });

  test('events carry bands and outcomes, never names, phone numbers, notes or readings', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await start(page);
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }));
    await runCheck(page, '15.2', '1.3');
    await page.getByRole('button', { name: '4.5 u' }).click(); // quick-fill from the suggested range
    await page.getByPlaceholder('Note (optional)').fill('Vomited twice');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: 'Copy' }).click();
    await expect.poll(() => events(page).map((e) => e.event)).toContain('log_shared');

    const names = events(page).map((e) => e.event);
    expect(names).toEqual(expect.arrayContaining(['app_opened', 'check_result', 'check_saved', 'log_shared']));
    const result = events(page).find((e) => e.event === 'check_result')!;
    expect(result.properties).toMatchObject({
      severity: 'action',
      glucose_band: 'high',
      ketone_band: 'small',
      method: 'pump',
      pump_model: 'Omnipod 5',
    });
    expect(events(page).find((e) => e.event === 'check_saved')!.properties).toMatchObject({ dose_given: true, has_note: true });
    // one anonymous id per device (start() wipes storage after its first load, so skip that load's events)
    const sinceSeed = events(page).slice(events(page).map((e) => e.event).lastIndexOf('app_opened'));
    expect(sinceSeed.length).toBeGreaterThan(3);
    expect(new Set(sinceSeed.map((e) => e.distinct_id)).size).toBe(1);

    const all = JSON.stringify(events(page).map((e) => [e.event, e.properties]));
    for (const secret of ['Sam', '9000', 'Vomited', '15.2', '1.3', '4.5']) expect(all).not.toContain(secret);
  });

  test('uncaught errors are reported without personal details', async ({ page }) => {
    await start(page);
    await page.evaluate(() => setTimeout(() => {
      throw new TypeError('boom in handler');
    }));
    await page.evaluate(() => {
      void Promise.reject(new Error('async boom'));
    });
    await expect.poll(() => events(page).filter((e) => e.event === '$exception').length).toBe(2);
    const ex = events(page).find((e) => e.event === '$exception')!;
    const list = ex.properties.$exception_list as { type: string; value: string; stacktrace: { frames: unknown[] } }[];
    expect(list[0]).toMatchObject({ type: 'TypeError', value: 'boom in handler' });
    expect(list[0].stacktrace.frames.length).toBeGreaterThan(0);
    // these errors were deliberate: wait for both, then clear them so the console guard passes
    const errs = (page as unknown as { _errors: string[] })._errors;
    await expect.poll(() => errs.length).toBeGreaterThanOrEqual(2);
    errs.length = 0;
  });

  test('turning off usage data in Setup stops events', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Setup' }).click();
    const sw = page.getByRole('switch', { name: 'Share anonymous usage data' });
    await expect(sw).toBeChecked();
    await sw.click();
    await expect(sw).not.toBeChecked();
    await expect.poll(() => events(page).map((e) => e.event)).toContain('analytics_opt_out');
    const before = events(page).length;
    await page.getByRole('button', { name: 'Save' }).click();
    await runCheck(page, '9', '0.2');
    await page.reload();
    await page.waitForTimeout(300);
    expect(events(page).length).toBe(before);
  });
});

/* ---------------- install & offline ---------------- */

test.describe('install & offline', () => {
  test('manifest, icons and a service worker are in place', async ({ page }) => {
    await start(page);
    const manifest = await page.locator('link[rel=manifest]').getAttribute('href');
    const res = await page.request.get(new URL(manifest!, page.url()).href);
    const json = await res.json();
    expect(json.name).toBe('Sick Day Helper');
    expect(json.icons.length).toBeGreaterThanOrEqual(3);
    expect(await page.evaluate(async () => !!(await navigator.serviceWorker.ready).active)).toBe(true);
  });

  test('opens offline after the first visit', async ({ page, context }) => {
    await start(page);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload(); // now controlled by the service worker, assets cached
    await expect(page.getByText('Any danger signs?')).toBeVisible();
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText('Any danger signs?')).toBeVisible();
    await context.setOffline(false);
  });

  test('Setup shows how to add the app to the home screen', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Setup' }).click();
    await expect(page.getByText('Add to home screen', { exact: true })).toBeVisible();
  });
});

/* ---------------- native feel ---------------- */

test.describe('native feel', () => {
  /** Every visible text element is unselectable, and double-clicking text selects nothing. */
  async function expectNoSelectableText(page: Page) {
    const selectable = await page.evaluate(() =>
      [...document.querySelectorAll('body *')]
        .filter((el) => {
          if (el.closest('input, textarea')) return false;
          const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
          const r = el.getBoundingClientRect();
          return own && r.width > 0 && r.height > 0 && getComputedStyle(el).userSelect !== 'none';
        })
        .map((el) => el.textContent!.trim().slice(0, 30)),
    );
    expect(selectable).toEqual([]);
    const target = page.locator('main').getByText(/\w{4,}/).first();
    await target.dblclick();
    expect(await page.evaluate(() => window.getSelection()!.toString())).toBe('');
  }

  test('no text can be selected on any screen; fields still take text', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expectNoSelectableText(page); // consent screen
    await page.getByRole('button', { name: 'I understand' }).click();
    await expectNoSelectableText(page); // setup
    await page.getByLabel('Total daily dose in units').fill('30');
    expect(await page.getByLabel('Total daily dose in units').evaluate((e) => getComputedStyle(e).userSelect)).not.toBe('none');
    await page.getByRole('button', { name: 'Save' }).click();
    await expectNoSelectableText(page); // check: danger signs
    await answerNo(page);
    await expectNoSelectableText(page); // check: numbers
    await enterNumbers(page, '15', '1.0');
    await whatToDo(page);
    await expectNoSelectableText(page); // result
    await page.getByRole('button', { name: 'Save' }).click();
    await expectNoSelectableText(page); // log
  });
});

/* ---------------- updates ---------------- */

test.describe('app updates', () => {
  test.use({ serviceWorkers: 'block' }); // so page.route sees the version check
  /** Pretend a new build was deployed: the version check sees a different script name. */
  const deployNewBuild = (page: Page) =>
    page.route(/\/\?v=\d+$/, (r) =>
      r.fulfill({ contentType: 'text/html', body: '<script type="module" src="./assets/index-NEWBUILD1.js"></script>' }),
    );
  const comeBack = (page: Page) =>
    page.evaluate(() => {
      (window as unknown as { stale: boolean }).stale = true; // gone after a reload
      document.dispatchEvent(new Event('visibilitychange'));
    });
  const reloaded = (page: Page) =>
    page.evaluate(() => !(window as unknown as { stale?: boolean }).stale).catch(() => false); // mid-navigation

  test('nothing being entered: refreshes to the new version by itself, once', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Log' }).click();
    await deployNewBuild(page);
    await comeBack(page);
    await expect.poll(() => reloaded(page)).toBe(true);
    // the server still says "new build" but this page is what we got: no reload loop
    await comeBack(page);
    await page.waitForTimeout(500);
    expect(await reloaded(page)).toBe(false);
  });

  test('same version: no refresh', async ({ page }) => {
    await start(page);
    await comeBack(page);
    await page.waitForTimeout(500);
    expect(await reloaded(page)).toBe(false);
  });

  test('in the middle of a check: asks with “Refresh now” instead of reloading', async ({ page }) => {
    await start(page);
    await answerNo(page);
    await page.getByLabel(/glucose/i).first().fill('12');
    await deployNewBuild(page);
    await comeBack(page);
    const popup = page.getByRole('alertdialog', { name: 'New version available' });
    await expect(popup).toBeVisible();
    expect(await reloaded(page)).toBe(false);
    await popup.getByRole('button', { name: 'Later' }).click();
    await expect(popup).toHaveCount(0);
    await comeBack(page);
    await page.getByRole('button', { name: 'Refresh now' }).click();
    await expect.poll(() => reloaded(page)).toBe(true);
  });
});

test('version checks go to the network and are not kept in the offline cache', async ({ page }) => {
  await start(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // now controlled by the service worker
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(800);
  const keys = await page.evaluate(async () => (await (await caches.open('sickday-v1')).keys()).map((r) => r.url));
  expect(keys.some((k) => k.includes('?v='))).toBe(false);
  expect(keys.some((k) => /assets\/index-[\w-]+\.js$/.test(k))).toBe(true);
});

/* ---------------- feedback ---------------- */

test.describe('feedback', () => {
  type Sent = { note: string; category: string | null; contact: string; screenshot: string | null; context: Record<string, unknown> };
  /** Fake feedback Worker: records what the app sends; `fail` makes it answer 500. */
  const worker = async (page: Page, opts: { fail?: () => boolean } = {}) => {
    const got: Sent[] = [];
    await page.route('https://feedback.test/**', async (route) => {
      const req = route.request();
      const cors = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'content-type',
        'access-control-allow-methods': 'POST, OPTIONS',
      };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (opts.fail?.()) return route.fulfill({ status: 500, headers: cors, body: 'nope' });
      got.push(JSON.parse(req.postData() ?? '{}'));
      await route.fulfill({ status: 200, headers: cors, body: '{"ok":true}' });
    });
    return got;
  };
  const sheet = (page: Page) => page.getByRole('dialog', { name: 'Send feedback' });

  test('bookmark on every tab → screenshot + note → sent to the team, with a thank-you', async ({ page }) => {
    const got = await worker(page);
    await start(page);
    for (const tab of ['Log', 'Setup', 'Check']) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      await expect(page.getByRole('button', { name: 'Send feedback' })).toBeVisible();
    }
    await page.getByRole('button', { name: 'Send feedback' }).click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).getByRole('img', { name: 'Screenshot of the app' })).toBeVisible();
    await expect(sheet(page).getByRole('button', { name: 'Send' })).toBeDisabled();
    await sheet(page).getByRole('button', { name: 'Confusing' }).click();
    await sheet(page).getByLabel('Your feedback').fill('The ketone box was hard to find');
    await sheet(page).getByRole('button', { name: 'Send' }).click();
    await expect(page.getByText('Thanks for the feedback!')).toBeVisible();
    await expect(sheet(page)).toHaveCount(0, { timeout: 5000 });

    expect(got).toHaveLength(1);
    expect(got[0].note).toBe('The ketone box was hard to find');
    expect(got[0].category).toBe('confusing');
    expect(got[0].screenshot).toMatch(/^data:image\/jpeg;base64,/);
    expect(got[0].context).toMatchObject({ screen: 'check', theme: 'light' });
    expect(String(got[0].context.build)).toMatch(/^index-/);
    // analytics only says that feedback was sent, never what it said
    const ev = events(page).find((e) => e.event === 'feedback_sent')!;
    expect(ev.properties).toMatchObject({ category: 'confusing', has_screenshot: true, note_length: '<50' });
    expect(JSON.stringify(events(page))).not.toContain('ketone box');
  });

  test('the sheet keeps one height while the screenshot loads', async ({ page }) => {
    await worker(page);
    await start(page);
    // sample the sheet's height every frame from the moment it appears
    await page.evaluate(() => {
      const w = window as unknown as { heights: number[] };
      w.heights = [];
      const tick = () => {
        const d = document.querySelector<HTMLElement>('[role="dialog"]');
        if (d) w.heights.push(d.offsetHeight);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.getByRole('button', { name: 'Send feedback' }).click();
    await expect(sheet(page).getByRole('button', { name: 'View screenshot' })).toBeVisible();
    await page.waitForTimeout(300);
    const heights = await page.evaluate(() => (window as unknown as { heights: number[] }).heights);
    expect(heights.length).toBeGreaterThan(3);
    expect(new Set(heights).size).toBe(1);
  });

  test('screenshot can be left out', async ({ page }) => {
    const got = await worker(page);
    await start(page);
    await page.getByRole('button', { name: 'Send feedback' }).click();
    await sheet(page).getByRole('button', { name: 'Remove screenshot' }).click();
    await expect(sheet(page)).toContainText('Screenshot left out');
    await sheet(page).getByLabel('Your feedback').fill('Love the reminders');
    await sheet(page).getByLabel('Email for a reply (optional)').fill('parent@example.com');
    await sheet(page).getByRole('button', { name: 'Send' }).click();
    await expect(page.getByText('Thanks for the feedback!')).toBeVisible();
    expect(got[0].screenshot).toBeNull();
    expect(got[0].contact).toBe('parent@example.com');
  });

  test('sending fails → message, the note is kept, retry works', async ({ page }) => {
    let fail = true;
    const got = await worker(page, { fail: () => fail });
    await start(page);
    (page as unknown as { _errors: string[] })._errors.length = 0;
    await page.getByRole('button', { name: 'Send feedback' }).click();
    await sheet(page).getByLabel('Your feedback').fill('Crashed when saving');
    await sheet(page).getByRole('button', { name: 'Send' }).click();
    await expect(sheet(page).getByRole('alert')).toContainText('Couldn’t send');
    await expect(sheet(page).getByLabel('Your feedback')).toHaveValue('Crashed when saving');
    fail = false;
    await sheet(page).getByRole('button', { name: 'Send' }).click();
    await expect(page.getByText('Thanks for the feedback!')).toBeVisible();
    expect(got).toHaveLength(1);
    // the failed request is logged by the browser; that's expected here
    (page as unknown as { _errors: string[] })._errors.length = 0;
  });

  test('closing keeps the draft; the bookmark can be dragged out of the way', async ({ page }) => {
    await worker(page);
    await start(page);
    const tab = page.getByRole('button', { name: 'Send feedback' });
    await tab.click();
    await sheet(page).getByLabel('Your feedback').fill('half a thought');
    await sheet(page).getByRole('button', { name: 'Close' }).click();
    await expect(sheet(page)).toHaveCount(0);
    await tab.click();
    await expect(sheet(page).getByLabel('Your feedback')).toHaveValue('half a thought');
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    await expect(tab).toHaveCSS('opacity', '1');
    await page.waitForTimeout(350); // bookmark slides back in

    const before = (await tab.boundingBox())!;
    await page.mouse.move(before.x + 15, before.y + 40);
    await page.mouse.down();
    await page.mouse.move(before.x + 15, before.y - 160, { steps: 8 });
    await page.mouse.up();
    const after = (await tab.boundingBox())!;
    expect(before.y - after.y).toBeGreaterThan(140);
    await expect(sheet(page)).toHaveCount(0); // a drag doesn't open it
    await page.reload();
    expect(Math.abs((await tab.boundingBox())!.y - after.y)).toBeLessThan(3); // remembered
  });
});
