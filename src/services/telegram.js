const db = require('../db/db');

async function sendTelegramMessage(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const settings = db.prepare('SELECT telegram_chat_id FROM reminder_settings WHERE id = 1').get();
  const chatId = settings && settings.telegram_chat_id;

  if (!token || !chatId) {
    console.warn('[telegram] TELEGRAM_BOT_TOKEN veya chat_id eksik, mesaj gönderilmedi.');
    return { ok: false, error: 'missing_config' };
  }

  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
  });
  const data = await res.json();
  if (!data.ok) console.error('[telegram] gönderim hatası:', data.description);
  return data;
}

module.exports = { sendTelegramMessage };
