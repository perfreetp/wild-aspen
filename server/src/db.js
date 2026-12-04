import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(__dirname, '..', 'data');
export const DB_FILE = path.join(DATA_DIR, 'camp.db');

if (process.argv.includes('--reset') || process.env.RESET_DB === '1') {
  for (const suffix of ['', '-wal', '-shm']) {
    const f = DB_FILE + suffix;
    if (fs.existsSync(f)) fs.rmSync(f, { force: true });
  }
  console.log('[db] 已删除旧数据库，将重新播种');
}

fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('stylist','manager')),
  title TEXT NOT NULL,
  hue INTEGER NOT NULL DEFAULT 160
);

CREATE TABLE IF NOT EXISTS gear (
  id TEXT PRIMARY KEY,
  sku TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('tent','sleep','tarp','stove')),
  brand TEXT NOT NULL,
  weight_g INTEGER NOT NULL,
  price_yuan REAL NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 1,
  season TEXT NOT NULL DEFAULT '3',
  stock INTEGER NOT NULL DEFAULT 0,
  specs TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  hue INTEGER NOT NULL DEFAULT 160
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  stylist_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','pending','approved','returned')),
  capacity_persons INTEGER NOT NULL DEFAULT 2,
  season_level TEXT NOT NULL DEFAULT '3',
  weight_limit_g INTEGER NOT NULL DEFAULT 12000,
  budget_limit_yuan REAL NOT NULL DEFAULT 3000,
  current_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  gear_id TEXT NOT NULL REFERENCES gear(id),
  qty INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(order_id, gear_id)
);

CREATE TABLE IF NOT EXISTS order_versions (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  version_no INTEGER NOT NULL,
  change_note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  weight_limit_g INTEGER NOT NULL DEFAULT 0,
  budget_limit_yuan REAL NOT NULL DEFAULT 0,
  total_weight_g INTEGER NOT NULL DEFAULT 0,
  total_amount_yuan REAL NOT NULL DEFAULT 0,
  weight_over_g INTEGER NOT NULL DEFAULT 0,
  amount_over_yuan REAL NOT NULL DEFAULT 0,
  item_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE(order_id, version_no)
);

CREATE TABLE IF NOT EXISTS order_version_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  version_id TEXT NOT NULL REFERENCES order_versions(id) ON DELETE CASCADE,
  gear_id TEXT NOT NULL,
  gear_name TEXT NOT NULL,
  category TEXT NOT NULL,
  gear_brand TEXT NOT NULL,
  weight_g INTEGER NOT NULL,
  price_yuan REAL NOT NULL,
  qty INTEGER NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  version_no INTEGER NOT NULL,
  reviewer_id TEXT NOT NULL REFERENCES users(id),
  reviewer_name TEXT NOT NULL,
  decision TEXT NOT NULL CHECK(decision IN ('approve','return')),
  comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS review_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  gear_id TEXT NOT NULL,
  gear_name TEXT NOT NULL,
  decision TEXT NOT NULL CHECK(decision IN ('return','keep')),
  reason TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_order_items_gear ON order_items(gear_id);
CREATE INDEX IF NOT EXISTS idx_versions_order ON order_versions(order_id);
CREATE INDEX IF NOT EXISTS idx_vitems_version ON order_version_items(version_id);
CREATE INDEX IF NOT EXISTS idx_reviews_order ON reviews(order_id);
`);

export function nowIso() {
  return new Date().toISOString();
}

export function isoHoursAgo(h) {
  return new Date(Date.now() - h * 3600 * 1000).toISOString();
}

export function genId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
