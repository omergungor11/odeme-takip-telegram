const express = require('express');
const db = require('../db/db');
const { toDateStr, todayStr } = require('../utils/date');

const router = express.Router();

const TYPE_LABELS = {
  kredi_karti: 'Kredi Kartı',
  cek: 'Çek',
  elden: 'Elden Ödeme',
  diger: 'Diğer',
};

router.get('/', (req, res) => {
  const today = todayStr();
  const in7 = toDateStr(new Date(Date.now() + 7 * 86400000));

  const overdue = db
    .prepare(
      `SELECT i.*, p.title, p.type, p.vendor FROM installments i
       JOIN payments p ON p.id = i.payment_id
       WHERE i.status = 'pending' AND i.due_date < ? ORDER BY i.due_date`
    )
    .all(today);

  const upcoming = db
    .prepare(
      `SELECT i.*, p.title, p.type, p.vendor FROM installments i
       JOIN payments p ON p.id = i.payment_id
       WHERE i.status = 'pending' AND i.due_date >= ? AND i.due_date <= ? ORDER BY i.due_date`
    )
    .all(today, in7);

  const totals = db
    .prepare(
      `SELECT
        (SELECT COALESCE(SUM(amount),0) FROM installments WHERE status = 'pending') as pending_total,
        (SELECT COALESCE(SUM(amount),0) FROM installments WHERE status = 'pending' AND due_date < ?) as overdue_total
      `
    )
    .get(today);

  res.render('dashboard', { overdue, upcoming, totals, TYPE_LABELS, today });
});

module.exports = router;
