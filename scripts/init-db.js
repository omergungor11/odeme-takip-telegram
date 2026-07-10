const bcrypt = require('bcryptjs');
const db = require('../src/db/db');

const username = process.argv[2] || 'admin';
const password = process.argv[3] || 'admin123';

const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
if (existing) {
  console.log(`Kullanıcı zaten var: ${username}`);
  process.exit(0);
}

const hash = bcrypt.hashSync(password, 10);
db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run(username, hash);
console.log(`Kullanıcı oluşturuldu -> ${username} / ${password}`);
