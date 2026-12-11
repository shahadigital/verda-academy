// Storage with one async API for two backends:
//   - Postgres (Neon) when DATABASE_URL / POSTGRES_URL is set — used on Vercel
//   - SQLite (Node 22.13+ built-in node:sqlite) otherwise — local runs / own VPS
// SQL is written with `?` placeholders; they are converted to $1..$n for Postgres.
const PG_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';

const DDL = (big, serial) => [
  `CREATE TABLE IF NOT EXISTS visits (
    id TEXT PRIMARY KEY, created_at ${big} NOT NULL,
    offer TEXT, url TEXT, referrer TEXT,
    utm_source TEXT, utm_medium TEXT, utm_campaign TEXT, utm_term TEXT, utm_content TEXT,
    campaign_id TEXT, adset_id TEXT, ad_id TEXT, placement TEXT, site_source TEXT,
    fbclid TEXT, fbc TEXT, fbp TEXT, ip TEXT, ua TEXT)`,
  `CREATE TABLE IF NOT EXISTS clicks (
    token TEXT PRIMARY KEY, visit_id TEXT NOT NULL, created_at ${big} NOT NULL,
    place TEXT, started_at ${big}, tg_id TEXT)`,
  `CREATE TABLE IF NOT EXISTS bot_users (
    tg_id TEXT PRIMARY KEY, token TEXT, username TEXT, first_name TEXT, last_name TEXT, phone TEXT,
    first_start_at ${big}, lead_at ${big}, purchase_at ${big}, purchase_value REAL, purchase_currency TEXT)`,
  `CREATE TABLE IF NOT EXISTS events (
    id ${serial}, created_at ${big} NOT NULL, tg_id TEXT, token TEXT, name TEXT, step TEXT, capi_status TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_clicks_visit ON clicks(visit_id)`,
  `CREATE INDEX IF NOT EXISTS idx_events_tg ON events(tg_id, name)`,
  `CREATE INDEX IF NOT EXISTS idx_visits_created ON visits(created_at)`,
];

// Postgres returns BIGINT/COUNT as strings: turn numeric-looking columns back into numbers.
const NUM = /(_at|^visits$|^clicks$|^starts$|^leads$|^sales$|_value$)/;
const fixRow = (r) => { if (r) for (const k of Object.keys(r)) if (NUM.test(k) && r[k] != null && typeof r[k] === 'string') r[k] = Number(r[k]); return r; };

let api;
if (PG_URL) {
  const { neon } = require('@neondatabase/serverless');
  const sql = neon(PG_URL);
  const toPg = (q) => { let i = 0; return q.replace(/\?/g, () => '$' + (++i)); };
  const query = async (q, p = []) => (await sql.query(toPg(q), p)).map(fixRow);
  let ready;
  const init = () => (ready ||= (async () => { for (const s of DDL('BIGINT', 'BIGSERIAL PRIMARY KEY')) await sql.query(s); })());
  api = {
    kind: 'postgres', init,
    all: async (q, p) => { await init(); return query(q, p); },
    get: async (q, p) => { await init(); return (await query(q, p))[0]; },
    run: async (q, p) => { await init(); await query(q, p); },
  };
} else {
  const { DatabaseSync } = require('node:sqlite');
  const path = require('path');
  const fs = require('fs');
  // On Vercel without a database only /tmp is writable (temporary): connect Neon for real use.
  const file = process.env.DB_PATH || (process.env.VERCEL ? '/tmp/funnel.db' : path.join(__dirname, '..', 'data', 'funnel.db'));
  if (process.env.VERCEL) console.warn('[db] DATABASE_URL not set — using temporary /tmp SQLite');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;');
  for (const s of DDL('INTEGER', 'INTEGER PRIMARY KEY AUTOINCREMENT')) db.exec(s);
  const norm = (p) => (p || []).map((v) => (v === undefined ? null : v));
  api = {
    kind: 'sqlite', init: async () => {},
    all: async (q, p) => db.prepare(q).all(...norm(p)).map((r) => ({ ...r })),
    get: async (q, p) => { const r = db.prepare(q).get(...norm(p)); return r ? { ...r } : undefined; },
    run: async (q, p) => { db.prepare(q).run(...norm(p)); },
  };
}

module.exports = api;
