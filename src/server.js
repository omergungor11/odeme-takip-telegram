require('dotenv').config();
const express = require('express');
const session = require('express-session');
const FileStore = require('session-file-store')(session);
const path = require('path');
const fs = require('fs');

const { requireAuth } = require('./middleware/auth');
const { startReminderCron } = require('./services/reminder');
const { startDigestCron } = require('./services/digest');

const authRoutes = require('./routes/auth');
const dashboardRoutes = require('./routes/dashboard');
const paymentsRoutes = require('./routes/payments');
const settingsRoutes = require('./routes/settings');

const app = express();
const isProduction = process.env.NODE_ENV === 'production';

const sessionsDir = path.join(__dirname, '..', 'data', 'sessions');
if (!fs.existsSync(sessionsDir)) fs.mkdirSync(sessionsDir, { recursive: true });

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Railway/Render gibi platformlarda TLS proxy arkasında çalışıldığı için gerekli
app.set('trust proxy', 1);

app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(
  session({
    store: new FileStore({ path: sessionsDir, logFn: () => {} }),
    secret: process.env.SESSION_SECRET || 'dev-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 7 * 24 * 60 * 60 * 1000,
      secure: isProduction,
      sameSite: 'lax',
    },
  })
);

app.use((req, res, next) => {
  res.locals.currentUser = req.session.username || null;
  next();
});

app.use(authRoutes);
app.use(requireAuth, dashboardRoutes);
app.use(requireAuth, paymentsRoutes);
app.use(requireAuth, settingsRoutes);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Ödeme takip sistemi çalışıyor: http://localhost:${PORT}`);
  startReminderCron();
  startDigestCron();
});
