// Banco de dados Postgres.
// - Produção (Vercel): usa DATABASE_URL / POSTGRES_URL (Supabase, Neon etc.).
// - Local, sem variável: usa PGlite (Postgres embutido) gravando em ./data/pg.
const path = require('path');

const DEFAULT_HOURS = JSON.stringify({
  0: { open: true, from: '18:00', to: '23:30' },
  1: { open: false, from: '18:00', to: '23:30' },
  2: { open: true, from: '18:00', to: '23:30' },
  3: { open: true, from: '18:00', to: '23:30' },
  4: { open: true, from: '18:00', to: '23:30' },
  5: { open: true, from: '18:00', to: '00:30' },
  6: { open: true, from: '18:00', to: '00:30' },
});

// WhatsApp que recebe os pedidos de teste das lojas de exemplo
const DEMO_PHONE = '(77) 99969-5024';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS restaurants (
  id            SERIAL PRIMARY KEY,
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
  delivery_fee  INTEGER DEFAULT 0,
  min_order     INTEGER DEFAULT 0,
  delivery_time TEXT DEFAULT '30-50',
  hours         TEXT DEFAULT '${DEFAULT_HOURS}',
  paused        INTEGER DEFAULT 0,
  pizza_enabled INTEGER DEFAULT 0,
  pizza_pricing TEXT DEFAULT 'max',
  order_seq     INTEGER DEFAULT 1000,
  created_at    TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token         TEXT PRIMARY KEY,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  expires_at    BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id            SERIAL PRIMARY KEY,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  position      INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS products (
  id            SERIAL PRIMARY KEY,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  category_id   INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  name          TEXT NOT NULL,
  description   TEXT DEFAULT '',
  price         INTEGER NOT NULL,
  promo_price   INTEGER,
  image         TEXT,
  featured      INTEGER DEFAULT 0,
  available     INTEGER DEFAULT 1,
  serves        INTEGER DEFAULT 1,
  position      INTEGER DEFAULT 0,
  created_at    TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_products_restaurant ON products(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_categories_restaurant ON categories(restaurant_id);

CREATE TABLE IF NOT EXISTS pizza_sizes (
  id            SERIAL PRIMARY KEY,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  slices        INTEGER DEFAULT 8,
  max_flavors   INTEGER DEFAULT 2,
  position      INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS pizza_flavors (
  id            SERIAL PRIMARY KEY,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  description   TEXT DEFAULT '',
  category      TEXT DEFAULT 'Tradicionais',
  image         TEXT,
  prices        TEXT DEFAULT '{}',
  featured      INTEGER DEFAULT 0,
  available     INTEGER DEFAULT 1,
  position      INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_flavors_restaurant ON pizza_flavors(restaurant_id);

CREATE TABLE IF NOT EXISTS orders (
  id             SERIAL PRIMARY KEY,
  restaurant_id  INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  code           INTEGER NOT NULL,
  customer_name  TEXT NOT NULL,
  customer_phone TEXT DEFAULT '',
  delivery_mode  TEXT DEFAULT 'delivery',
  address        TEXT DEFAULT '',
  payment_method TEXT DEFAULT 'Pix',
  change_for     TEXT DEFAULT '',
  note           TEXT DEFAULT '',
  items          TEXT NOT NULL,
  subtotal       INTEGER NOT NULL,
  delivery_fee   INTEGER DEFAULT 0,
  total          INTEGER NOT NULL,
  status         TEXT DEFAULT 'new',
  created_at     TIMESTAMPTZ DEFAULT now(),
  updated_at     TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_orders_restaurant ON orders(restaurant_id, status, id);

-- colunas novas (rodada 2)
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS pizza_extras TEXT DEFAULT '[]';
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS is_demo INTEGER DEFAULT 0;
UPDATE restaurants SET phone = '${DEMO_PHONE}' WHERE is_demo = 1 AND phone IS DISTINCT FROM '${DEMO_PHONE}';

-- busca do nome pelo WhatsApp já usado em outro pedido (rodada 3)
CREATE INDEX IF NOT EXISTS idx_orders_phone ON orders (regexp_replace(customer_phone, '[^0-9]', '', 'g'));
-- promoção por sabor e tamanho (rodada 4)
ALTER TABLE pizza_flavors ADD COLUMN IF NOT EXISTS promo_prices TEXT DEFAULT '{}';

CREATE TABLE IF NOT EXISTS rate_limits (
  key      TEXT PRIMARY KEY,
  n        INTEGER NOT NULL,
  reset_at BIGINT NOT NULL
);
`;

const CONN = process.env.DATABASE_URL || process.env.POSTGRES_URL;
let driver; // { query(sql, params) -> { rows }, exec(sql) }

if (CONN) {
  const { Pool } = require('pg');
  const pool = new Pool({
    connectionString: CONN,
    max: Number(process.env.PG_POOL_MAX || 3),
    ssl: /localhost|127\.0\.0\.1/.test(CONN) || /sslmode=disable/.test(CONN) ? false : { rejectUnauthorized: false },
  });
  driver = {
    query: (sql, params) => pool.query(sql, params),
    exec: (sql) => pool.query(sql), // várias instruções na mesma conexão
  };
} else {
  let pg;
  const get = async () => {
    if (!pg) {
      const { PGlite } = require('@electric-sql/pglite');
      const dir = process.env.DATA_DIR || path.join(__dirname, 'data', 'pg');
      require('fs').mkdirSync(path.dirname(dir), { recursive: true });
      pg = new PGlite(dir);
    }
    return pg;
  };
  driver = {
    query: async (sql, params) => (await get()).query(sql, params),
    exec: async (sql) => (await get()).exec(sql),
  };
}

// Cria as tabelas uma vez por processo (protegido contra duas instâncias ao mesmo tempo)
let readyPromise;
function ready() {
  if (!readyPromise) {
    readyPromise = driver
      .exec(`BEGIN; SELECT pg_advisory_xact_lock(424242); ${SCHEMA} COMMIT;`)
      .catch((e) => { readyPromise = null; throw e; });
  }
  return readyPromise;
}

async function all(sql, params = []) {
  await ready();
  return (await driver.query(sql, params)).rows;
}
async function one(sql, params = []) {
  return (await all(sql, params))[0];
}

module.exports = { all, one, ready, DEFAULT_HOURS, DEMO_PHONE };
