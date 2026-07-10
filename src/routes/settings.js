const express = require('express');
const db = require('../db/db');
const { runReminderCheck } = require('../services/reminder');
const { sendDailyDigest, sendWeeklyDigest } = require('../services/digest');

const router = express.Router();

router.get('/settings', (req, res) => {
  const settings = db.prepare('SELECT * FROM reminder_settings WHERE id = 1').get();
  res.render('settings', { settings, message: null });
});

router.post('/settings', (req, res) => {
  const { days_before, telegram_chat_id } = req.body;
  db.prepare('UPDATE reminder_settings SET days_before = ?, telegram_chat_id = ? WHERE id = 1').run(
    days_before || '3,1,0',
    telegram_chat_id || null
  );
  const settings = db.prepare('SELECT * FROM reminder_settings WHERE id = 1').get();
  res.render('settings', { settings, message: 'Ayarlar kaydedildi.' });
});

router.post('/settings/test-reminder', async (req, res) => {
  await runReminderCheck();
  const settings = db.prepare('SELECT * FROM reminder_settings WHERE id = 1').get();
  res.render('settings', { settings, message: 'Hatırlatma kontrolü çalıştırıldı (uygun vade varsa Telegram\'a gönderildi).' });
});

router.post('/settings/test-daily-digest', async (req, res) => {
  await sendDailyDigest();
  const settings = db.prepare('SELECT * FROM reminder_settings WHERE id = 1').get();
  res.render('settings', { settings, message: 'Günlük özet Telegram\'a gönderildi.' });
});

router.post('/settings/test-weekly-digest', async (req, res) => {
  await sendWeeklyDigest();
  const settings = db.prepare('SELECT * FROM reminder_settings WHERE id = 1').get();
  res.render('settings', { settings, message: 'Haftalık plan Telegram\'a gönderildi.' });
});

module.exports = router;
