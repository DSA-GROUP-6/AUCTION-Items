// Bookshelf backend in Node.js. No packages to install.
// Run:  node server.js     then open http://localhost:8080
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 8080;
const DB_FILE = path.join(__dirname, 'books.json');
const PUBLIC = path.join(__dirname, 'public');

// ---------- Database layer (a JSON file) ----------
let books = [];
let nextId = 1;
try {
  books = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  nextId = books.reduce((max, b) => Math.max(max, b.id), 0) + 1;
} catch { /* first run: no file yet */ }

const save = () => fs.writeFileSync(DB_FILE, JSON.stringify(books, null, 2));

// ---------- Helpers ----------
const send = (res, code, type, body) => {
  res.writeHead(code, { 'Content-Type': type });
  res.end(body);
};
const sendJson = (res, code, data) => send(res, code, 'application/json', JSON.stringify(data));

const sendFile = (res, file, type) => {
  fs.readFile(path.join(PUBLIC, file), (err, data) =>
    err ? send(res, 404, 'text/plain', 'Not found') : send(res, 200, type, data));
};

const readBody = (req) => new Promise((resolve) => {
  let data = '';
  req.on('data', (chunk) => (data += chunk));
  req.on('end', () => resolve(data));
});

// ---------- Server ----------
const server = http.createServer(async (req, res) => {
  const { method, url } = req;

  if (method === 'GET' && (url === '/' || url === '/index.html'))
    return sendFile(res, 'index.html', 'text/html; charset=utf-8');
  if (method === 'GET' && url === '/style.css')
    return sendFile(res, 'style.css', 'text/css; charset=utf-8');

  if (method === 'GET' && url === '/api/books')
    return sendJson(res, 200, books);

  if (method === 'POST' && url === '/api/books') {
    const form = new URLSearchParams(await readBody(req));
    const title = (form.get('title') || '').trim();
    const author = (form.get('author') || '').trim();
    if (!title) return sendJson(res, 400, { error: 'Title is required' });
    const book = { id: nextId++, title, author };
    books.push(book);
    save();
    return sendJson(res, 201, book);
  }

  if (method === 'DELETE' && url.startsWith('/api/books/')) {
    const id = Number(url.split('/').pop());
    const before = books.length;
    books = books.filter((b) => b.id !== id);
    if (books.length === before) return sendJson(res, 404, { error: 'Not found' });
    save();
    return sendJson(res, 200, { ok: true });
  }

  send(res, 404, 'text/plain', 'Not found');
});

server.listen(PORT, () => console.log(`Listening on http://localhost:${PORT}`));
