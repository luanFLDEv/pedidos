// Servidor principal — API da área do restaurante + vitrine pública.
process.env.TZ = process.env.TZ || 'America/Sao_Paulo';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const multer = require('multer');
const { db } = require('./db');
const { isOpenNow, nextOpeningText } = require('./hours');

const app = express();
const PORT = process.env.PORT || 3000;
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Atrás de proxy/HTTPS (Render, Railway, Fly etc.) para ler o IP real e saber se é HTTPS
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
// Só serve imagens de /uploads (nunca HTML/JS enviados por alguém)
app.use('/uploads', (req, res, next) => {
  if (!/\.(jpe?g|png|webp|gif|avif)$/i.test(req.path)) return res.status(404).end();
  next();
}, express.static(UPLOAD_DIR, { maxAge: '7d' }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

// ---------------------------------------------------------------- helpers
const SESSION_DAYS = 30;

// Limite simples de tentativas por IP (em memória) contra força bruta e spam de pedidos
function rateLimit({ windowMs, max, message }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  }, windowMs).unref();
  return (req, res, next) => {
    const key = req.ip;
    const now = Date.now();
    let h = hits.get(key);
    if (!h || h.reset < now) { h = { n: 0, reset: now + windowMs }; hits.set(key, h); }
    if (++h.n > max) {
      res.setHeader('Retry-After', Math.ceil((h.reset - now) / 1000));
      return res.status(429).json({ error: message });
    }
    next();
  };
}
const authLimit = rateLimit({ windowMs: 15 * 60e3, max: 20, message: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' });
const orderLimit = rateLimit({ windowMs: 10 * 60e3, max: 15, message: 'Muitos pedidos em pouco tempo. Aguarde alguns minutos.' });

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(password, salt, 64);
  const orig = Buffer.from(hash, 'hex');
  return orig.length === test.length && crypto.timingSafeEqual(orig, test);
}

function slugify(text) {
  return String(text)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'loja';
}
function uniqueSlug(base, ignoreId = 0) {
  let slug = slugify(base);
  let i = 1;
  const stmt = db.prepare('SELECT id FROM restaurants WHERE slug = ? AND id != ?');
  while (stmt.get(slug, ignoreId)) slug = `${slugify(base)}-${++i}`;
  return slug;
}

// "29,90" | "29.90" | 29.9 -> 2990 (centavos)
function toCents(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(String(value).replace(/\s|R\$/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return NaN;
  return Math.round(n * 100);
}
const bool = (v) => (v === true || v === 1 || v === '1' || v === 'true' || v === 'on' ? 1 : 0);

function removeUpload(url) {
  if (!url || !url.startsWith('/uploads/')) return;
  const file = path.join(UPLOAD_DIR, path.basename(url));
  fs.unlink(file, () => {});
}

function createSession(res, restaurantId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = Date.now() + SESSION_DAYS * 864e5;
  db.prepare('INSERT INTO sessions (token, restaurant_id, expires_at) VALUES (?, ?, ?)').run(token, restaurantId, expires);
  res.cookie('sid', token, { httpOnly: true, sameSite: 'lax', secure: res.req.secure, maxAge: SESSION_DAYS * 864e5 });
}

function auth(req, res, next) {
  const token = req.cookies.sid;
  if (!token) return res.status(401).json({ error: 'Não autenticado' });
  const s = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
  if (!s || s.expires_at < Date.now()) {
    if (s) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    res.clearCookie('sid');
    return res.status(401).json({ error: 'Sessão expirada' });
  }
  req.restaurantId = s.restaurant_id;
  next();
}

function publicRestaurant(r) {
  if (!r) return null;
  const { password_hash, email, ...rest } = r;
  const hours = safeJSON(r.hours, {});
  return {
    ...rest,
    hours,
    paused: !!r.paused,
    pizza_enabled: !!r.pizza_enabled,
    pizza_pricing: r.pizza_pricing === 'avg' ? 'avg' : 'max',
    is_open: isOpenNow(hours, !!r.paused),
    status_text: nextOpeningText(hours, !!r.paused),
  };
}
function privateRestaurant(r) {
  const { password_hash, ...rest } = r;
  const pub = publicRestaurant(r);
  return { ...pub, email: rest.email };
}
const safeJSON = (s, fb) => { try { return JSON.parse(s); } catch { return fb; } };

function mapProduct(p) {
  return { ...p, featured: !!p.featured, available: !!p.available };
}
function mapFlavor(f) {
  return { ...f, prices: safeJSON(f.prices, {}), featured: !!f.featured, available: !!f.available };
}

// ---------------------------------------------------------------- uploads
const IMAGE_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/avif': '.avif' };
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => {
      // extensão vem do tipo da imagem, nunca do nome enviado (evita .html disfarçado)
      const ext = IMAGE_EXT[file.mimetype] || '.jpg';
      cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (IMAGE_EXT[file.mimetype]) cb(null, true);
    else cb(new Error('Envie uma imagem (JPG, PNG, WEBP, GIF ou AVIF).'));
  },
});

// ---------------------------------------------------------------- auth
app.post('/api/auth/register', authLimit, (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || String(name).trim().length < 2) return res.status(400).json({ error: 'Informe o nome do restaurante.' });
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: 'E-mail inválido.' });
  if (!password || String(password).length < 6) return res.status(400).json({ error: 'A senha deve ter pelo menos 6 caracteres.' });

  const mail = String(email).trim().toLowerCase();
  if (db.prepare('SELECT id FROM restaurants WHERE email = ?').get(mail)) {
    return res.status(409).json({ error: 'Já existe uma conta com esse e-mail.' });
  }
  const info = db.prepare('INSERT INTO restaurants (email, password_hash, name, slug) VALUES (?, ?, ?, ?)')
    .run(mail, hashPassword(String(password)), String(name).trim(), uniqueSlug(name));
  const id = Number(info.lastInsertRowid);

  // categorias iniciais para não começar com o cardápio vazio
  const ins = db.prepare('INSERT INTO categories (restaurant_id, name, position) VALUES (?, ?, ?)');
  ['Mais pedidos', 'Bebidas'].forEach((c, i) => ins.run(id, c, i));

  createSession(res, id);
  res.json({ ok: true });
});

app.post('/api/auth/login', authLimit, (req, res) => {
  const { email, password } = req.body || {};
  const r = db.prepare('SELECT * FROM restaurants WHERE email = ?').get(String(email || '').trim().toLowerCase());
  if (!r || !verifyPassword(String(password || ''), r.password_hash)) {
    return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
  }
  createSession(res, r.id);
  res.json({ ok: true });
});

app.post('/api/auth/logout', (req, res) => {
  if (req.cookies.sid) db.prepare('DELETE FROM sessions WHERE token = ?').run(req.cookies.sid);
  res.clearCookie('sid');
  res.json({ ok: true });
});

app.put('/api/auth/password', auth, (req, res) => {
  const { current, next } = req.body || {};
  const r = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(req.restaurantId);
  if (!verifyPassword(String(current || ''), r.password_hash)) return res.status(400).json({ error: 'Senha atual incorreta.' });
  if (!next || String(next).length < 6) return res.status(400).json({ error: 'A nova senha deve ter pelo menos 6 caracteres.' });
  db.prepare('UPDATE restaurants SET password_hash = ? WHERE id = ?').run(hashPassword(String(next)), r.id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- perfil
app.get('/api/me', auth, (req, res) => {
  const r = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(req.restaurantId);
  if (!r) return res.status(404).json({ error: 'Restaurante não encontrado' });
  res.json(privateRestaurant(r));
});

app.put('/api/me', auth, (req, res) => {
  const b = req.body || {};
  const r = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(req.restaurantId);
  const fields = {};

  if (b.name !== undefined) {
    if (String(b.name).trim().length < 2) return res.status(400).json({ error: 'Nome muito curto.' });
    fields.name = String(b.name).trim();
  }
  if (b.slug !== undefined) fields.slug = uniqueSlug(b.slug || b.name || r.name, r.id);
  for (const k of ['description', 'category', 'phone', 'address', 'delivery_time']) {
    if (b[k] !== undefined) fields[k] = String(b[k]).trim().slice(0, 500);
  }
  for (const k of ['delivery_fee', 'min_order']) {
    if (b[k] !== undefined) {
      const c = toCents(b[k]);
      if (Number.isNaN(c)) return res.status(400).json({ error: 'Valor inválido.' });
      fields[k] = c || 0;
    }
  }
  if (b.paused !== undefined) fields.paused = bool(b.paused);
  if (b.pizza_enabled !== undefined) fields.pizza_enabled = bool(b.pizza_enabled);
  if (b.pizza_pricing !== undefined) fields.pizza_pricing = b.pizza_pricing === 'avg' ? 'avg' : 'max';
  if (b.hours !== undefined) {
    const h = {};
    for (let d = 0; d < 7; d++) {
      const x = b.hours[d] || {};
      const okTime = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
      h[d] = { open: !!x.open, from: okTime(x.from) ? x.from : '18:00', to: okTime(x.to) ? x.to : '23:00' };
    }
    fields.hours = JSON.stringify(h);
  }

  const keys = Object.keys(fields);
  if (keys.length) {
    db.prepare(`UPDATE restaurants SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`)
      .run(...keys.map((k) => fields[k]), r.id);
  }
  res.json(privateRestaurant(db.prepare('SELECT * FROM restaurants WHERE id = ?').get(r.id)));
});

for (const kind of ['logo', 'banner']) {
  app.post(`/api/me/${kind}`, auth, upload.single('image'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Nenhuma imagem enviada.' });
    const r = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(req.restaurantId);
    removeUpload(r[kind]);
    const url = `/uploads/${req.file.filename}`;
    db.prepare(`UPDATE restaurants SET ${kind} = ? WHERE id = ?`).run(url, r.id);
    res.json({ url });
  });
  app.delete(`/api/me/${kind}`, auth, (req, res) => {
    const r = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(req.restaurantId);
    removeUpload(r[kind]);
    db.prepare(`UPDATE restaurants SET ${kind} = NULL WHERE id = ?`).run(r.id);
    res.json({ ok: true });
  });
}

// ---------------------------------------------------------------- categorias
app.get('/api/categories', auth, (req, res) => {
  res.json(db.prepare('SELECT * FROM categories WHERE restaurant_id = ? ORDER BY position, id').all(req.restaurantId));
});

app.post('/api/categories', auth, (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Informe o nome da categoria.' });
  const max = db.prepare('SELECT COALESCE(MAX(position), -1) AS m FROM categories WHERE restaurant_id = ?').get(req.restaurantId).m;
  const info = db.prepare('INSERT INTO categories (restaurant_id, name, position) VALUES (?, ?, ?)').run(req.restaurantId, name, max + 1);
  res.json(db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(info.lastInsertRowid)));
});

app.put('/api/categories/:id', auth, (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Informe o nome da categoria.' });
  const info = db.prepare('UPDATE categories SET name = ? WHERE id = ? AND restaurant_id = ?').run(name, req.params.id, req.restaurantId);
  if (!info.changes) return res.status(404).json({ error: 'Categoria não encontrada.' });
  res.json({ ok: true });
});

// reordenar: { ids: [3, 1, 2] }
app.post('/api/categories/reorder', auth, (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const stmt = db.prepare('UPDATE categories SET position = ? WHERE id = ? AND restaurant_id = ?');
  ids.forEach((id, i) => stmt.run(i, id, req.restaurantId));
  res.json({ ok: true });
});

app.delete('/api/categories/:id', auth, (req, res) => {
  const info = db.prepare('DELETE FROM categories WHERE id = ? AND restaurant_id = ?').run(req.params.id, req.restaurantId);
  if (!info.changes) return res.status(404).json({ error: 'Categoria não encontrada.' });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- produtos
app.get('/api/products', auth, (req, res) => {
  res.json(db.prepare('SELECT * FROM products WHERE restaurant_id = ? ORDER BY position, id').all(req.restaurantId).map(mapProduct));
});

function readProductBody(b, partial) {
  const out = {};
  if (b.name !== undefined || !partial) {
    const name = String(b.name || '').trim();
    if (!name) throw new Error('Informe o nome do produto.');
    out.name = name.slice(0, 120);
  }
  if (b.description !== undefined) out.description = String(b.description).trim().slice(0, 1000);
  if (b.price !== undefined || !partial) {
    const p = toCents(b.price);
    if (!p || Number.isNaN(p)) throw new Error('Informe um preço válido.');
    out.price = p;
  }
  if (b.promo_price !== undefined) {
    const pp = toCents(b.promo_price);
    if (Number.isNaN(pp)) throw new Error('Preço promocional inválido.');
    out.promo_price = pp || null;
  }
  if (b.category_id !== undefined) out.category_id = b.category_id ? Number(b.category_id) : null;
  if (b.featured !== undefined) out.featured = bool(b.featured);
  if (b.available !== undefined) out.available = bool(b.available);
  if (b.serves !== undefined) out.serves = Math.max(1, Math.min(20, parseInt(b.serves, 10) || 1));
  return out;
}

function checkCategory(categoryId, restaurantId) {
  if (!categoryId) return;
  if (!db.prepare('SELECT id FROM categories WHERE id = ? AND restaurant_id = ?').get(categoryId, restaurantId)) {
    throw new Error('Categoria inválida.');
  }
}

app.post('/api/products', auth, upload.single('image'), (req, res) => {
  try {
    const data = readProductBody(req.body || {}, false);
    if (data.promo_price && data.promo_price >= data.price) throw new Error('O preço promocional deve ser menor que o preço normal.');
    checkCategory(data.category_id, req.restaurantId);
    if (req.file) data.image = `/uploads/${req.file.filename}`;
    data.restaurant_id = req.restaurantId;
    data.position = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM products WHERE restaurant_id = ?').get(req.restaurantId).p;
    const keys = Object.keys(data);
    const info = db.prepare(`INSERT INTO products (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...keys.map((k) => data[k]));
    res.json(mapProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(Number(info.lastInsertRowid))));
  } catch (e) {
    if (req.file) removeUpload(`/uploads/${req.file.filename}`);
    res.status(400).json({ error: e.message });
  }
});

// PUT aceita multipart (com imagem) ou JSON (edições rápidas: destaque, disponível...)
app.put('/api/products/:id', auth, upload.single('image'), (req, res) => {
  const p = db.prepare('SELECT * FROM products WHERE id = ? AND restaurant_id = ?').get(req.params.id, req.restaurantId);
  if (!p) {
    if (req.file) removeUpload(`/uploads/${req.file.filename}`);
    return res.status(404).json({ error: 'Produto não encontrado.' });
  }
  try {
    const data = readProductBody(req.body || {}, true);
    const price = data.price ?? p.price;
    const promo = data.promo_price !== undefined ? data.promo_price : p.promo_price;
    if (promo && promo >= price) throw new Error('O preço promocional deve ser menor que o preço normal.');
    if (data.category_id !== undefined) checkCategory(data.category_id, req.restaurantId);
    if (req.file) {
      removeUpload(p.image);
      data.image = `/uploads/${req.file.filename}`;
    } else if (bool(req.body?.remove_image)) {
      removeUpload(p.image);
      data.image = null;
    }
    const keys = Object.keys(data);
    if (keys.length) {
      db.prepare(`UPDATE products SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => data[k]), p.id);
    }
    res.json(mapProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(p.id)));
  } catch (e) {
    if (req.file) removeUpload(`/uploads/${req.file.filename}`);
    res.status(400).json({ error: e.message });
  }
});

app.delete('/api/products/:id', auth, (req, res) => {
  const p = db.prepare('SELECT * FROM products WHERE id = ? AND restaurant_id = ?').get(req.params.id, req.restaurantId);
  if (!p) return res.status(404).json({ error: 'Produto não encontrado.' });
  removeUpload(p.image);
  db.prepare('DELETE FROM products WHERE id = ?').run(p.id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- pizzas (tamanhos e sabores)
app.get('/api/pizza/sizes', auth, (req, res) => {
  res.json(db.prepare('SELECT * FROM pizza_sizes WHERE restaurant_id = ? ORDER BY position, id').all(req.restaurantId));
});

app.post('/api/pizza/sizes', auth, (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim().slice(0, 60);
  if (!name) return res.status(400).json({ error: 'Informe o nome do tamanho.' });
  const slices = Math.max(1, Math.min(32, parseInt(b.slices, 10) || 8));
  const maxFlavors = Math.max(1, Math.min(6, parseInt(b.max_flavors, 10) || 2));
  const pos = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM pizza_sizes WHERE restaurant_id = ?').get(req.restaurantId).p;
  const info = db.prepare('INSERT INTO pizza_sizes (restaurant_id, name, slices, max_flavors, position) VALUES (?, ?, ?, ?, ?)')
    .run(req.restaurantId, name, slices, maxFlavors, pos);
  res.json(db.prepare('SELECT * FROM pizza_sizes WHERE id = ?').get(Number(info.lastInsertRowid)));
});

app.put('/api/pizza/sizes/:id', auth, (req, res) => {
  const s = db.prepare('SELECT * FROM pizza_sizes WHERE id = ? AND restaurant_id = ?').get(req.params.id, req.restaurantId);
  if (!s) return res.status(404).json({ error: 'Tamanho não encontrado.' });
  const b = req.body || {};
  const name = b.name !== undefined ? String(b.name).trim().slice(0, 60) : s.name;
  if (!name) return res.status(400).json({ error: 'Informe o nome do tamanho.' });
  const slices = b.slices !== undefined ? Math.max(1, Math.min(32, parseInt(b.slices, 10) || 8)) : s.slices;
  const maxFlavors = b.max_flavors !== undefined ? Math.max(1, Math.min(6, parseInt(b.max_flavors, 10) || 2)) : s.max_flavors;
  db.prepare('UPDATE pizza_sizes SET name = ?, slices = ?, max_flavors = ? WHERE id = ?').run(name, slices, maxFlavors, s.id);
  res.json(db.prepare('SELECT * FROM pizza_sizes WHERE id = ?').get(s.id));
});

app.delete('/api/pizza/sizes/:id', auth, (req, res) => {
  const info = db.prepare('DELETE FROM pizza_sizes WHERE id = ? AND restaurant_id = ?').run(req.params.id, req.restaurantId);
  if (!info.changes) return res.status(404).json({ error: 'Tamanho não encontrado.' });
  res.json({ ok: true });
});

function parseFlavorPrices(raw) {
  const obj = typeof raw === 'string' ? safeJSON(raw, {}) : (raw || {});
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const c = toCents(v);
    if (Number.isNaN(c)) throw new Error('Preço inválido em um dos tamanhos.');
    if (c && c > 0) out[String(k)] = c;
  }
  return out;
}

function readFlavorBody(b, partial) {
  const out = {};
  if (b.name !== undefined || !partial) {
    const name = String(b.name || '').trim();
    if (!name) throw new Error('Informe o nome do sabor.');
    out.name = name.slice(0, 120);
  }
  if (b.description !== undefined) out.description = String(b.description).trim().slice(0, 1000);
  if (b.category !== undefined) out.category = String(b.category || 'Tradicionais').trim().slice(0, 60) || 'Tradicionais';
  if (b.prices !== undefined || !partial) {
    const prices = parseFlavorPrices(b.prices);
    if (!Object.keys(prices).length && !partial) throw new Error('Informe o preço em pelo menos um tamanho.');
    out.prices = JSON.stringify(prices);
  }
  if (b.featured !== undefined) out.featured = bool(b.featured);
  if (b.available !== undefined) out.available = bool(b.available);
  return out;
}

app.get('/api/pizza/flavors', auth, (req, res) => {
  res.json(db.prepare('SELECT * FROM pizza_flavors WHERE restaurant_id = ? ORDER BY position, id').all(req.restaurantId).map(mapFlavor));
});

app.post('/api/pizza/flavors', auth, upload.single('image'), (req, res) => {
  try {
    const data = readFlavorBody(req.body || {}, false);
    if (req.file) data.image = `/uploads/${req.file.filename}`;
    data.restaurant_id = req.restaurantId;
    data.position = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM pizza_flavors WHERE restaurant_id = ?').get(req.restaurantId).p;
    const keys = Object.keys(data);
    const info = db.prepare(`INSERT INTO pizza_flavors (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...keys.map((k) => data[k]));
    res.json(mapFlavor(db.prepare('SELECT * FROM pizza_flavors WHERE id = ?').get(Number(info.lastInsertRowid))));
  } catch (e) {
    if (req.file) removeUpload(`/uploads/${req.file.filename}`);
    res.status(400).json({ error: e.message });
  }
});

app.put('/api/pizza/flavors/:id', auth, upload.single('image'), (req, res) => {
  const f = db.prepare('SELECT * FROM pizza_flavors WHERE id = ? AND restaurant_id = ?').get(req.params.id, req.restaurantId);
  if (!f) {
    if (req.file) removeUpload(`/uploads/${req.file.filename}`);
    return res.status(404).json({ error: 'Sabor não encontrado.' });
  }
  try {
    const data = readFlavorBody(req.body || {}, true);
    if (req.file) {
      removeUpload(f.image);
      data.image = `/uploads/${req.file.filename}`;
    } else if (bool(req.body?.remove_image)) {
      removeUpload(f.image);
      data.image = null;
    }
    const keys = Object.keys(data);
    if (keys.length) {
      db.prepare(`UPDATE pizza_flavors SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => data[k]), f.id);
    }
    res.json(mapFlavor(db.prepare('SELECT * FROM pizza_flavors WHERE id = ?').get(f.id)));
  } catch (e) {
    if (req.file) removeUpload(`/uploads/${req.file.filename}`);
    res.status(400).json({ error: e.message });
  }
});

app.delete('/api/pizza/flavors/:id', auth, (req, res) => {
  const f = db.prepare('SELECT * FROM pizza_flavors WHERE id = ? AND restaurant_id = ?').get(req.params.id, req.restaurantId);
  if (!f) return res.status(404).json({ error: 'Sabor não encontrado.' });
  removeUpload(f.image);
  db.prepare('DELETE FROM pizza_flavors WHERE id = ?').run(f.id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- pedidos + SSE (tempo real)
const orderStreams = new Map(); // restaurantId -> Set<res>
function emitOrder(restaurantId, event, payload) {
  const clients = orderStreams.get(restaurantId);
  if (!clients) return;
  const msg = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  clients.forEach((res) => res.write(msg));
}

function mapOrder(o) {
  return { ...o, items: safeJSON(o.items, []) };
}

// Recalcula um item da sacola a partir do cardápio salvo.
// Produto: key "prod-<id>" (ou product_id). Pizza: key "pizza-<sizeId>-<flavorId>-<flavorId>..."
const FRACTIONS = { 2: '½', 3: '⅓', 4: '¼', 5: '⅕', 6: '⅙' };
function priceOrderItem(r, it) {
  const qty = Math.max(1, Math.min(50, parseInt(it.qty, 10) || 1));
  const note = String(it.note || '').slice(0, 200);
  const key = String(it.key || '');

  const prodMatch = key.match(/^prod-(\d+)$/);
  const productId = it.product_id ?? (prodMatch && prodMatch[1]);
  if (productId) {
    const p = db.prepare('SELECT * FROM products WHERE id = ? AND restaurant_id = ? AND available = 1').get(Number(productId), r.id);
    if (!p) throw new Error('Um item da sacola não está mais disponível. Remova-o e tente de novo.');
    return { key: `prod-${p.id}`, name: p.name, details: '', note, qty, unitPrice: p.promo_price || p.price };
  }

  const pizzaMatch = key.match(/^pizza-(\d+)-(\d+(?:-\d+)*)$/);
  if (pizzaMatch) {
    if (!r.pizza_enabled) throw new Error('Esta loja não está vendendo pizzas montadas no momento.');
    const size = db.prepare('SELECT * FROM pizza_sizes WHERE id = ? AND restaurant_id = ?').get(Number(pizzaMatch[1]), r.id);
    if (!size) throw new Error('Tamanho de pizza inválido. Monte a pizza de novo.');
    const ids = [...new Set(pizzaMatch[2].split('-').map(Number))];
    if (ids.length > size.max_flavors) throw new Error(`O tamanho ${size.name} aceita até ${size.max_flavors} sabores.`);
    const flavors = ids.map((id) =>
      db.prepare('SELECT * FROM pizza_flavors WHERE id = ? AND restaurant_id = ? AND available = 1').get(id, r.id));
    if (flavors.some((f) => !f)) throw new Error('Um sabor da sua pizza não está mais disponível. Monte a pizza de novo.');
    const prices = flavors.map((f) => safeJSON(f.prices, {})[size.id] || 0).filter((v) => v > 0);
    if (!prices.length) throw new Error('Sabor sem preço para esse tamanho. Monte a pizza de novo.');
    const unitPrice = r.pizza_pricing === 'avg'
      ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length)
      : Math.max(...prices);
    const frac = FRACTIONS[flavors.length] || '';
    return {
      key: `pizza-${size.id}-${ids.join('-')}`,
      name: `Pizza ${size.name} (${size.slices} fatias)`,
      details: flavors.map((f) => `${frac ? frac + ' ' : ''}${f.name}`).join(' + '),
      note,
      qty,
      unitPrice,
    };
  }
  throw new Error('Item inválido na sacola. Limpe a sacola e adicione os itens de novo.');
}

const ORDER_STATUSES = new Set(['new', 'preparing', 'dispatched', 'done', 'canceled']);

app.get('/api/orders/stream', auth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write('event: ping\ndata: ok\n\n');

  if (!orderStreams.has(req.restaurantId)) orderStreams.set(req.restaurantId, new Set());
  const set = orderStreams.get(req.restaurantId);
  set.add(res);

  const timer = setInterval(() => res.write(': keepalive\n\n'), 25000);
  req.on('close', () => {
    clearInterval(timer);
    set.delete(res);
  });
});

app.get('/api/orders', auth, (req, res) => {
  const rows = db.prepare('SELECT * FROM orders WHERE restaurant_id = ? ORDER BY id DESC LIMIT 100').all(req.restaurantId);
  res.json(rows.map(mapOrder));
});

app.put('/api/orders/:id/status', auth, (req, res) => {
  const status = String(req.body?.status || '');
  if (!ORDER_STATUSES.has(status)) return res.status(400).json({ error: 'Status inválido.' });
  const o = db.prepare('SELECT * FROM orders WHERE id = ? AND restaurant_id = ?').get(req.params.id, req.restaurantId);
  if (!o) return res.status(404).json({ error: 'Pedido não encontrado.' });

  db.prepare("UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, o.id);
  const updated = mapOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(o.id));
  emitOrder(req.restaurantId, 'order_updated', updated);
  res.json(updated);
});

app.post('/api/public/restaurants/:slug/orders', orderLimit, (req, res) => {
  const r = db.prepare('SELECT * FROM restaurants WHERE slug = ?').get(req.params.slug);
  if (!r) return res.status(404).json({ error: 'Loja não encontrada.' });
  const hours = safeJSON(r.hours, {});
  if (!isOpenNow(hours, !!r.paused)) return res.status(400).json({ error: 'A loja está fechada no momento.' });

  const b = req.body || {};
  const customerName = String(b.customer_name || '').trim().slice(0, 100);
  const customerPhone = String(b.customer_phone || '').trim().slice(0, 30);
  const deliveryMode = b.delivery_mode === 'pickup' ? 'pickup' : 'delivery';
  const address = String(b.address || '').trim().slice(0, 300);
  const paymentMethod = String(b.payment_method || 'Pix').trim().slice(0, 40);
  const changeFor = String(b.change_for || '').trim().slice(0, 40);
  const note = String(b.note || '').trim().slice(0, 300);
  const rawItems = Array.isArray(b.items) ? b.items : [];

  if (!customerName) return res.status(400).json({ error: 'Informe seu nome.' });
  if (customerPhone.replace(/\D/g, '').length < 8) return res.status(400).json({ error: 'Informe seu WhatsApp para contato.' });
  if (deliveryMode === 'delivery' && !address) return res.status(400).json({ error: 'Informe o endereço de entrega.' });
  if (!rawItems.length) return res.status(400).json({ error: 'A sacola está vazia.' });

  // Nome e preço vêm SEMPRE do banco: o navegador só diz o que foi escolhido.
  let items;
  try {
    items = rawItems.slice(0, 50).map((it) => priceOrderItem(r, it));
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }

  const subtotal = items.reduce((s, it) => s + it.unitPrice * it.qty, 0);
  if (deliveryMode === 'delivery' && r.min_order > 0 && subtotal < r.min_order) {
    return res.status(400).json({ error: 'O pedido não atingiu o valor mínimo para entrega.' });
  }
  const deliveryFee = deliveryMode === 'delivery' ? (r.delivery_fee || 0) : 0;
  const total = subtotal + deliveryFee;

  const nextCode = db.prepare('SELECT COALESCE(MAX(code), 1000) + 1 AS c FROM orders WHERE restaurant_id = ?').get(r.id).c;
  const info = db.prepare(`
    INSERT INTO orders (restaurant_id, code, customer_name, customer_phone, delivery_mode, address, payment_method, change_for, note, items, subtotal, delivery_fee, total, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new')
  `).run(r.id, nextCode, customerName, customerPhone, deliveryMode, address, paymentMethod, changeFor, note, JSON.stringify(items), subtotal, deliveryFee, total);

  const created = mapOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(info.lastInsertRowid)));
  emitOrder(r.id, 'new_order', created);
  res.json(created);
});

// ---------------------------------------------------------------- vitrine pública
app.get('/api/public/restaurants', (req, res) => {
  const rows = db.prepare('SELECT * FROM restaurants').all().map(publicRestaurant);
  const promoCount = db.prepare(`SELECT restaurant_id, COUNT(*) AS n FROM products
    WHERE promo_price IS NOT NULL AND available = 1 GROUP BY restaurant_id`).all();
  const promos = Object.fromEntries(promoCount.map((x) => [x.restaurant_id, x.n]));
  rows.forEach((r) => (r.promo_count = promos[r.id] || 0));
  // abertos primeiro — essa é a ideia central da plataforma
  rows.sort((a, b) => (b.is_open - a.is_open) || (b.promo_count - a.promo_count) || a.name.localeCompare(b.name));
  res.json(rows);
});

app.get('/api/public/restaurants/:slug', (req, res) => {
  const r = db.prepare('SELECT * FROM restaurants WHERE slug = ?').get(req.params.slug);
  if (!r) return res.status(404).json({ error: 'Loja não encontrada.' });
  const categories = db.prepare('SELECT id, name FROM categories WHERE restaurant_id = ? ORDER BY position, id').all(r.id);
  const products = db.prepare('SELECT * FROM products WHERE restaurant_id = ? AND available = 1 ORDER BY position, id').all(r.id).map(mapProduct);
  const sizes = r.pizza_enabled ? db.prepare('SELECT * FROM pizza_sizes WHERE restaurant_id = ? ORDER BY position, id').all(r.id) : [];
  const flavors = r.pizza_enabled ? db.prepare('SELECT * FROM pizza_flavors WHERE restaurant_id = ? AND available = 1 ORDER BY position, id').all(r.id).map(mapFlavor) : [];
  res.json({
    restaurant: publicRestaurant(r),
    categories,
    products,
    pizza: { enabled: !!r.pizza_enabled, pricing: r.pizza_pricing === 'avg' ? 'avg' : 'max', sizes, flavors },
  });
});

// ---------------------------------------------------------------- páginas
app.get('/loja/:slug', (req, res) => res.sendFile(path.join(__dirname, 'public', 'loja.html')));
app.get('/painel', (req, res) => res.sendFile(path.join(__dirname, 'public', 'painel.html')));

// erros (multer, etc.)
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'Imagem muito grande (máx. 5 MB).' });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Dados inválidos.' });
  if (err instanceof multer.MulterError || err.message?.startsWith('Envie uma imagem') || err.expose) {
    return res.status(400).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: 'Erro inesperado.' });
});

// limpa sessões expiradas na inicialização e a cada 6 horas
const cleanSessions = () => db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
cleanSessions();
setInterval(cleanSessions, 6 * 3600e3).unref();

app.listen(PORT, () => console.log(`\n  ▶ Servidor rodando em http://localhost:${PORT}\n`));
