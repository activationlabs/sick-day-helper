/**
 * Sick Day Helper feedback receiver: a Google Apps Script web app.
 *
 * The app POSTs feedback (JSON sent as text/plain) to this script's ".../exec" address. The script checks it and
 * emails it, screenshot inline, from the Google Workspace account that deployed it. Optionally it also adds a row
 * to a Google Sheet as a running log.
 *
 * Settings live in Project Settings → Script properties (not in this file, which is in a public repo):
 *   FEEDBACK_TO  (required) where the email goes, e.g. the team inbox
 *   SHEET_ID     (optional) a Google Sheet id to log each message to (first sheet, a header row is added)
 *
 * Setup: see README.md next to this file.
 */

var CATEGORY_LABEL = { bug: 'Something’s wrong', confusing: 'Confusing', idea: 'Idea', love: 'Love it' };
var MAX_NOTE = 4000;
var MAX_SHOT = 3000000; // base64 chars (~2.2 MB image)
var MAX_PER_HOUR = 60; // across everyone: a cap on runaway sending, well under Gmail's daily quota
var EMAIL_RE = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;

function doPost(e) {
  try {
    var body;
    try {
      body = JSON.parse((e && e.postData && e.postData.contents) || '');
    } catch (err) {
      return reply_({ error: 'Expected JSON' });
    }
    var s = parseSubmission_(body);
    if (typeof s === 'string') return reply_({ error: s });

    var to = PropertiesService.getScriptProperties().getProperty('FEEDBACK_TO');
    if (!to) return reply_({ error: 'FEEDBACK_TO is not set' });
    if (!underHourlyCap_()) return reply_({ error: 'Too many requests' });

    var id = new Date().toISOString().replace(/[:.]/g, '-') + '-' + Utilities.getUuid().slice(0, 8);
    sendEmail_(s, to, id);
    try {
      logToSheet_(s, id);
    } catch (err) {
      console.error('sheet log failed', err); // the email went out; don't fail the user
    }
    return reply_({ ok: true, id: id });
  } catch (err) {
    console.error('feedback failed', err);
    return reply_({ error: 'Could not send feedback' });
  }
}

/** A quick check that the deployment is live: open the /exec address in a browser. */
function doGet() {
  var to = PropertiesService.getScriptProperties().getProperty('FEEDBACK_TO');
  return reply_({ ok: true, email: Boolean(to) });
}

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Checks and tidies a submission; returns an error message instead when it isn't acceptable. */
function parseSubmission_(b) {
  if (!b || typeof b !== 'object') return 'Expected JSON';
  var note = typeof b.note === 'string' ? b.note.trim().slice(0, MAX_NOTE) : '';
  var category = typeof b.category === 'string' && CATEGORY_LABEL.hasOwnProperty(b.category) ? b.category : null;
  if (!note && !category) return 'Empty feedback';
  var contact = typeof b.contact === 'string' && EMAIL_RE.test(b.contact.trim()) ? b.contact.trim().slice(0, 200) : '';
  var screenshot = null;
  if (typeof b.screenshot === 'string' && b.screenshot) {
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.screenshot)) return 'Bad screenshot';
    if (b.screenshot.length > MAX_SHOT) return 'Screenshot too large';
    screenshot = b.screenshot;
  }
  var context = {};
  if (b.context && typeof b.context === 'object') {
    Object.keys(b.context).slice(0, 20).forEach(function (k) {
      var v = b.context[k];
      if (['string', 'number', 'boolean'].indexOf(typeof v) >= 0) context[k.slice(0, 40)] = typeof v === 'string' ? v.slice(0, 300) : v;
    });
  }
  return { note: note, category: category, contact: contact, screenshot: screenshot, context: context };
}

function underHourlyCap_() {
  var cache = CacheService.getScriptCache();
  var key = 'count-' + Math.floor(Date.now() / 3600000);
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var n = Number(cache.get(key) || 0);
    if (n >= MAX_PER_HOUR) return false;
    cache.put(key, String(n + 1), 3700);
    return true;
  } finally {
    lock.releaseLock();
  }
}

function subjectFor_(s) {
  var first = s.note.split('\n')[0].slice(0, 60);
  var label = s.category ? CATEGORY_LABEL[s.category] : null;
  return 'Sick Day Helper feedback' + (label ? ' · ' + label : '') + (first ? ': ' + first + (s.note.length > first.length ? '…' : '') : '');
}

function esc_(t) {
  return String(t).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function textBody_(s, id) {
  var lines = [];
  if (s.category) lines.push('Type: ' + CATEGORY_LABEL[s.category], '');
  lines.push(s.note || '(no note)', '', s.contact ? 'Reply to: ' + s.contact : 'No reply email given.');
  lines.push(s.screenshot ? 'Screenshot attached.' : 'No screenshot.', '', '— Context —');
  Object.keys(s.context).forEach(function (k) {
    lines.push(k + ': ' + s.context[k]);
  });
  lines.push('id: ' + id);
  return lines.join('\n');
}

function htmlBody_(s, id) {
  var rows = Object.keys(s.context)
    .map(function (k) {
      return '<tr><td style="color:#6b7280;padding:2px 12px 2px 0">' + esc_(k) + '</td><td>' + esc_(s.context[k]) + '</td></tr>';
    })
    .join('');
  var label = s.category ? CATEGORY_LABEL[s.category] : null;
  return (
    '<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#111;max-width:640px">' +
    (label ? '<p><span style="background:#7c3aed;color:#fff;border-radius:999px;padding:3px 10px;font-size:13px">' + esc_(label) + '</span></p>' : '') +
    '<p style="font-size:16px;white-space:pre-wrap">' + (s.note ? esc_(s.note) : '<i>(no note)</i>') + '</p>' +
    '<p>' + (s.contact ? 'Reply to: <a href="mailto:' + esc_(s.contact) + '">' + esc_(s.contact) + '</a>' : 'No reply email given.') + '</p>' +
    (s.screenshot
      ? '<p><img src="cid:screenshot" alt="Screenshot" style="max-width:320px;border:1px solid #e5e7eb;border-radius:12px"></p>'
      : '<p style="color:#6b7280">No screenshot.</p>') +
    '<table style="font-size:12px;border-top:1px solid #e5e7eb;margin-top:16px;padding-top:8px">' + rows +
    '<tr><td style="color:#6b7280;padding-right:12px">id</td><td>' + esc_(id) + '</td></tr></table></div>'
  );
}

function sendEmail_(s, to, id) {
  var opts = { name: 'Sick Day Helper', htmlBody: htmlBody_(s, id) };
  if (s.contact) opts.replyTo = s.contact;
  if (s.screenshot) {
    var img = Utilities.newBlob(Utilities.base64Decode(s.screenshot.split(',')[1]), 'image/jpeg', 'screenshot.jpg');
    opts.inlineImages = { screenshot: img };
    opts.attachments = [img.copyBlob().setName('screenshot.jpg')];
  }
  MailApp.sendEmail(to, subjectFor_(s), textBody_(s, id), opts);
}

/** Sheet cells starting with = + - @ would run as formulas: keep them as text. */
function cell_(v) {
  return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v;
}

function logToSheet_(s, id) {
  var sheetId = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!sheetId) return;
  var sheet = SpreadsheetApp.openById(sheetId).getSheets()[0];
  if (sheet.getLastRow() === 0) sheet.appendRow(['Received', 'Type', 'Note', 'Reply email', 'Screen', 'Build', 'Screenshot', 'id']);
  sheet.appendRow([
    new Date(),
    s.category ? CATEGORY_LABEL[s.category] : '',
    cell_(s.note),
    cell_(s.contact),
    cell_(s.context.screen || ''),
    cell_(s.context.build || ''),
    s.screenshot ? 'yes (in the email)' : 'no',
    id,
  ]);
}

/** Run this once from the editor (▶ Run) to grant permissions and send yourself a test email. */
function testSend() {
  var res = doPost({ postData: { contents: JSON.stringify({ note: 'Test from the Apps Script editor', category: 'idea', context: { screen: 'editor' } }) } });
  console.log(res.getContent());
}
