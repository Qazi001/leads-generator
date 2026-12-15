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
  DAILY_LIMIT: 20,
  FOLLOWUP_AFTER_DAYS: 4,
  TABS: ['UK Leads', 'USA Leads', 'Canada Leads', 'UAE Leads'],
  SEND_HOUR_UK: 14,
  SKIP_WEEKENDS: true,
  GAP_MS: [6000, 12000] // random pause between emails, looks less like bulk mail
};

// Column numbers (1-based) - must match the sheet layout
const COL = {
  EMAIL_FLAG: 3, NAME: 4, DOMAIN_SITE: 8, EMAIL: 13, PRIORITY: 19,
  SUBJECT: 21, BODY: 22, STATUS: 24, NOTES: 25, DOMAIN: 26,
  EMAILED_ON: 31, FOLLOWUP_ON: 32, REPLY: 33
};
const LAST_COL = 33;

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Outreach')
    .addItem('1) Setup daily automation (run once)', 'setup')
    .addItem('Send a test email to myself', 'sendTestEmail')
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
    { name: CONFIG.SENDER_NAME });
  SpreadsheetApp.getUi().alert('Test email sent to ' + CONFIG.SENDER + '. Check your inbox.');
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
        { name: CONFIG.SENDER_NAME });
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
        'I\'d be happy to put together a free homepage mock-up for you, so you can see what a modern, mobile-friendly ' +
        'version of your site would look like - no cost and no obligation. And if we end up working together, the AI ' +
        'chatbot is still yours as a complimentary gift.\n\n' +
        'You can see my recent work here: ' + CONFIG.PORTFOLIO + '\n\n' +
        'Would that be useful?\n\nBest regards,\nQazi Farhan\nFull-Stack Developer (websites & AI chatbots)\n' +
        CONFIG.PORTFOLIO + '\n\nP.S. If this isn\'t for you, just reply "no thanks" and I won\'t email again.';
      try {
        GmailApp.sendEmail(to, 'Re: ' + r[COL.SUBJECT - 1], body, { name: CONFIG.SENDER_NAME });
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
      const replies = GmailApp.search('from:' + to + ' after:' + since, 0, 1);
      if (replies.length) {
        const msg = replies[0].getMessages().pop();
        const text = msg.getPlainBody().slice(0, 400);
        const no = /no thanks|not interested|unsubscribe|remove me|stop/i.test(text);
        sh.getRange(i + 2, COL.STATUS).setValue(no ? 'Not interested' : 'Replied');
        sh.getRange(i + 2, COL.REPLY).setValue(stamp_() + ': ' + text.replace(/\s+/g, ' ').slice(0, 200));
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
