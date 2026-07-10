const cron = require('node-cron');
const db = require('../db/db');
const { sendTelegramMessage } = require('./telegram');
const { todayStr } = require('../utils/date');

const TYPE_LABELS = {
  kredi_karti: 'Kredi Kartı',
  cek: 'Çek',
  elden: 'Elden Ödeme',
  diger: 'Diğer',
};

function daysBetween(a, b) {
  const ms = new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00');
  return Math.round(ms / 86400000);
}

async function runReminderCheck() {
  const settings = db.prepare('SELECT days_before FROM reminder_settings WHERE id = 1').get();
  const windows = (settings.days_before || '3,1,0')
    .split(',')
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => !Number.isNaN(n));

  const today = todayStr();
  const pending = db
    .prepare(
      `SELECT i.*, p.title, p.type, p.vendor
       FROM installments i JOIN payments p ON p.id = i.payment_id
       WHERE i.status = 'pending'`
    )
    .all();

  const alreadySent = new Set(
    db.prepare('SELECT installment_id, window_days FROM notification_log').all()
      .map((r) => `${r.installment_id}:${r.window_days}`)
  );

  for (const inst of pending) {
    const diff = daysBetween(today, inst.due_date);
    if (!windows.includes(diff)) continue;
    const key = `${inst.id}:${diff}`;
    if (alreadySent.has(key)) continue;

    const label = TYPE_LABELS[inst.type] || inst.type;
    const when = diff === 0 ? 'BUGÜN' : `${diff} gün sonra (${inst.due_date})`;
    const text =
      `💰 <b>Ödeme Hatırlatma</b>\n` +
      `${label}: ${inst.title}${inst.vendor ? ' — ' + inst.vendor : ''}\n` +
      `Taksit #${inst.seq} — ${inst.amount.toFixed(2)} ₺\n` +
      `Vade: ${when}`;

    await sendTelegramMessage(text);
    db.prepare(
      'INSERT OR IGNORE INTO notification_log (installment_id, window_days) VALUES (?, ?)'
    ).run(inst.id, diff);
  }
}

function startReminderCron() {
  // Her gün saat 09:00'da çalışır
  cron.schedule('0 9 * * *', () => {
    runReminderCheck().catch((err) => console.error('[reminder] hata:', err));
  });
}

module.exports = { startReminderCron, runReminderCheck };
