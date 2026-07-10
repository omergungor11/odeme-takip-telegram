const { toDateStr } = require('../utils/date');

function addMonths(dateStr, months) {
  const d = new Date(dateStr + 'T00:00:00');
  const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() !== day) d.setDate(0); // ay sonu taşmasını düzelt (ör. 31 Ocak + 1 ay)
  return toDateStr(d);
}

function buildInstallments({ firstDueDate, installmentCount, totalAmount }) {
  const count = Math.max(1, parseInt(installmentCount, 10) || 1);
  const baseAmount = Math.round((totalAmount / count) * 100) / 100;
  const rows = [];
  let allocated = 0;
  for (let i = 0; i < count; i++) {
    const isLast = i === count - 1;
    const amount = isLast ? Math.round((totalAmount - allocated) * 100) / 100 : baseAmount;
    allocated += amount;
    rows.push({
      seq: i + 1,
      due_date: addMonths(firstDueDate, i),
      amount,
    });
  }
  return rows;
}

module.exports = { buildInstallments, addMonths };
