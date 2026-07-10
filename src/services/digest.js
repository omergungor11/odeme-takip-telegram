const cron = require('node-cron');
const db = require('../db/db');
const { sendTelegramMessage } = require('./telegram');
const { todayStr, toDateStr } = require('../utils/date');

const TYPE_LABELS = {
  kredi_karti: 'Kredi Kartı',
  cek: 'Çek',
  elden: 'Elden Ödeme',
  diger: 'Diğer',
};

const WEEKDAYS_TR = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const MONTHS_TR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

function formatTr(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return `${d.getDate()} ${MONTHS_TR[d.getMonth()]}`;
}

function formatTrWithDay(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return `${WEEKDAYS_TR[d.getDay()]} ${d.getDate()} ${MONTHS_TR[d.getMonth()]}`;
}

function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}

function daysBetween(a, b) {
  const ms = new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00');
  return Math.round(ms / 86400000);
}

function fetchInstallments(where, params = []) {
  return db
    .prepare(
      `SELECT i.*, p.title, p.type, p.vendor
       FROM installments i JOIN payments p ON p.id = i.payment_id
       WHERE i.status = 'pending' AND ${where}
       ORDER BY i.due_date`
    )
    .all(...params);
}

function amountStr(i) {
  return `${i.amount.toFixed(2)} ₺`;
}

function vendorStr(i) {
  return i.vendor ? ` — ${i.vendor}` : '';
}

function sum(rows) {
  return rows.reduce((s, r) => s + r.amount, 0);
}

function buildDailyDigest() {
  const today = todayStr();
  const weekEnd = addDays(today, 7);

  const todays = fetchInstallments('i.due_date = ?', [today]);
  const overdue = fetchInstallments('i.due_date < ?', [today]);
  const thisWeek = fetchInstallments('i.due_date > ? AND i.due_date <= ?', [today, weekEnd]);

  let msg = `📊 <b>Günlük Ödeme Özeti</b> — ${formatTrWithDay(today)}\n\n`;

  msg += `📅 <b>Bugünün Ödemeleri</b>\n`;
  msg += todays.length
    ? todays.map((i) => `• ${i.title}${vendorStr(i)} — <b>${amountStr(i)}</b> (Taksit #${i.seq})`).join('\n')
    : 'Bugün için ödeme yok ✅';
  msg += '\n\n';

  msg += `🔴 <b>Geciken Ödemeler!!</b>\n`;
  msg += overdue.length
    ? overdue
        .map((i) => `• ${i.title}${vendorStr(i)} — <b>${amountStr(i)}</b> — ${daysBetween(i.due_date, today)} gün gecikti`)
        .join('\n')
    : 'Geciken ödeme yok 👍';
  msg += '\n\n';

  msg += `📆 <b>Bu Haftanın Ödemeleri</b>\n`;
  msg += thisWeek.length
    ? thisWeek.map((i) => `• ${formatTrWithDay(i.due_date)}: ${i.title}${vendorStr(i)} — <b>${amountStr(i)}</b>`).join('\n')
    : 'Bu hafta başka ödeme yok.';

  const overdueTotal = sum(overdue);
  const pendingTotal = sum(todays) + sum(overdue) + sum(thisWeek);
  msg += `\n\n—\nToplam (bugün+geciken+bu hafta): <b>${pendingTotal.toFixed(2)} ₺</b>`;
  if (overdueTotal > 0) msg += `\n⚠️ Geciken toplam: <b>${overdueTotal.toFixed(2)} ₺</b>`;

  return msg;
}

function getWeekRange(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  const dow = d.getDay(); // 0=Paz
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const monday = addDays(dateStr, mondayOffset);
  const sunday = addDays(monday, 6);
  return { monday, sunday };
}

function buildWeeklyDigest() {
  const today = todayStr();
  const { monday, sunday } = getWeekRange(today);

  const weekInstallments = fetchInstallments('i.due_date >= ? AND i.due_date <= ?', [monday, sunday]);
  const overdue = fetchInstallments('i.due_date < ?', [today]);

  let msg = `🗓 <b>Haftalık Ödeme Planı</b> (${formatTr(monday)} – ${formatTr(sunday)})\n\n`;

  if (weekInstallments.length) {
    msg += `Bu hafta <b>${weekInstallments.length}</b> ödeme, toplam <b>${sum(weekInstallments).toFixed(2)} ₺</b> vadesi var:\n`;
    msg += weekInstallments
      .map((i) => `• ${formatTrWithDay(i.due_date)}: ${i.title}${vendorStr(i)} — <b>${amountStr(i)}</b>`)
      .join('\n');
  } else {
    msg += 'Bu hafta vadesi gelen ödeme yok 🎉';
  }

  if (overdue.length) {
    msg += `\n\n🔴 Geciken toplam: <b>${sum(overdue).toFixed(2)} ₺</b> (${overdue.length} adet)`;
  }

  return msg;
}

async function sendDailyDigest() {
  return sendTelegramMessage(buildDailyDigest());
}

async function sendWeeklyDigest() {
  return sendTelegramMessage(buildWeeklyDigest());
}

function startDigestCron() {
  // Her gün saat 08:00'de günlük özet
  cron.schedule('0 8 * * *', () => {
    sendDailyDigest().catch((err) => console.error('[digest] günlük özet hatası:', err));
  });
  // Her Pazartesi saat 08:15'te haftalık plan
  cron.schedule('15 8 * * 1', () => {
    sendWeeklyDigest().catch((err) => console.error('[digest] haftalık özet hatası:', err));
  });
}

module.exports = { buildDailyDigest, buildWeeklyDigest, sendDailyDigest, sendWeeklyDigest, startDigestCron };
