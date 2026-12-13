-- Saleroom database (SQLite). server.js runs this file on startup, and you can
-- also open it in DB Browser for SQLite. It replaces the three text files of the
-- C++ version: users.db -> users, auctions.db -> auctions, bids.db -> bids.
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, bidder_number INTEGER UNIQUE NOT NULL,
  username TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'bidder',
  full_name TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',   -- personal information (Profile page)
  phone TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS auctions (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL,
  min_bid INTEGER NOT NULL, increment INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',
  start_time INTEGER NOT NULL, end_time INTEGER NOT NULL,
  winner_bidder INTEGER NOT NULL DEFAULT 0, winning_cents INTEGER NOT NULL DEFAULT 0,
  image TEXT NOT NULL DEFAULT '',
  seller INTEGER NOT NULL DEFAULT 0);   -- bidder number of the user who posted the item
CREATE TABLE IF NOT EXISTS bids (
  id INTEGER PRIMARY KEY, auction_id INTEGER NOT NULL REFERENCES auctions(id),
  bidder_number INTEGER NOT NULL, cents INTEGER NOT NULL, created INTEGER NOT NULL);
-- this index does the job of the AVL tree: highest bid = last entry, found in O(log n)
CREATE INDEX IF NOT EXISTS idx_bids ON bids(auction_id, cents);
