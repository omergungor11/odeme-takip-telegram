const db = require('../src/db/db');
const { buildInstallments } = require('../src/services/installments');
const { toDateStr } = require('../src/utils/date');

function offsetDate(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toDateStr(d);
}

const insertPayment = db.prepare(
  `INSERT INTO payments (type, title, vendor, total_amount, description, meta, created_by)
   VALUES (?, ?, ?, ?, ?, ?, ?)`
);
const insertInstallment = db.prepare(
  `INSERT INTO installments (payment_id, seq, due_date, amount, status, paid_at) VALUES (?, ?, ?, ?, ?, ?)`
);

function addPayment({ type, title, vendor, totalAmount, description, meta, firstDueDate, installmentCount, payAll }) {
  const info = insertPayment.run(
    type,
    title,
    vendor || null,
    totalAmount,
    description || null,
    JSON.stringify(meta || {}),
    1
  );
  const paymentId = info.lastInsertRowid;
  const rows = buildInstallments({ firstDueDate, installmentCount: installmentCount || 1, totalAmount });
  rows.forEach((row) => {
    const status = payAll ? 'paid' : 'pending';
    const paidAt = payAll ? new Date().toISOString() : null;
    insertInstallment.run(paymentId, row.seq, row.due_date, row.amount, status, paidAt);
  });
  return paymentId;
}

const seedData = [
  {
    type: 'kredi_karti',
    title: 'Yazılım Lisans Ödemesi',
    vendor: 'Akbank',
    totalAmount: 6000,
    description: 'Muhasebe yazılımı yıllık lisans bedeli, 6 taksit',
    meta: { bank: 'Akbank' },
    firstDueDate: offsetDate(5),
    installmentCount: 6,
  },
  {
    type: 'kredi_karti',
    title: 'Ofis Malzemeleri Kredi Kartı',
    vendor: 'Garanti BBVA',
    totalAmount: 2400,
    description: 'Ofis mobilyası ve donanım alımı',
    meta: { bank: 'Garanti BBVA' },
    firstDueDate: offsetDate(-25),
    installmentCount: 4,
  },
  {
    type: 'cek',
    title: 'Tedarikçi Çeki - Teknik Malzeme',
    vendor: 'Teknik Malzeme A.Ş.',
    totalAmount: 3200,
    description: 'Hammadde tedariki karşılığı verilen çek',
    meta: { bank: 'Ziraat Bankası', check_number: '778899' },
    firstDueDate: offsetDate(-2),
  },
  {
    type: 'cek',
    title: 'Kira Çeki - Ağustos',
    vendor: 'Bina Yönetimi',
    totalAmount: 15000,
    description: 'Depo kirası',
    meta: { bank: 'Yapı Kredi', check_number: '445566' },
    firstDueDate: offsetDate(12),
  },
  {
    type: 'elden',
    title: 'Nakliye Ücreti',
    vendor: 'Hızlı Nakliyat',
    totalAmount: 1500,
    description: 'Ürün sevkiyatı nakliye bedeli',
    firstDueDate: offsetDate(0),
  },
  {
    type: 'elden',
    title: 'Temizlik Hizmeti - Haziran',
    vendor: 'Parlak Temizlik',
    totalAmount: 800,
    description: 'Aylık ofis temizlik hizmeti',
    firstDueDate: offsetDate(-10),
    payAll: true,
  },
  {
    type: 'diger',
    title: 'Yıllık Yangın Sigortası',
    vendor: 'Anadolu Sigorta',
    totalAmount: 4500,
    description: 'Ofis binası yangın sigortası poliçe bedeli',
    firstDueDate: offsetDate(20),
  },
];

const tx = db.transaction(() => {
  seedData.forEach(addPayment);
});
tx();

console.log(`${seedData.length} mock ödeme eklendi.`);
