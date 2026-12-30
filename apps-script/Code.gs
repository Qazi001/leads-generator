/**
 * Outreach automation for the "Leads 2026" Google Sheet.
 * Sends from qazi.awkum@gmail.com only (refuses to run from any other account).
 *
 * Daily (Mon-Fri, 14:00 UK time = 9:00 New York = 18:00 Dubai):
 *   1. checkReplies()  - marks leads that replied / bounced / said no
 *   2. sendFollowUps() - one polite follow-up after 4 days with no reply
 *   3. sendNewEmails() - first emails to new leads, up to the daily limit
 * Total emails per day (follow-ups + new) never exceeds DAILY_LIMIT.
 */

const CONFIG = {
  SENDER: 'qazi.awkum@gmail.com',
  SENDER_NAME: 'Qazi Farhan',
  PORTFOLIO: 'https://qazifarhan.vercel.app',
  LOGO: 'https://raw.githubusercontent.com/Qazi001/leads-generator/main/assets/logo.png',
  DAILY_LIMIT: 20,
  FOLLOWUP_AFTER_DAYS: 4,
  TABS: ['UK Leads', 'USA Leads', 'Canada Leads', 'UAE Leads'],
  SEND_HOUR_UK: 14,
  SKIP_WEEKENDS: true,
  GAP_MS: [6000, 12000] // random pause between emails, looks less like bulk mail
};

// Column numbers (1-based) - must match the sheet layout
const COL = {
  EMAIL_FLAG: 3, NAME: 4, CITY: 6, SITE: 8, ISSUES: 12, CONCEPT: 20, FEATURE: 27, BOT: 28,
  EMAIL: 13, PRIORITY: 19,
  SUBJECT: 21, BODY: 22, STATUS: 24, NOTES: 25, DOMAIN: 26,
  EMAILED_ON: 31, FOLLOWUP_ON: 32, REPLY: 33
};
const LAST_COL = 33;

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Outreach')
    .addItem('1) Setup daily automation (run once)', 'setup')
    .addItem('Send a test email to myself', 'sendTestEmail')
    .addItem('Send a test follow-up to myself', 'sendTestFollowUp')
    .addSeparator()
    .addItem('Run today\'s outreach now', 'dailyRun')
    .addItem('Only check replies', 'checkReplies')
    .addItem('Stop daily automation', 'removeTriggers')
    .addToUi();
}

function assertSender_() {
  const me = Session.getEffectiveUser().getEmail();
  if (me.toLowerCase() !== CONFIG.SENDER.toLowerCase()) {
    throw new Error('Stopped: this script must run from ' + CONFIG.SENDER + ' but it is running as ' + me +
      '. Open the sheet while signed in to ' + CONFIG.SENDER + ' and authorise the script there.');
  }
}

function setup() {
  assertSender_();
  removeTriggers();
  ScriptApp.newTrigger('dailyRun').timeBased().everyDays(1)
    .atHour(CONFIG.SEND_HOUR_UK).inTimezone('Europe/London').create();
  SpreadsheetApp.getUi().alert('Done. Outreach will run every weekday around ' + CONFIG.SEND_HOUR_UK +
    ':00 UK time from ' + CONFIG.SENDER + ' (max ' + CONFIG.DAILY_LIMIT + ' emails/day).');
}

function removeTriggers() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
}

function sendTestEmail() {
  assertSender_();
  const sh = SpreadsheetApp.getActive().getSheetByName(CONFIG.TABS[0]);
  const row = sh.getRange(2, 1, 1, LAST_COL).getValues()[0];
  GmailApp.sendEmail(CONFIG.SENDER, '[TEST] ' + row[COL.SUBJECT - 1], ensurePortfolio_(row[COL.BODY - 1]),
    { name: CONFIG.SENDER_NAME, htmlBody: firstHtml_(row) });
  SpreadsheetApp.getUi().alert('Test email sent to ' + CONFIG.SENDER + '. Check your inbox.');
}

function sendTestFollowUp() {
  assertSender_();
  const sh = SpreadsheetApp.getActive().getSheetByName(CONFIG.TABS[0]);
  const row = sh.getRange(2, 1, 1, LAST_COL).getValues()[0];
  GmailApp.sendEmail(CONFIG.SENDER, '[TEST] Re: ' + row[COL.SUBJECT - 1], 'Follow-up test (HTML version)',
    { name: CONFIG.SENDER_NAME, htmlBody: followHtml_(row) });
  SpreadsheetApp.getUi().alert('Test follow-up sent to ' + CONFIG.SENDER + '.');
}

function dailyRun() {
  assertSender_();
  const day = Utilities.formatDate(new Date(), 'Europe/London', 'u'); // 6 = Sat, 7 = Sun
  if (CONFIG.SKIP_WEEKENDS && (day === '6' || day === '7')) return;
  checkReplies();
  let budget = Math.min(CONFIG.DAILY_LIMIT, MailApp.getRemainingDailyQuota());
  budget -= sendFollowUps(budget);
  sendNewEmails(budget);
}

// ---------- helpers ----------
function firstEmail_(cell) {
  const m = String(cell || '').match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  return m ? m[0] : '';
}
function ensurePortfolio_(body) {
  body = String(body || '');
  return body.indexOf(CONFIG.PORTFOLIO) >= 0 ? body : body + '\n\nPortfolio: ' + CONFIG.PORTFOLIO;
}
function pause_() {
  const [a, b] = CONFIG.GAP_MS;
  Utilities.sleep(a + Math.floor(Math.random() * (b - a)));
}
function rows_(tab) {
  const sh = SpreadsheetApp.getActive().getSheetByName(tab);
  if (!sh || sh.getLastRow() < 2) return { sh, data: [] };
  return { sh, data: sh.getRange(2, 1, sh.getLastRow() - 1, LAST_COL).getValues() };
}
function toDate_(v) { return v instanceof Date ? v : new Date(String(v).replace(' ', 'T')); }
function stamp_() { return Utilities.formatDate(new Date(), 'Europe/London', 'yyyy-MM-dd HH:mm'); }

// ---------- 1. new emails ----------
function sendNewEmails(budget) {
  if (budget <= 0) return 0;
  const rank = { High: 0, Medium: 1, Low: 2 };
  const perTab = CONFIG.TABS.map(tab => {
    const { sh, data } = rows_(tab);
    const list = [];
    data.forEach((r, i) => {
      const to = firstEmail_(r[COL.EMAIL - 1]);
      if (r[COL.EMAIL_FLAG - 1] === 'YES' && r[COL.STATUS - 1] === 'Not contacted' && to &&
          !r[COL.EMAILED_ON - 1] && r[COL.SUBJECT - 1] && r[COL.BODY - 1]) {
        list.push({ sh, row: i + 2, to, r, p: rank[r[COL.PRIORITY - 1]] ?? 3 });
      }
    });
    return list.sort((a, b) => a.p - b.p);
  });
  // take leads in turn from each country so every tab gets emails
  const queue = [];
  while (queue.length < budget && perTab.some(l => l.length)) {
    perTab.forEach(l => { if (l.length && queue.length < budget) queue.push(l.shift()); });
  }
  let sent = 0;
  queue.forEach(job => {
    try {
      GmailApp.sendEmail(job.to, job.r[COL.SUBJECT - 1], ensurePortfolio_(job.r[COL.BODY - 1]),
        { name: CONFIG.SENDER_NAME, htmlBody: firstHtml_(job.r) });
      job.sh.getRange(job.row, COL.STATUS).setValue('Emailed');
      job.sh.getRange(job.row, COL.EMAILED_ON).setValue(stamp_());
      sent++;
      pause_();
    } catch (e) {
      job.sh.getRange(job.row, COL.NOTES).setValue('Send failed: ' + e.message);
    }
  });
  return sent;
}

// ---------- 2. follow-ups ----------
function sendFollowUps(budget) {
  if (budget <= 0) return 0;
  const cutoff = Date.now() - CONFIG.FOLLOWUP_AFTER_DAYS * 86400000;
  let sent = 0;
  CONFIG.TABS.forEach(tab => {
    const { sh, data } = rows_(tab);
    data.forEach((r, i) => {
      if (sent >= budget) return;
      const emailedOn = r[COL.EMAILED_ON - 1];
      if (r[COL.STATUS - 1] !== 'Emailed' || !emailedOn || r[COL.FOLLOWUP_ON - 1]) return;
      if (toDate_(emailedOn).getTime() > cutoff) return;
      const to = firstEmail_(r[COL.EMAIL - 1]);
      if (!to) return;
      const name = r[COL.NAME - 1], dom = r[COL.DOMAIN - 1];
      const body =
        'Hi ' + name + ' team,\n\n' +
        'Just a quick follow-up on my email about ' + dom + '. I know you\'re busy, so I\'ll keep it short.\n\n' +
        'Would you like a free homepage demo? I can design one for you, so you can see what a modern, mobile-friendly ' +
        'version of your site would look like - no cost and no obligation. Just reply "demo". And if we end up working together, the AI ' +
        'chatbot is still yours as a complimentary gift.\n\n' +
        'You can see my recent work here: ' + CONFIG.PORTFOLIO + '\n\n' +
        'Would that be useful?\n\nBest regards,\nQazi Farhan\nFull-Stack Developer (websites & AI chatbots)\n' +
        CONFIG.PORTFOLIO + '\n\nP.S. If this isn\'t for you, just reply "no thanks" and I won\'t email again.';
      try {
        GmailApp.sendEmail(to, 'Re: ' + r[COL.SUBJECT - 1], body,
          { name: CONFIG.SENDER_NAME, htmlBody: followHtml_(r) });
        sh.getRange(i + 2, COL.STATUS).setValue('Follow-up sent');
        sh.getRange(i + 2, COL.FOLLOWUP_ON).setValue(stamp_());
        sent++;
        pause_();
      } catch (e) {
        sh.getRange(i + 2, COL.NOTES).setValue('Follow-up failed: ' + e.message);
      }
    });
  });
  return sent;
}

// ---------- 3. replies, bounces, opt-outs ----------
function checkReplies() {
  assertSender_();
  CONFIG.TABS.forEach(tab => {
    const { sh, data } = rows_(tab);
    data.forEach((r, i) => {
      const st = r[COL.STATUS - 1];
      if (st !== 'Emailed' && st !== 'Follow-up sent') return;
      const to = firstEmail_(r[COL.EMAIL - 1]);
      if (!to || !r[COL.EMAILED_ON - 1]) return;
      const since = Utilities.formatDate(toDate_(r[COL.EMAILED_ON - 1]), 'Europe/London', 'yyyy/MM/dd');
      // Owners often reply from a personal address (e.g. Gmail on their phone), so also match the
      // business name in the subject: the demo button and normal replies both carry it.
      const nm = String(r[COL.NAME - 1] || '').replace(/["()]/g, ' ').trim();
      const q = '(from:' + to + (nm ? ' OR subject:"' + nm + '"' : '') + ')' +
        ' -from:me -from:mailer-daemon -from:postmaster after:' + since;
      const replies = GmailApp.search(q, 0, 1);
      if (replies.length) {
        const msg = replies[0].getMessages().pop();
        const text = replyOnly_(msg.getPlainBody()).slice(0, 400);
        const subj = msg.getSubject() || '';
        const no = NO_RE.test(text);
        const demo = !no && (DEMO_RE.test(text) || /send me the free demo/i.test(subj));
        const status = no ? 'Not interested' : (demo ? 'Demo requested' : 'Replied');
        sh.getRange(i + 2, COL.STATUS).setValue(status);
        const from = msg.getFrom();
        sh.getRange(i + 2, COL.REPLY).setValue(stamp_() + ' (from ' + from + '): ' + text.replace(/\s+/g, ' ').slice(0, 200));
        if (!no) {  // tell Qazi straight away
          GmailApp.sendEmail(CONFIG.SENDER, (demo ? 'DEMO REQUESTED: ' : 'New reply: ') + r[COL.NAME - 1],
            r[COL.NAME - 1] + ' (' + r[COL.DOMAIN - 1] + ', ' + tab + ', row ' + (i + 2) + ') replied from ' + from + ':\n\n' + text +
            (demo ? '\n\nThey want a free homepage demo. Build it, then set Status to "Demo sent" in the sheet.' : ''),
            { name: 'Outreach bot' });
        }
        return;
      }
      const bounce = GmailApp.search('from:(mailer-daemon OR postmaster) "' + to + '" after:' + since, 0, 1);
      if (bounce.length) {
        sh.getRange(i + 2, COL.STATUS).setValue('Bounced');
        sh.getRange(i + 2, COL.REPLY).setValue('Email address does not work - use phone/WhatsApp');
      }
    });
  });
}

// Reply classification. Only the client's own words are checked: the quoted copy of our email
// below their reply also says "free demo", so it must be cut off first.
const NO_RE = /\bno\b[ ,.!]*thank|not interested|not at this time|not right now|no need|not looking|we('| a)re (good|all set|fine|happy|ok)|all set|pass on this|unsubscribe|remove (me|us)|\bstop\b|do ?n[o']?t (email|contact|need|want)|no longer|\bnope\b/i;
const DEMO_RE = /\bdemo\b|mock-?up|send (it|me|one|over)|\byes\b|interested|\bsure\b|show me|go ahead|let'?s see|sounds good|please do/i;

function replyOnly_(body) {
  const lines = String(body || '').split(/\r?\n/);
  const out = [];
  for (const l of lines) {
    if (/^\s*>/.test(l)) break;                                   // quoted text
    if (/^\s*On .{4,200}wrote:\s*$/i.test(l)) break;              // "On <date>, X wrote:"
    if (/^\s*-{2,}\s*(Original|Forwarded) Message/i.test(l)) break;
    if (/^\s*From:\s.+/i.test(l) && out.length) break;            // Outlook-style header
    if (/^\s*Sent from my /i.test(l)) break;
    out.push(l);
  }
  return out.join('\n').trim();
}

// ---------- email design (HTML) ----------
// Plain-text version (column V) is always sent too, for mail apps that do not show HTML.
const C = { ink: '#1f2933', soft: '#52606d', line: '#e4e7eb', bg: '#f5f3ef', accent: '#0f766e', warm: '#b45309' };

function esc_(t) {
  return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function btn_(href, label, solid) {
  const st = solid
    ? 'background:' + C.accent + ';color:#ffffff;border:1px solid ' + C.accent + ';'
    : 'background:#ffffff;color:' + C.accent + ';border:1px solid ' + C.accent + ';';
  return '<a href="' + esc_(href) + '" style="' + st + 'display:inline-block;padding:11px 20px;border-radius:6px;' +
    'font-weight:600;font-size:14px;text-decoration:none;margin:4px 8px 4px 0">' + label + '</a>';  // label: fixed text
}
function p_(html, extra) {
  return '<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:' + C.ink + ';' + (extra || '') + '">' + html + '</p>';
}
function shell_(inner) {
  return '<!DOCTYPE html><html><body style="margin:0;padding:0;background:' + C.bg + '">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + C.bg + ';padding:24px 12px">' +
    '<tr><td align="center">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;' +
    'border:1px solid ' + C.line + ';border-radius:10px;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif">' +
    '<tr><td style="padding:18px 32px;border-bottom:1px solid ' + C.line + '">' +
    '<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="vertical-align:middle;padding-right:10px">' +
    '<img src="' + CONFIG.LOGO + '" width="26" height="26" alt="QF" style="display:block;border:0;border-radius:6px"></td>' +
    '<td style="vertical-align:middle;font-size:13px;letter-spacing:.04em;color:' + C.soft + '"><b style="color:' + C.ink +
    '">Qazi Farhan</b> &nbsp;&middot;&nbsp; Websites &amp; AI chatbots</td></tr></table></td></tr>' +
    '<tr><td style="padding:28px 32px 8px">' + inner + '</td></tr>' +
    '</table></td></tr></table></body></html>';
}
function signature_() {
  return '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px"><tr>' +
    '<td width="48" style="width:48px;vertical-align:middle"><img src="' + CONFIG.LOGO + '" width="48" height="48" alt="QF" ' +
    'style="display:block;width:48px;height:48px;border:0;border-radius:11px"></td>' +
    '<td style="padding-left:12px;font-size:14px;line-height:1.5;color:' + C.ink + '">' +
    '<b>Qazi Farhan</b><br><span style="color:' + C.soft + '">Full-Stack Developer &middot; websites &amp; AI chatbots</span><br>' +
    '<a href="' + CONFIG.PORTFOLIO + '" style="color:' + C.accent + ';text-decoration:none">' +
    CONFIG.PORTFOLIO.replace(/^https?:\/\//, '') + '</a></td></tr></table>';
}
function footer_(text) {
  return '<p style="margin:0;padding:16px 0 24px;border-top:1px solid ' + C.line + ';font-size:12px;line-height:1.5;color:' +
    C.soft + '">' + text + '</p>';
}

function demoBox_(name) {
  const mail = 'mailto:' + CONFIG.SENDER + '?subject=' + encodeURIComponent('Yes, send me the free demo - ' + name) +
    '&body=' + encodeURIComponent('Hi Qazi, yes please, I would like to see a free homepage demo for ' + name + '.');
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;border:1px solid ' +
    C.line + ';border-radius:8px"><tr><td style="padding:18px 20px">' +
    '<div style="font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:' + C.accent +
    ';margin-bottom:6px">Free demo, no obligation</div>' +
    '<div style="font-size:15px;line-height:1.5;color:' + C.ink + ';margin-bottom:12px">Would you like to see what your new ' +
    'website could look like? I can design a <b>free homepage demo for ' + esc_(name) + '</b> using your own photos and ' +
    'details, before you decide anything. Just reply <b>"demo"</b> and I\'ll send it over within 2-3 days.</div>' +
    btn_(mail, 'Yes, send me the free demo &rarr;', true) + '</td></tr></table>';
}

function firstHtml_(r) {
  const name = esc_(r[COL.NAME - 1]), dom = esc_(r[COL.DOMAIN - 1]), city = esc_(r[COL.CITY - 1]);
  const site = String(r[COL.SITE - 1] || '');
  const concept = '';  // never send a ready-made concept: offer a demo, build it only when they ask
  const feature = esc_(r[COL.FEATURE - 1] || 'online enquiries/booking and clear service pages');
  const bot = esc_(r[COL.BOT - 1] || 'your services, opening hours and bookings');
  const issues = String(r[COL.ISSUES - 1] || '').split('\n').map(l => l.replace(/^-\s*/, '').trim()).filter(Boolean);

  const list = issues.map((t, k) =>
    '<tr><td style="vertical-align:top;padding:7px 10px 7px 0"><span style="display:inline-block;width:8px;height:8px;' +
    'border-radius:4px;background:' + C.warm + ';margin-top:7px"></span></td>' +
    '<td style="padding:7px 0;font-size:14px;line-height:1.5;color:' + C.ink + ';' +
    (k < issues.length - 1 ? 'border-bottom:1px solid #f3e3c7' : '') + '">' +
    esc_(t) + '</td></tr>').join('');

  let h = p_('Hi ' + name + ' team,');
  h += p_('I came across <a href="' + esc_(site) + '" style="color:' + C.accent + '">' + dom + '</a> while looking at local ' +
    'businesses in ' + city + ', and noticed a few things that are probably costing you customers:');
  if (list) {
    h += '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;background:#fffbf5;' +
      'border:1px solid #f3e3c7;border-radius:8px;padding:6px 16px">' +
      '<tr><td colspan="2" style="padding:8px 0 4px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;' +
      'color:' + C.warm + '">What I noticed on ' + dom + '</td></tr>' + list + '</table>';
  }
  if (concept) {
    h += '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border:1px solid ' +
      C.line + ';border-radius:8px"><tr><td style="padding:18px 20px">' +
      '<div style="font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:' + C.accent +
      ';margin-bottom:6px">Made for you</div>' +
      '<div style="font-size:15px;line-height:1.5;color:' + C.ink + ';margin-bottom:12px">I\'ve already put together a homepage ' +
      'concept to show what your new site could look like.</div>' + btn_(concept, 'View your homepage concept &rarr;', true) +
      '</td></tr></table>';
  }
  h += p_('I\'m Qazi Farhan, a full-stack developer. I build fast, modern, mobile-friendly websites for local businesses, with ' +
    feature + '.');
  h += '<div style="margin:0 0 22px">' + btn_(CONFIG.PORTFOLIO, 'See my work', false) + '</div>';
  if (!concept) h += demoBox_(r[COL.NAME - 1]);
  h += '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;background:#ecfdf5;' +
    'border:1px solid #a7f3d0;border-radius:8px"><tr>' +
    '<td style="padding:16px 0 16px 18px;vertical-align:top;font-size:24px;width:36px">&#127873;</td>' +
    '<td style="padding:16px 18px 16px 10px;font-size:14px;line-height:1.55;color:' + C.ink + '">' +
    '<b style="color:#065f46">Complimentary gift: your own AI chatbot</b><br>If we work together on your new website, I\'ll ' +
    'also build you an AI chatbot, free of charge. It answers customer questions about ' + bot + ' 24/7 and captures ' +
    'enquiries while you\'re busy.</td></tr></table>';
  h += p_(concept
    ? '<b>Would you be open to a quick 10-minute call this week?</b> Just reply to this email with a time that suits you.'
    : 'Or if you prefer, we can have a quick 10-minute call this week. Just reply with a time that suits you.');
  h += p_('Best regards,', 'margin-bottom:6px');
  h += signature_();
  h += footer_('P.S. If this isn\'t of interest, just reply "no thanks" and I won\'t contact you again.');
  return shell_(h);
}

function followHtml_(r) {
  const name = esc_(r[COL.NAME - 1]), dom = esc_(r[COL.DOMAIN - 1]);
  const concept = '';  // never send a ready-made concept: offer a demo, build it only when they ask
  let h = p_('Hi ' + name + ' team,');
  h += p_('Just a quick follow-up on my email about <b>' + dom + '</b>. I know you\'re busy, so I\'ll keep it short.');
  if (concept) {
    h += p_('The homepage concept I made for you is still live, so you can have a look whenever you have a minute:');
    h += '<div style="margin:0 0 20px">' + btn_(concept, 'View your homepage concept &rarr;', true) +
      btn_(CONFIG.PORTFOLIO, 'See my work', false) + '</div>';
  } else {
    h += demoBox_(r[COL.NAME - 1]);
    h += '<div style="margin:0 0 20px">' + btn_(CONFIG.PORTFOLIO, 'See my work', false) + '</div>';
  }
  h += p_('And if we end up working together, the <b>AI chatbot is still yours as a complimentary gift</b>.');
  h += p_('Would that be useful?');
  h += p_('Best regards,', 'margin-bottom:6px');
  h += signature_();
  h += footer_('P.S. If this isn\'t for you, just reply "no thanks" and I won\'t email again.');
  return shell_(h);
}
