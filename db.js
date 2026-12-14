// Banco de dados SQLite nativo do Node (node:sqlite) — sem dependências nativas.
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'app.db'));
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

const DEFAULT_HOURS = JSON.stringify({
  0: { open: true, from: '18:00', to: '23:30' },
  1: { open: false, from: '18:00', to: '23:30' },
  2: { open: true, from: '18:00', to: '23:30' },
  3: { open: true, from: '18:00', to: '23:30' },
  4: { open: true, from: '18:00', to: '23:30' },
  5: { open: true, from: '18:00', to: '00:30' },
  6: { open: true, from: '18:00', to: '00:30' },
});

db.exec(`
CREATE TABLE IF NOT EXISTS restaurants (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name          TEXT NOT NULL,
  slug          TEXT NOT NULL UNIQUE,
  description   TEXT DEFAULT '',
  category      TEXT DEFAULT 'Lanches',
  phone         TEXT DEFAULT '',
  address       TEXT DEFAULT '',
  logo          TEXT,
  banner        TEXT,
  delivery_fee  INTEGER DEFAULT 0,      -- centavos
  min_order     INTEGER DEFAULT 0,      -- centavos
  delivery_time TEXT DEFAULT '30-50',   -- minutos
  hours         TEXT DEFAULT '${DEFAULT_HOURS}',
  paused        INTEGER DEFAULT 0,
  created_at    TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token         TEXT PRIMARY KEY,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  expires_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  position      INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS products (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  category_id   INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  name          TEXT NOT NULL,
  description   TEXT DEFAULT '',
  price         INTEGER NOT NULL,       -- centavos
  promo_price   INTEGER,                -- centavos (null = sem promoção)
  image         TEXT,
  featured      INTEGER DEFAULT 0,
  available     INTEGER DEFAULT 1,
  serves        INTEGER DEFAULT 1,
  position      INTEGER DEFAULT 0,
  created_at    TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_products_restaurant ON products(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_categories_restaurant ON categories(restaurant_id);

-- Pizzas: tamanhos (ex.: Broto 4 fatias, até 1 sabor) e sabores com preço por tamanho
CREATE TABLE IF NOT EXISTS pizza_sizes (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  slices        INTEGER DEFAULT 8,
  max_flavors   INTEGER DEFAULT 2,
  position      INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS pizza_flavors (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  description   TEXT DEFAULT '',
  category      TEXT DEFAULT 'Tradicionais',
  image         TEXT,
  prices        TEXT DEFAULT '{}',      -- { "<size_id>": centavos }
  featured      INTEGER DEFAULT 0,
  available     INTEGER DEFAULT 1,
  position      INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_flavors_restaurant ON pizza_flavors(restaurant_id);

-- Pedidos recebidos pela loja (também enviados para o WhatsApp)
CREATE TABLE IF NOT EXISTS orders (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  restaurant_id  INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  code           INTEGER NOT NULL,
  customer_name  TEXT NOT NULL,
  customer_phone TEXT DEFAULT '',
  delivery_mode  TEXT DEFAULT 'delivery', -- delivery | pickup
  address        TEXT DEFAULT '',
  payment_method TEXT DEFAULT 'Pix',
  change_for     TEXT DEFAULT '',
  note           TEXT DEFAULT '',
  items          TEXT NOT NULL,           -- JSON dos itens
  subtotal       INTEGER NOT NULL,        -- centavos
  delivery_fee   INTEGER DEFAULT 0,       -- centavos
  total          INTEGER NOT NULL,        -- centavos
  status         TEXT DEFAULT 'new',      -- new | preparing | dispatched | done | canceled
  created_at     TEXT DEFAULT (datetime('now')),
  updated_at     TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_orders_restaurant ON orders(restaurant_id, status, id);
`);

// Migrações simples: adiciona colunas novas em bancos já existentes
function addColumn(table, column, def) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
}
addColumn('restaurants', 'pizza_enabled', 'INTEGER DEFAULT 0');
addColumn('restaurants', 'pizza_pricing', "TEXT DEFAULT 'max'"); // 'max' = sabor mais caro | 'avg' = média

module.exports = { db, DEFAULT_HOURS };
