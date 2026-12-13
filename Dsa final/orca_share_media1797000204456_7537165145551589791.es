// Saleroom: auction website backend. Node.js + SQLite (built in, nothing to install).
// Needs Node 22.13 or newer.   Run: node server.js   then open http://localhost:8080
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(path.join(__dirname, 'auction.db'));
db.exec(fs.readFileSync(path.join(__dirname, 'database.sql'), 'utf8'));

// upgrades an older database (each fails harmlessly if the column already exists)
for (const q of ["ALTER TABLE auctions ADD COLUMN image TEXT NOT NULL DEFAULT ''", "ALTER TABLE auctions ADD COLUMN seller INTEGER NOT NULL DEFAULT 0",
  ...['full_name', 'email', 'phone', 'address'].map((c) => `ALTER TABLE users ADD COLUMN ${c} TEXT NOT NULL DEFAULT ''`)])
  try { db.exec(q); } catch {}
const CATEGORIES = ['Appliances', 'Industrial Tools & Equipment', 'Clothing, Shoes & Jewelry', 'Gadgets & Accessories'];
const now = () => Math.floor(Date.now() / 1000);
const money = (c) => (c / 100).toFixed(2);
const fail = (status, error) => { throw { status, error }; };
const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const toCents = (v) => (/^\d+(\.\d{1,2})?$/.test(String(v)) && Number(v) > 0 && Number(v) <= 1e9)
  ? Math.round(Number(v) * 100) : null;

// ---------- passwords ----------
const fails = new Map();   // username -> { n, until }: 5 wrong passwords lock the name for a minute
const hashPw = (salt, pw) => crypto.scryptSync(pw, salt, 64).toString('hex');
const sameHash = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

// ---------- auction logic ----------
const topBid = (id) => db.prepare(
  'SELECT bidder_number, cents FROM bids WHERE auction_id = ? ORDER BY cents DESC LIMIT 1').get(id);

function closeAuction(id) {
  const top = topBid(id);
  db.prepare("UPDATE auctions SET status='closed', winner_bidder=?, winning_cents=? WHERE id=?")
    .run(top ? top.bidder_number : 0, top ? top.cents : 0, id);
}
function tick() {   // opens and closes auctions on time; runs every second
  const t = now();
  db.prepare("UPDATE auctions SET status='open' WHERE status='scheduled' AND start_time <= ?").run(t);
  for (const { id } of db.prepare("SELECT id FROM auctions WHERE status='open' AND end_time <= ?").all(t))
    closeAuction(id);
}
const view = (a) => {
  const top = topBid(a.id);
  return { id: a.id, title: a.title, category: a.category, image: a.image, seller: a.seller, minBid: a.min_bid, increment: a.increment,
    status: a.status, startTime: a.start_time, endTime: a.end_time, winnerBidder: a.winner_bidder,
    winningCents: a.winning_cents, highest: top ? { cents: top.cents, bidderNumber: top.bidder_number } : null,
    bidCount: db.prepare('SELECT COUNT(*) n FROM bids WHERE auction_id=?').get(a.id).n };
};

// ---------- http helpers ----------
const json = (res, code, data, headers = {}) => {
  res.writeHead(code, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(data));
};
const readJson = (req) => new Promise((resolve, reject) => {
  let d = '';
  req.on('data', (c) => { d += c; if (d.length > 10000) { reject({ status: 413, error: 'Too large' }); req.destroy(); } });
  req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch { reject({ status: 400, error: 'Bad JSON' }); } });
});
const currentUser = (req) => {
  const sid = /(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
  if (!sid) return null;
  return db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
                     WHERE s.token = ? AND s.created > ?`).get(sid, now() - 7 * 86400) || null;
};
const startSession = (res, user) => {
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(token, user.id, now());
  return { 'Set-Cookie': `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800` };
};
const publicUser = (u) => ({ username: u.username, bidderNumber: u.bidder_number, role: u.role });

// ---------- routes ----------
async function handle(req, res) {
  const url = req.url.split('?')[0], m = req.method;
  const user = currentUser(req);
  let g;

  if (m === 'POST' && url === '/api/register') {
    const { username, password } = await readJson(req);
    const name = clean(username, 30), pw = String(password ?? '');
    if (!name) fail(400, 'Name must be 1-30 characters.');
    if (pw.length < 6 || pw.length > 100) fail(400, 'Password must be 6-100 characters.');
    if (db.prepare('SELECT 1 FROM users WHERE username=?').get(name)) fail(400, 'Name already taken.');
    const salt = crypto.randomBytes(16).toString('hex');
    const first = db.prepare('SELECT COUNT(*) n FROM users').get().n === 0;     // first account is admin
    const num = db.prepare('SELECT COALESCE(MAX(bidder_number), 999) + 1 n FROM users').get().n;
    const r = db.prepare('INSERT INTO users (bidder_number, username, salt, hash, role) VALUES (?,?,?,?,?)')
      .run(num, name, salt, hashPw(salt, pw), first ? 'admin' : 'bidder');
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(r.lastInsertRowid);
    console.log('New user:', name, '(bidder ' + num + ')');
    return json(res, 201, publicUser(u), startSession(res, u));
  }
  if (m === 'POST' && url === '/api/login') {
    const { username, password } = await readJson(req);
    const key = clean(username, 30), lock = fails.get(key.toLowerCase());
    if (lock && lock.until > Date.now()) fail(429, 'Too many failed attempts. Try again in a minute.');
    const u = db.prepare('SELECT * FROM users WHERE username=?').get(key);
    const pw = String(password ?? '');
    const ok = u ? sameHash(hashPw(u.salt, pw), u.hash) : (hashPw('0000', pw), false);   // same timing either way
    if (!ok) {
      const f = fails.get(key.toLowerCase()) || { n: 0, until: 0 };
      if (++f.n >= 5) { f.n = 0; f.until = Date.now() + 60000; console.log('Too many failed logins for', key); }
      fails.set(key.toLowerCase(), f);
      fail(401, 'Incorrect name or password.');
    }
    fails.delete(key.toLowerCase());
    return json(res, 200, publicUser(u), startSession(res, u));
  }
  if (m === 'POST' && url === '/api/logout') {
    const sid = /(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
    if (sid) db.prepare('DELETE FROM sessions WHERE token=?').run(sid);
    return json(res, 200, { ok: true }, { 'Set-Cookie': 'sid=; Max-Age=0; Path=/' });
  }
  if (m === 'GET' && url === '/api/me') return json(res, 200, user ? publicUser(user) : null);

  if (m === 'GET' && url === '/api/auctions') {
    tick();
    const rows = db.prepare('SELECT * FROM auctions ORDER BY id DESC').all();
    return json(res, 200, { serverTime: now(), auctions: rows.map(view) });
  }
  if ((g = /^\/api\/auctions\/(\d+)$/.exec(url)) && m === 'GET') {
    tick();
    const a = db.prepare('SELECT * FROM auctions WHERE id=?').get(+g[1]);
    if (!a) fail(404, 'Auction not found.');
    const bids = db.prepare(`SELECT bidder_number bidderNumber, cents FROM bids
                             WHERE auction_id=? ORDER BY cents DESC`).all(a.id);
    return json(res, 200, { ...view(a), bids });
  }
  if (url === '/api/profile') {                      // personal information
    if (!user) fail(401, 'Please sign in.');
    if (m === 'POST') {
      const b = await readJson(req), email = clean(b.email, 100);
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(400, 'Enter a valid email.');
      db.prepare('UPDATE users SET full_name=?, email=?, phone=?, address=? WHERE id=?')
        .run(clean(b.fullName, 100), email, clean(b.phone, 30), clean(b.address, 200), user.id);
    }
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
    return json(res, 200, { ...publicUser(u), fullName: u.full_name, email: u.email, phone: u.phone, address: u.address });
  }
  if (m === 'POST' && url === '/api/password') {     // account settings
    if (!user) fail(401, 'Please sign in.');
    const { current, next } = await readJson(req), np = String(next ?? '');
    if (!sameHash(hashPw(user.salt, String(current ?? '')), user.hash)) fail(400, 'Current password is incorrect.');
    if (np.length < 6 || np.length > 100) fail(400, 'New password must be 6-100 characters.');
    const salt = crypto.randomBytes(16).toString('hex');
    db.prepare('UPDATE users SET salt=?, hash=? WHERE id=?').run(salt, hashPw(salt, np), user.id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);          // signs out other devices
    return json(res, 200, { ok: true }, startSession(res, user));
  }
  if (m === 'GET' && url === '/api/winners') {
    tick();
    const rows = db.prepare(`SELECT a.id, a.title, a.winning_cents c, a.winner_bidder n, u.username
                             FROM auctions a LEFT JOIN users u ON u.bidder_number = a.winner_bidder
                             WHERE a.status = 'closed' AND a.winner_bidder > 0 ORDER BY a.id DESC LIMIT 20`).all();
    return json(res, 200, rows.map((r) => ({ auctionId: r.id, title: r.title, cents: r.c, bidderNumber: r.n, username: r.username || '' })));
  }
  if (m === 'GET' && url === '/api/mybids') {
    if (!user) fail(401, 'Please sign in.');
    tick();
    const rows = db.prepare(`SELECT b.auction_id id, a.title, b.cents, a.status, a.winner_bidder w, a.winning_cents wc
                             FROM bids b JOIN auctions a ON a.id = b.auction_id
                             WHERE b.bidder_number = ? ORDER BY b.id DESC`).all(user.bidder_number);
    return json(res, 200, rows.map((r) => ({ auctionId: r.id, title: r.title, cents: r.cents, status: r.status,
      won: r.status === 'closed' && r.w === user.bidder_number && r.wc === r.cents })));
  }
  if (m === 'POST' && url === '/api/auctions') {
    if (!user) fail(401, 'Please sign in.');
    const b = await readJson(req);
    const title = clean(b.title, 100), category = clean(b.category, 40), image = clean(b.image, 500);
    const minBid = toCents(b.minBid), inc = toCents(b.increment);
    const delay = Number(b.startDelayMin), dur = Number(b.durationMin);
    if (!title || !category) fail(400, 'Title and category are required.');
    if (!CATEGORIES.includes(category)) fail(400, 'Choose one of the listed categories.');
    if (image && !/^https?:\/\//.test(image)) fail(400, 'Image link must start with http:// or https://');
    if (!minBid || !inc) fail(400, 'Invalid amount.');
    if (!(delay >= 0 && delay <= 525600) || !(dur >= 1 && dur <= 525600)) fail(400, 'Invalid start or duration.');
    const start = now() + Math.round(delay * 60);
    const r = db.prepare(`INSERT INTO auctions (title, category, image, seller, min_bid, increment, start_time, end_time)
                          VALUES (?,?,?,?,?,?,?,?)`).run(title, category, image, user.bidder_number, minBid, inc, start, start + Math.round(dur * 60));
    tick();
    console.log('Auction #' + r.lastInsertRowid, 'posted:', title);
    return json(res, 201, { id: Number(r.lastInsertRowid) });
  }
  if ((g = /^\/api\/auctions\/(\d+)\/bids$/.exec(url)) && m === 'POST') {
    if (!user) fail(401, 'Please sign in.');
    const cents = toCents((await readJson(req)).amount);
    if (!cents) fail(400, 'Invalid amount.');
    tick();                                         // a bid after the end time must be rejected
    const a = db.prepare('SELECT * FROM auctions WHERE id=?').get(+g[1]);
    if (!a) fail(404, 'Auction not found.');
    if (a.seller === user.bidder_number) fail(400, "You can't bid on your own item.");
    if (a.status === 'scheduled') fail(400, 'Auction has not started yet.');
    if (a.status === 'closed') fail(400, 'Auction is closed.');
    if (cents < a.min_bid) fail(400, `Bid is below the minimum bid of ${money(a.min_bid)}.`);
    const top = topBid(a.id);
    if (top && cents < top.cents + a.increment) fail(400, `Bid must be at least ${money(top.cents + a.increment)}.`);
    // Node runs one request at a time and SQLite calls are synchronous,
    // so the check above and this insert can't be interleaved with another bid.
    db.prepare('INSERT INTO bids (auction_id, bidder_number, cents, created) VALUES (?,?,?,?)')
      .run(a.id, user.bidder_number, cents, now());
    console.log('Bid', money(cents), 'by bidder', user.bidder_number, 'on auction #' + a.id);
    return json(res, 201, { ok: true });
  }
  if ((g = /^\/api\/auctions\/(\d+)\/close$/.exec(url)) && m === 'POST') {
    if (!user) fail(401, 'Please sign in.');
    tick();
    const a = db.prepare('SELECT * FROM auctions WHERE id=?').get(+g[1]);
    if (!a) fail(404, 'Auction not found.');
    if (a.status === 'closed') fail(400, 'Auction already closed.');
    if (user.role !== 'admin' && a.seller !== user.bidder_number) fail(403, 'Only the admin or the seller can close this auction.');
    closeAuction(a.id);
    return json(res, 200, { ok: true });
  }

  // ---------- static files (public folder only) ----------
  const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
                  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
  const pages = { '/': 'index.html', '/login': 'login.html', '/register': 'register.html', '/profile': 'profile.html', '/settings': 'settings.html' };
  const f = pages[url] || url.slice(1);
  if (m === 'GET' && /^[\w.-]+$/.test(f) && TYPES[path.extname(f)]) {
    const p = path.join(__dirname, 'public', f);
    if (fs.existsSync(p)) {
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)], 'X-Content-Type-Options': 'nosniff' });
      return res.end(fs.readFileSync(p));
    }
  }
  fail(404, 'Not found');
}

http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    if (e && e.status) return json(res, e.status, { error: e.error });
    console.error(e); json(res, 500, { error: 'Server error' });
  });
}).listen(8080, () => console.log('Saleroom running at http://localhost:8080'));
setInterval(tick, 1000);
