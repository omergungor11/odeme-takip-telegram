const express = require('express');
const db = require('../db/db');
const { buildInstallments } = require('../services/installments');
const { todayStr } = require('../utils/date');

const router = express.Router();

const TYPE_LABELS = {
  kredi_karti: 'Kredi Kartı',
  cek: 'Çek',
  elden: 'Elden Ödeme',
  diger: 'Diğer',
};

function buildMeta(type, body) {
  const meta = {};
  if (type === 'cek') {
    meta.check_number = body.check_number || null;
    meta.bank = body.bank || null;
  }
  if (type === 'kredi_karti') {
    meta.bank = body.bank || null;
  }
  return meta;
}

router.get('/payments', (req, res) => {
  const { status, type } = req.query;
  let sql = `SELECT p.*,
      (SELECT COUNT(*) FROM installments i WHERE i.payment_id = p.id AND i.status = 'pending') as pending_count,
      (SELECT COUNT(*) FROM installments i WHERE i.payment_id = p.id) as total_count,
      (SELECT MIN(due_date) FROM installments i WHERE i.payment_id = p.id AND i.status = 'pending') as next_due
    FROM payments p WHERE 1=1`;
  const params = [];
  if (type) {
    sql += ' AND p.type = ?';
    params.push(type);
  }
  sql += ' ORDER BY p.created_at DESC';
  let payments = db.prepare(sql).all(...params);

  if (status === 'open') payments = payments.filter((p) => p.pending_count > 0);
  if (status === 'closed') payments = payments.filter((p) => p.pending_count === 0);

  res.render('payments/list', { payments, TYPE_LABELS, filters: { status, type } });
});

function csvEscape(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[";\n]/.test(str)) return '"' + str.replace(/"/g, '""') + '"';
  return str;
}

router.get('/payments/export.csv', (req, res) => {
  const { status, type } = req.query;
  let sql = `SELECT p.*,
      (SELECT COUNT(*) FROM installments i WHERE i.payment_id = p.id AND i.status = 'pending') as pending_count
    FROM payments p WHERE 1=1`;
  const params = [];
  if (type) {
    sql += ' AND p.type = ?';
    params.push(type);
  }
  sql += ' ORDER BY p.created_at DESC';
  let payments = db.prepare(sql).all(...params);
  if (status === 'open') payments = payments.filter((p) => p.pending_count > 0);
  if (status === 'closed') payments = payments.filter((p) => p.pending_count === 0);

  const installmentsByPayment = db.prepare('SELECT * FROM installments WHERE payment_id = ? ORDER BY seq');

  const header = [
    'Odeme Basligi', 'Tur', 'Firma', 'Toplam Tutar', 'Aciklama',
    'Taksit No', 'Taksit Tutari', 'Vade Tarihi', 'Durum', 'Odenme Tarihi',
  ];
  const rows = [header];

  for (const p of payments) {
    const installments = installmentsByPayment.all(p.id);
    for (const i of installments) {
      rows.push([
        p.title,
        TYPE_LABELS[p.type] || p.type,
        p.vendor || '',
        p.total_amount.toFixed(2).replace('.', ','),
        p.description || '',
        i.seq,
        i.amount.toFixed(2).replace('.', ','),
        i.due_date,
        i.status === 'paid' ? 'Odendi' : 'Bekliyor',
        i.paid_at || '',
      ]);
    }
  }

  const csv = rows.map((row) => row.map(csvEscape).join(';')).join('\r\n');
  const filename = `odemeler-${todayStr()}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send('﻿' + csv);
});

router.get('/payments/new', (req, res) => {
  res.render('payments/new', { error: null, payment: null, meta: {}, firstInstallment: null });
});

router.post('/payments', (req, res) => {
  const { type, title, vendor, description, total_amount, first_due_date, installment_count } = req.body;

  const totalAmount = parseFloat(total_amount);
  if (!type || !title || !totalAmount || !first_due_date) {
    return res.render('payments/new', { error: 'Zorunlu alanları doldurun.', payment: null, meta: {}, firstInstallment: null });
  }

  const meta = buildMeta(type, req.body);
  const count = Math.max(1, parseInt(installment_count, 10) || 1);

  const insertPayment = db.prepare(
    `INSERT INTO payments (type, title, vendor, total_amount, description, meta, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  const insertInstallment = db.prepare(
    `INSERT INTO installments (payment_id, seq, due_date, amount) VALUES (?, ?, ?, ?)`
  );

  const tx = db.transaction(() => {
    const info = insertPayment.run(
      type,
      title,
      vendor || null,
      totalAmount,
      description || null,
      JSON.stringify(meta),
      req.session.userId
    );
    const paymentId = info.lastInsertRowid;
    const rows = buildInstallments({ firstDueDate: first_due_date, installmentCount: count, totalAmount });
    for (const row of rows) {
      insertInstallment.run(paymentId, row.seq, row.due_date, row.amount);
    }
    return paymentId;
  });

  const paymentId = tx();
  res.redirect(`/payments/${paymentId}`);
});

router.get('/payments/:id', (req, res) => {
  const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(req.params.id);
  if (!payment) return res.status(404).send('Ödeme bulunamadı');
  const installments = db
    .prepare('SELECT * FROM installments WHERE payment_id = ? ORDER BY seq')
    .all(req.params.id);
  const paidInstallments = installments.filter((i) => i.status === 'paid');
  const paidTotal = paidInstallments.reduce((sum, i) => sum + i.amount, 0);
  res.render('payments/detail', {
    payment,
    installments,
    TYPE_LABELS,
    meta: JSON.parse(payment.meta || '{}'),
    today: todayStr(),
    paidCount: paidInstallments.length,
    paidTotal,
  });
});

router.get('/payments/:id/edit', (req, res) => {
  const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(req.params.id);
  if (!payment) return res.status(404).send('Ödeme bulunamadı');
  const installments = db
    .prepare('SELECT * FROM installments WHERE payment_id = ? ORDER BY seq')
    .all(req.params.id);
  const hasPaid = installments.some((i) => i.status === 'paid');
  const firstInstallment = installments[0] || null;
  res.render('payments/new', {
    error: null,
    payment,
    meta: JSON.parse(payment.meta || '{}'),
    firstInstallment,
    hasPaid,
    installmentCount: installments.length,
  });
});

router.post('/payments/:id/edit', (req, res) => {
  const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(req.params.id);
  if (!payment) return res.status(404).send('Ödeme bulunamadı');

  const { type, title, vendor, description, total_amount, first_due_date, installment_count } = req.body;
  const totalAmount = parseFloat(total_amount);
  if (!type || !title || !totalAmount || !first_due_date) {
    const installments = db.prepare('SELECT * FROM installments WHERE payment_id = ? ORDER BY seq').all(req.params.id);
    return res.render('payments/new', {
      error: 'Zorunlu alanları doldurun.',
      payment,
      meta: JSON.parse(payment.meta || '{}'),
      firstInstallment: installments[0] || null,
      hasPaid: installments.some((i) => i.status === 'paid'),
      installmentCount: installments.length,
    });
  }

  const existingInstallments = db.prepare('SELECT * FROM installments WHERE payment_id = ?').all(req.params.id);
  const hasPaid = existingInstallments.some((i) => i.status === 'paid');
  const meta = buildMeta(type, req.body);

  const updatePayment = db.prepare(
    `UPDATE payments SET type = ?, title = ?, vendor = ?, total_amount = ?, description = ?, meta = ? WHERE id = ?`
  );
  const deleteInstallments = db.prepare('DELETE FROM installments WHERE payment_id = ?');
  const insertInstallment = db.prepare(
    `INSERT INTO installments (payment_id, seq, due_date, amount) VALUES (?, ?, ?, ?)`
  );

  const tx = db.transaction(() => {
    updatePayment.run(type, title, vendor || null, totalAmount, description || null, JSON.stringify(meta), req.params.id);
    if (!hasPaid) {
      const count = Math.max(1, parseInt(installment_count, 10) || 1);
      deleteInstallments.run(req.params.id);
      const rows = buildInstallments({ firstDueDate: first_due_date, installmentCount: count, totalAmount });
      for (const row of rows) {
        insertInstallment.run(req.params.id, row.seq, row.due_date, row.amount);
      }
    }
  });
  tx();

  res.redirect(`/payments/${req.params.id}`);
});

router.post('/installments/:id/pay', (req, res) => {
  db.prepare(
    `UPDATE installments SET status = 'paid', paid_at = datetime('now'), paid_by = ? WHERE id = ?`
  ).run(req.session.userId, req.params.id);
  const inst = db.prepare('SELECT payment_id FROM installments WHERE id = ?').get(req.params.id);
  res.redirect(`/payments/${inst.payment_id}`);
});

router.post('/installments/:id/unpay', (req, res) => {
  db.prepare(
    `UPDATE installments SET status = 'pending', paid_at = NULL, paid_by = NULL WHERE id = ?`
  ).run(req.params.id);
  const inst = db.prepare('SELECT payment_id FROM installments WHERE id = ?').get(req.params.id);
  res.redirect(`/payments/${inst.payment_id}`);
});

router.post('/payments/:id/delete', (req, res) => {
  db.prepare('DELETE FROM payments WHERE id = ?').run(req.params.id);
  res.redirect('/payments');
});

module.exports = router;
