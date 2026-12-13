require('dotenv').config();
const path = require('path');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');

const app = express();
const db = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET || 'dev-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, maxAge: 1000 * 60 * 60 * 24 }, // 1 day
}));

// Harangan ang mga page na kailangan ng login
function requireLogin(req, res, next) {
  if (req.session.userId) return next();
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Hindi ka naka-log in.' });
  res.redirect('/index.html');
}

// ---------- Create account ----------
app.post('/api/register', async (req, res) => {
  const { username, email, password } = req.body;
  if (!username || username.trim().length < 1 || username.trim().length > 30)
    return res.status(400).json({ error: 'Username must be 1-30 characters.' });
  if (!email || !/^\S+@\S+\.\S+$/.test(email))
    return res.status(400).json({ error: 'Enter a valid email address.' });
  if (!password || password.length < 6)
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });

  try {
    const hash = await bcrypt.hash(password, 10); // naka-hash, hindi plain text
    const [result] = await db.execute(
      'INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)',
      [username.trim(), email.trim().toLowerCase(), hash]
    );
    await db.execute('INSERT INTO profiles (user_id) VALUES (?)', [result.insertId]);
    res.json({ ok: true });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY')
      return res.status(409).json({ error: 'That username or email is already used.' });
    console.error(err);
    res.status(500).json({ error: 'May error sa server. Subukan ulit.' });
  }
});

// ---------- Log in ----------
app.post('/api/login', async (req, res) => {
  const { login, password } = req.body; // username O email
  if (!login || !password) return res.status(400).json({ error: 'Fill in all fields.' });

  try {
    const [rows] = await db.execute(
      'SELECT user_id, username, password_hash FROM users WHERE username = ? OR email = ?',
      [login.trim(), login.trim().toLowerCase()]
    );
    const user = rows[0];
    const valid = user && (await bcrypt.compare(password, user.password_hash));
    if (!valid) return res.status(401).json({ error: 'Wrong email or password.' });

    req.session.regenerate((err) => {
      if (err) return res.status(500).json({ error: 'May error sa server.' });
      req.session.userId = user.user_id;
      req.session.username = user.username;
      res.json({ ok: true });
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'May error sa server. Subukan ulit.' });
  }
});

// ---------- Log out ----------
app.post('/api/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.json({ ok: true });
  });
});

// ---------- Kasalukuyang user ----------
app.get('/api/me', requireLogin, (req, res) => {
  res.json({ userId: req.session.userId, username: req.session.username });
});

// ---------- Mga page ----------
app.get('/', (req, res) => res.redirect(req.session.userId ? '/home' : '/index.html'));
app.get('/home', requireLogin, (req, res) =>
  res.sendFile(path.join(__dirname, 'views', 'home.html')));
app.use(express.static(path.join(__dirname, 'public')));

app.listen(process.env.PORT || 3000, () =>
  console.log(`Running at http://localhost:${process.env.PORT || 3000}`));
