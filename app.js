// API da área do restaurante + vitrine pública.
// Roda igual no computador (server.js) e na Vercel (api/index.js).
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const multer = require('multer');
const { all, one } = require('./db');
const { isOpenNow, nextOpeningText, minutesUntilClose, opensLate } = require('./hours');
const { saveImage, removeImage, UPLOAD_DIR, USE_BLOB } = require('./storage');

const app = express();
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

// SEED_DEMO=1: cria as lojas de exemplo na primeira visita, se o banco estiver vazio
let seedChecked = process.env.SEED_DEMO !== '1';
app.use('/api', async (req, res, next) => {
  if (!seedChecked) {
    seedChecked = true;
    try {
      const { n } = await one('SELECT COUNT(*)::int AS n FROM restaurants');
      if (!n) {
        const seed = require('./seed');
        await seed.seedDemo({ log: () => {} });
        await seed.seedDemoOrders(DEMO_EMAIL);
      }
    } catch (e) {
      console.warn('Seed de exemplo não rodou:', e.message);
    }
  }
  next();
});

// Local: serve as páginas e as fotos. Na Vercel isso é feito pelo CDN (vercel.json).
if (!process.env.VERCEL) {
  if (!USE_BLOB) {
    app.use('/uploads', (req, res, next) => {
      if (!/\.(jpe?g|png|webp|gif|avif)$/i.test(req.path)) return res.status(404).end();
      next();
    }, express.static(UPLOAD_DIR, { maxAge: '7d' }));
  }
  app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
  app.get('/loja/:slug', (req, res) => res.sendFile(path.join(__dirname, 'public', 'loja.html')));
  app.get('/painel', (req, res) => res.sendFile(path.join(__dirname, 'public', 'painel.html')));
}

// ---------------------------------------------------------------- helpers
const SESSION_DAYS = 30;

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
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'loja';
}
async function uniqueSlug(base, ignoreId = 0) {
  let slug = slugify(base);
  let i = 1;
  while (await one('SELECT id FROM restaurants WHERE slug = $1 AND id <> $2', [slug, ignoreId])) slug = `${slugify(base)}-${++i}`;
  return slug;
}

// "29,90" | "29.90" | 29.9 -> 2990 (centavos)
function toCents(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(String(value).replace(/\s|R\$/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n < 0 || n > 1e6) return NaN;
  return Math.round(n * 100);
}
const bool = (v) => (v === true || v === 1 || v === '1' || v === 'true' || v === 'on' ? 1 : 0);
const toId = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : 0; };
// Só os números do WhatsApp, com DDD e sem o 55: "(77) 99999-0000" -> "77999990000". Vazio se for inválido.
const phoneDigits = (v) => {
  const d = String(v || '').replace(/\D/g, '').replace(/^0+/, '').replace(/^55(?=\d{10,11}$)/, '');
  return d.length === 10 || d.length === 11 ? d : '';
};
const safeJSON = (s, fb) => { try { return JSON.parse(s); } catch { return fb; } };

// Limite de tentativas por IP, guardado no banco (funciona com várias instâncias na Vercel)
function rateLimit({ name, windowMs, max, message }) {
  return async (req, res, next) => {
    const now = Date.now();
    const row = await one(
      `INSERT INTO rate_limits (key, n, reset_at) VALUES ($1, 1, $2)
       ON CONFLICT (key) DO UPDATE SET
         n = CASE WHEN rate_limits.reset_at < $3 THEN 1 ELSE rate_limits.n + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at < $3 THEN $2 ELSE rate_limits.reset_at END
       RETURNING n, reset_at`,
      [`${name}:${req.ip}`, now + windowMs, now]
    );
    if (row.n > max) {
      res.setHeader('Retry-After', Math.ceil((Number(row.reset_at) - now) / 1000));
      return res.status(429).json({ error: message });
    }
    next();
  };
}
const authLimit = rateLimit({ name: 'auth', windowMs: 15 * 60e3, max: 20, message: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' });
const customerLimit = rateLimit({ name: 'customer', windowMs: 10 * 60e3, max: 20, message: 'Muitas consultas. Digite seu nome.' });
const orderLimit = rateLimit({ name: 'order', windowMs: 10 * 60e3, max: 15, message: 'Muitos pedidos em pouco tempo. Aguarde alguns minutos.' });

// limpeza ocasional (sessões vencidas e contadores antigos)
let lastCleanup = 0;
async function cleanup() {
  if (Date.now() - lastCleanup < 6 * 3600e3) return;
  lastCleanup = Date.now();
  await all('DELETE FROM sessions WHERE expires_at < $1', [Date.now()]);
  await all("DELETE FROM rate_limits WHERE reset_at < $1 AND key NOT LIKE 'demo-reset%'", [Date.now()]);
}

async function createSession(req, res, restaurantId) {
  const token = crypto.randomBytes(32).toString('hex');
  await all('INSERT INTO sessions (token, restaurant_id, expires_at) VALUES ($1, $2, $3)', [token, restaurantId, Date.now() + SESSION_DAYS * 864e5]);
  res.cookie('sid', token, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: SESSION_DAYS * 864e5 });
}

// Conta de demonstração: qualquer pessoa entra sem cadastro (botão em /entrar)
const DEMO_EMAIL = (process.env.DEMO_EMAIL || 'pizza@demo.com').toLowerCase();
const DEMO_RESET_HOURS = 12;
const DEMO_BLOCKED = 'Na demonstração não dá para fazer isso. Cadastre seu restaurante grátis para usar tudo.';

async function auth(req, res, next) {
  const token = req.cookies.sid;
  if (!token) return res.status(401).json({ error: 'Não autenticado' });
  const s = await one('SELECT s.*, r.email, r.is_demo FROM sessions s JOIN restaurants r ON r.id = s.restaurant_id WHERE s.token = $1', [token]);
  // lojas de exemplo que não são a demo oficial não têm painel (a senha delas é pública)
  if (!s || Number(s.expires_at) < Date.now() || (s.is_demo && s.email !== DEMO_EMAIL)) {
    if (s) await all('DELETE FROM sessions WHERE token = $1', [token]);
    res.clearCookie('sid');
    return res.status(401).json({ error: 'Sessão expirada' });
  }
  req.restaurantId = s.restaurant_id;
  req.isDemo = s.email === DEMO_EMAIL;
  next();
}

// Bloqueia na conta demo o que estragaria a demonstração para os próximos (senha, fotos, exclusões)
function noDemo(req, res, next) {
  if (req.isDemo) return res.status(403).json({ error: DEMO_BLOCKED });
  next();
}
function noDemoUpload(req, res, next) {
  if (req.isDemo && req.file) return res.status(403).json({ error: 'Na demonstração não dá para enviar fotos. Cadastre seu restaurante grátis para usar tudo.' });
  next();
}

function publicRestaurant(r) {
  if (!r) return null;
  const { password_hash, email, order_seq, ...rest } = r;
  const hours = safeJSON(r.hours, {});
  return {
    ...rest,
    is_demo: !!r.is_demo,
    pizza_extras: pizzaExtras(r),
    hours,
    paused: !!r.paused,
    pizza_enabled: !!r.pizza_enabled,
    pizza_pricing: 'max',
    is_open: isOpenNow(hours, !!r.paused),
    status_text: nextOpeningText(hours, !!r.paused),
    closes_in: minutesUntilClose(hours, !!r.paused),
    late_night: opensLate(hours),
  };
}
const privateRestaurant = (r) => ({ ...publicRestaurant(r), email: r.email, demo: r.email === DEMO_EMAIL });
const mapProduct = (p) => ({ ...p, featured: !!p.featured, available: !!p.available });
const mapFlavor = (f) => ({ ...f, prices: safeJSON(f.prices, {}), promo_prices: safeJSON(f.promo_prices, {}), featured: !!f.featured, available: !!f.available });
// preço do sabor no tamanho: vale o promocional, se houver e for menor
const flavorPrice = (f, sizeId) => {
  const price = safeJSON(f.prices, {})[sizeId] || 0;
  const promo = safeJSON(f.promo_prices, {})[sizeId] || 0;
  return promo > 0 && promo < price ? promo : price;
};
// borda (só uma por pizza) ou adicional (quantos quiser)
const extraType = (x) => (x.type === 'borda' || x.type === 'adicional' ? x.type : /^borda/i.test(x.name) ? 'borda' : 'adicional');
const pizzaExtras = (r) => safeJSON(r.pizza_extras, []).map((x) => ({ ...x, type: extraType(x) }));
const getRestaurant = (id) => one('SELECT * FROM restaurants WHERE id = $1', [id]);

// UPDATE/INSERT dinâmico com nomes de coluna fixos (vêm do código, nunca do usuário)
async function updateRow(table, id, data) {
  const keys = Object.keys(data);
  if (!keys.length) return;
  await all(`UPDATE ${table} SET ${keys.map((k, i) => `${k} = $${i + 1}`).join(', ')} WHERE id = $${keys.length + 1}`, [...keys.map((k) => data[k]), id]);
}
async function insertRow(table, data) {
  const keys = Object.keys(data);
  return one(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`, keys.map((k) => data[k]));
}

// ---------------------------------------------------------------- uploads (em memória -> Blob ou disco)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 }, // a Vercel aceita até 4,5 MB por requisição
  fileFilter: (req, file, cb) => {
    if (/^image\/(jpeg|png|webp|gif|avif)$/.test(file.mimetype)) cb(null, true);
    else cb(Object.assign(new Error('Envie uma imagem (JPG, PNG, WEBP, GIF ou AVIF).'), { expose: true }));
  },
});

// ---------------------------------------------------------------- auth
// loja nova começa fechada em todos os dias: só aparece aberta quando o dono definir os horários
const CLOSED_HOURS = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, { open: false, from: '18:00', to: '23:00' }])));

app.post('/api/auth/register', authLimit, async (req, res) => {
  const { name, email, password, phone } = req.body || {};
  if (!name || String(name).trim().length < 2) return res.status(400).json({ error: 'Informe o nome do restaurante.' });
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: 'E-mail inválido.' });
  if (!phoneDigits(phone)) return res.status(400).json({ error: 'Informe o WhatsApp da loja, com DDD. É nele que os pedidos chegam.' });
  if (!password || String(password).length < 6) return res.status(400).json({ error: 'A senha deve ter pelo menos 6 caracteres.' });

  const mail = String(email).trim().toLowerCase();
  if (await one('SELECT id FROM restaurants WHERE email = $1', [mail])) {
    return res.status(409).json({ error: 'Já existe uma conta com esse e-mail.' });
  }
  const r = await insertRow('restaurants', {
    email: mail, password_hash: hashPassword(String(password)), name: String(name).trim().slice(0, 120), slug: await uniqueSlug(name),
    phone: String(phone).trim().slice(0, 30), hours: CLOSED_HOURS,
  });
  // categorias iniciais para não começar com o cardápio vazio
  for (const [i, c] of ['Mais pedidos', 'Bebidas'].entries()) {
    await all('INSERT INTO categories (restaurant_id, name, position) VALUES ($1, $2, $3)', [r.id, c, i]);
  }
  await createSession(req, res, r.id);
  res.json({ ok: true });
});

app.post('/api/auth/login', authLimit, async (req, res) => {
  const { email, password } = req.body || {};
  const r = await one('SELECT * FROM restaurants WHERE email = $1', [String(email || '').trim().toLowerCase()]);
  if (!r || !verifyPassword(String(password || ''), r.password_hash)) {
    return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
  }
  if (r.is_demo) return res.status(403).json({ error: 'Esta é uma loja de exemplo. Use o botão "Entrar no restaurante demo".' });
  await createSession(req, res, r.id);
  cleanup().catch(() => {});
  res.json({ ok: true });
});

app.post('/api/auth/demo', authLimit, async (req, res) => {
  // a cada 12h a demo volta ao original (cardápio, fotos e pedidos de exemplo)
  const now = Date.now();
  const due = await one(`INSERT INTO rate_limits (key, n, reset_at) VALUES ('demo-reset-v3', 0, $1)
    ON CONFLICT (key) DO UPDATE SET reset_at = $1 WHERE rate_limits.reset_at < $2 RETURNING key`, [now + DEMO_RESET_HOURS * 3600e3, now]);
  if (due) {
    try { await require('./seed').resetDemo(DEMO_EMAIL); } catch (e) { console.error('reset da demo falhou', e); }
  }
  const r = await one('SELECT id FROM restaurants WHERE email = $1', [DEMO_EMAIL]);
  if (!r) return res.status(404).json({ error: 'A demonstração não está disponível no momento.' });
  await createSession(req, res, r.id);
  res.json({ ok: true });
});

app.post('/api/auth/logout', async (req, res) => {
  if (req.cookies.sid) await all('DELETE FROM sessions WHERE token = $1', [req.cookies.sid]);
  res.clearCookie('sid');
  res.json({ ok: true });
});

app.put('/api/auth/password', auth, noDemo, async (req, res) => {
  const { current, next } = req.body || {};
  const r = await getRestaurant(req.restaurantId);
  if (!verifyPassword(String(current || ''), r.password_hash)) return res.status(400).json({ error: 'Senha atual incorreta.' });
  if (!next || String(next).length < 6) return res.status(400).json({ error: 'A nova senha deve ter pelo menos 6 caracteres.' });
  await all('UPDATE restaurants SET password_hash = $1 WHERE id = $2', [hashPassword(String(next)), r.id]);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- perfil
app.get('/api/me', auth, async (req, res) => {
  const r = await getRestaurant(req.restaurantId);
  if (!r) return res.status(404).json({ error: 'Restaurante não encontrado' });
  res.json(privateRestaurant(r));
});

app.put('/api/me', auth, async (req, res) => {
  const b = req.body || {};
  const r = await getRestaurant(req.restaurantId);
  const fields = {};

  if (b.name !== undefined) {
    if (String(b.name).trim().length < 2) return res.status(400).json({ error: 'Nome muito curto.' });
    fields.name = String(b.name).trim().slice(0, 120);
  }
  if (b.slug !== undefined && !req.isDemo) fields.slug = await uniqueSlug(b.slug || b.name || r.name, r.id);
  for (const k of ['description', 'category', 'phone', 'address', 'delivery_time']) {
    if (b[k] !== undefined) fields[k] = String(b[k]).trim().slice(0, 500);
  }
  if (req.isDemo) delete fields.phone; // a demo é aberta a todos: ninguém troca o número que recebe os testes
  if (fields.phone !== undefined && !phoneDigits(fields.phone)) {
    return res.status(400).json({ error: 'Informe o WhatsApp da loja, com DDD. É nele que os pedidos chegam.' });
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
  if (b.pizza_extras !== undefined) {
    // bordas e adicionais da pizza: [{ name, price }]
    const list = Array.isArray(b.pizza_extras) ? b.pizza_extras.slice(0, 30) : [];
    const out = [];
    for (const x of list) {
      const name = String(x?.name || '').trim().slice(0, 60);
      if (!name) continue;
      const price = toCents(x?.price);
      if (Number.isNaN(price)) return res.status(400).json({ error: `Preço inválido em "${name}".` });
      if (out.some((o) => o.name.toLowerCase() === name.toLowerCase())) continue;
      out.push({ name, price: price || 0, type: extraType({ name, type: x?.type }) });
    }
    fields.pizza_extras = JSON.stringify(out);
  }
  if (b.hours !== undefined) {
    const h = {};
    const okTime = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
    for (let d = 0; d < 7; d++) {
      const x = (b.hours && b.hours[d]) || {};
      h[d] = { open: !!x.open, from: okTime(x.from) ? x.from : '18:00', to: okTime(x.to) ? x.to : '23:00' };
    }
    fields.hours = JSON.stringify(h);
  }
  await updateRow('restaurants', r.id, fields);
  res.json(privateRestaurant(await getRestaurant(r.id)));
});

for (const kind of ['logo', 'banner']) {
  app.post(`/api/me/${kind}`, auth, noDemo, upload.single('image'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Nenhuma imagem enviada.' });
    const url = await saveImage(req.file);
    const r = await getRestaurant(req.restaurantId);
    await all(`UPDATE restaurants SET ${kind} = $1 WHERE id = $2`, [url, r.id]);
    await removeImage(r[kind]);
    res.json({ url });
  });
  app.delete(`/api/me/${kind}`, auth, noDemo, async (req, res) => {
    const r = await getRestaurant(req.restaurantId);
    await all(`UPDATE restaurants SET ${kind} = NULL WHERE id = $1`, [r.id]);
    await removeImage(r[kind]);
    res.json({ ok: true });
  });
}

// ---------------------------------------------------------------- categorias
app.get('/api/categories', auth, async (req, res) => {
  res.json(await all('SELECT * FROM categories WHERE restaurant_id = $1 ORDER BY position, id', [req.restaurantId]));
});

app.post('/api/categories', auth, async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 80);
  if (!name) return res.status(400).json({ error: 'Informe o nome da categoria.' });
  const { m } = await one('SELECT COALESCE(MAX(position), -1)::int AS m FROM categories WHERE restaurant_id = $1', [req.restaurantId]);
  res.json(await insertRow('categories', { restaurant_id: req.restaurantId, name, position: m + 1 }));
});

app.put('/api/categories/:id', auth, async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 80);
  if (!name) return res.status(400).json({ error: 'Informe o nome da categoria.' });
  const row = await one('UPDATE categories SET name = $1 WHERE id = $2 AND restaurant_id = $3 RETURNING id', [name, toId(req.params.id), req.restaurantId]);
  if (!row) return res.status(404).json({ error: 'Categoria não encontrada.' });
  res.json({ ok: true });
});

// reordenar: { ids: [3, 1, 2] }
app.post('/api/categories/reorder', auth, async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 200) : [];
  for (const [i, id] of ids.entries()) {
    await all('UPDATE categories SET position = $1 WHERE id = $2 AND restaurant_id = $3', [i, toId(id), req.restaurantId]);
  }
  res.json({ ok: true });
});

app.delete('/api/categories/:id', auth, noDemo, async (req, res) => {
  const row = await one('DELETE FROM categories WHERE id = $1 AND restaurant_id = $2 RETURNING id', [toId(req.params.id), req.restaurantId]);
  if (!row) return res.status(404).json({ error: 'Categoria não encontrada.' });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- produtos
app.get('/api/products', auth, async (req, res) => {
  res.json((await all('SELECT * FROM products WHERE restaurant_id = $1 ORDER BY position, id', [req.restaurantId])).map(mapProduct));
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
  if (b.category_id !== undefined) out.category_id = b.category_id ? toId(b.category_id) || null : null;
  if (b.featured !== undefined) out.featured = bool(b.featured);
  if (b.available !== undefined) out.available = bool(b.available);
  if (b.serves !== undefined) out.serves = Math.max(1, Math.min(20, parseInt(b.serves, 10) || 1));
  return out;
}

async function checkCategory(categoryId, restaurantId) {
  if (!categoryId) return;
  if (!(await one('SELECT id FROM categories WHERE id = $1 AND restaurant_id = $2', [categoryId, restaurantId]))) {
    throw new Error('Categoria inválida.');
  }
}

app.post('/api/products', auth, upload.single('image'), noDemoUpload, async (req, res) => {
  let data;
  try {
    data = readProductBody(req.body || {}, false);
    if (data.promo_price && data.promo_price >= data.price) throw new Error('O preço promocional deve ser menor que o preço normal.');
    await checkCategory(data.category_id, req.restaurantId);
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
  if (req.file) data.image = await saveImage(req.file);
  data.restaurant_id = req.restaurantId;
  data.position = (await one('SELECT COALESCE(MAX(position), -1)::int + 1 AS p FROM products WHERE restaurant_id = $1', [req.restaurantId])).p;
  res.json(mapProduct(await insertRow('products', data)));
});

// PUT aceita multipart (com imagem) ou JSON (edições rápidas: destaque, disponível...)
app.put('/api/products/:id', auth, upload.single('image'), noDemoUpload, async (req, res) => {
  const p = await one('SELECT * FROM products WHERE id = $1 AND restaurant_id = $2', [toId(req.params.id), req.restaurantId]);
  if (!p) return res.status(404).json({ error: 'Produto não encontrado.' });
  let data;
  try {
    data = readProductBody(req.body || {}, true);
    const price = data.price ?? p.price;
    const promo = data.promo_price !== undefined ? data.promo_price : p.promo_price;
    if (promo && promo >= price) throw new Error('O preço promocional deve ser menor que o preço normal.');
    if (data.category_id !== undefined) await checkCategory(data.category_id, req.restaurantId);
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
  let oldImage = null;
  if (req.file) {
    data.image = await saveImage(req.file);
    oldImage = p.image;
  } else if (bool(req.body?.remove_image)) {
    data.image = null;
    oldImage = p.image;
  }
  await updateRow('products', p.id, data);
  if (oldImage) await removeImage(oldImage);
  res.json(mapProduct(await one('SELECT * FROM products WHERE id = $1', [p.id])));
});

app.delete('/api/products/:id', auth, noDemo, async (req, res) => {
  const p = await one('DELETE FROM products WHERE id = $1 AND restaurant_id = $2 RETURNING *', [toId(req.params.id), req.restaurantId]);
  if (!p) return res.status(404).json({ error: 'Produto não encontrado.' });
  await removeImage(p.image);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- pizzas (tamanhos e sabores)
app.get('/api/pizza/sizes', auth, async (req, res) => {
  res.json(await all('SELECT * FROM pizza_sizes WHERE restaurant_id = $1 ORDER BY position, id', [req.restaurantId]));
});

app.post('/api/pizza/sizes', auth, async (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim().slice(0, 60);
  if (!name) return res.status(400).json({ error: 'Informe o nome do tamanho.' });
  const slices = Math.max(1, Math.min(32, parseInt(b.slices, 10) || 8));
  const maxFlavors = Math.max(1, Math.min(6, parseInt(b.max_flavors, 10) || 2));
  const { p } = await one('SELECT COALESCE(MAX(position), -1)::int + 1 AS p FROM pizza_sizes WHERE restaurant_id = $1', [req.restaurantId]);
  res.json(await insertRow('pizza_sizes', { restaurant_id: req.restaurantId, name, slices, max_flavors: maxFlavors, position: p }));
});

app.put('/api/pizza/sizes/:id', auth, async (req, res) => {
  const s = await one('SELECT * FROM pizza_sizes WHERE id = $1 AND restaurant_id = $2', [toId(req.params.id), req.restaurantId]);
  if (!s) return res.status(404).json({ error: 'Tamanho não encontrado.' });
  const b = req.body || {};
  const name = b.name !== undefined ? String(b.name).trim().slice(0, 60) : s.name;
  if (!name) return res.status(400).json({ error: 'Informe o nome do tamanho.' });
  const slices = b.slices !== undefined ? Math.max(1, Math.min(32, parseInt(b.slices, 10) || 8)) : s.slices;
  const maxFlavors = b.max_flavors !== undefined ? Math.max(1, Math.min(6, parseInt(b.max_flavors, 10) || 2)) : s.max_flavors;
  res.json(await one('UPDATE pizza_sizes SET name = $1, slices = $2, max_flavors = $3 WHERE id = $4 RETURNING *', [name, slices, maxFlavors, s.id]));
});

app.delete('/api/pizza/sizes/:id', auth, noDemo, async (req, res) => {
  const row = await one('DELETE FROM pizza_sizes WHERE id = $1 AND restaurant_id = $2 RETURNING id', [toId(req.params.id), req.restaurantId]);
  if (!row) return res.status(404).json({ error: 'Tamanho não encontrado.' });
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
    if (b.promo_prices !== undefined) {
      const promo = parseFlavorPrices(b.promo_prices);
      if (Object.keys(promo).some((k) => !prices[k] || promo[k] >= prices[k])) throw new Error('O preço promocional deve ser menor que o preço normal do tamanho.');
      out.promo_prices = JSON.stringify(promo);
    }
  }
  if (b.featured !== undefined) out.featured = bool(b.featured);
  if (b.available !== undefined) out.available = bool(b.available);
  return out;
}

app.get('/api/pizza/flavors', auth, async (req, res) => {
  res.json((await all('SELECT * FROM pizza_flavors WHERE restaurant_id = $1 ORDER BY position, id', [req.restaurantId])).map(mapFlavor));
});

app.post('/api/pizza/flavors', auth, upload.single('image'), noDemoUpload, async (req, res) => {
  let data;
  try { data = readFlavorBody(req.body || {}, false); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (req.file) data.image = await saveImage(req.file);
  data.restaurant_id = req.restaurantId;
  data.position = (await one('SELECT COALESCE(MAX(position), -1)::int + 1 AS p FROM pizza_flavors WHERE restaurant_id = $1', [req.restaurantId])).p;
  res.json(mapFlavor(await insertRow('pizza_flavors', data)));
});

app.put('/api/pizza/flavors/:id', auth, upload.single('image'), noDemoUpload, async (req, res) => {
  const f = await one('SELECT * FROM pizza_flavors WHERE id = $1 AND restaurant_id = $2', [toId(req.params.id), req.restaurantId]);
  if (!f) return res.status(404).json({ error: 'Sabor não encontrado.' });
  let data;
  try { data = readFlavorBody(req.body || {}, true); } catch (e) { return res.status(400).json({ error: e.message }); }
  let oldImage = null;
  if (req.file) {
    data.image = await saveImage(req.file);
    oldImage = f.image;
  } else if (bool(req.body?.remove_image)) {
    data.image = null;
    oldImage = f.image;
  }
  await updateRow('pizza_flavors', f.id, data);
  if (oldImage) await removeImage(oldImage);
  res.json(mapFlavor(await one('SELECT * FROM pizza_flavors WHERE id = $1', [f.id])));
});

app.delete('/api/pizza/flavors/:id', auth, noDemo, async (req, res) => {
  const f = await one('DELETE FROM pizza_flavors WHERE id = $1 AND restaurant_id = $2 RETURNING *', [toId(req.params.id), req.restaurantId]);
  if (!f) return res.status(404).json({ error: 'Sabor não encontrado.' });
  await removeImage(f.image);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- pedidos
// O painel consulta /api/orders a cada poucos segundos (a Vercel não mantém conexões abertas).
const mapOrder = (o) => ({ ...o, items: safeJSON(o.items, []) });
const ORDER_STATUSES = new Set(['new', 'preparing', 'dispatched', 'done', 'canceled']);

app.get('/api/orders', auth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  // todos os que estão em andamento + os 200 últimos finalizados
  const rows = await all(`SELECT * FROM orders WHERE restaurant_id = $1 AND (status IN ('new', 'preparing', 'dispatched')
    OR id IN (SELECT id FROM orders WHERE restaurant_id = $1 AND status IN ('done', 'canceled') ORDER BY id DESC LIMIT 200))
    ORDER BY id DESC`, [req.restaurantId]);
  // na demo qualquer pessoa vê os pedidos: esconde o telefone de quem testou
  const hide = (o) => (req.isDemo ? { ...o, customer_phone: `(••) •••••-${o.customer_phone.replace(/\D/g, '').slice(-4)}` } : o);
  res.json(rows.map(mapOrder).map(hide));
});

app.put('/api/orders/:id/status', auth, async (req, res) => {
  const status = String(req.body?.status || '');
  if (!ORDER_STATUSES.has(status)) return res.status(400).json({ error: 'Status inválido.' });
  const o = await one('UPDATE orders SET status = $1, updated_at = now() WHERE id = $2 AND restaurant_id = $3 RETURNING *', [status, toId(req.params.id), req.restaurantId]);
  if (!o) return res.status(404).json({ error: 'Pedido não encontrado.' });
  if (req.isDemo) o.customer_phone = `(••) •••••-${o.customer_phone.replace(/\D/g, '').slice(-4)}`;
  res.json(mapOrder(o));
});

// Recalcula um item da sacola a partir do cardápio salvo (o navegador só diz o que foi escolhido).
// Produto: key "prod-<id>". Pizza: key "pizza-<sizeId>-<flavorId>-<flavorId>..."
const FRACTIONS = { 2: '½', 3: '⅓', 4: '¼', 5: '⅕', 6: '⅙' };
async function priceOrderItem(r, it) {
  const qty = Math.max(1, Math.min(50, parseInt(it?.qty, 10) || 1));
  const note = String(it?.note || '').slice(0, 200);
  const key = String(it?.key || '');

  const prodMatch = key.match(/^prod-(\d+)$/);
  if (prodMatch) {
    const p = await one('SELECT * FROM products WHERE id = $1 AND restaurant_id = $2 AND available = 1', [toId(prodMatch[1]), r.id]);
    if (!p) throw new Error('Um item da sacola não está mais disponível. Remova-o e tente de novo.');
    return { key: `prod-${p.id}`, name: p.name, details: '', note, qty, unitPrice: p.promo_price || p.price };
  }

  const pizzaMatch = key.match(/^pizza-(\d+)-(\d+(?:-\d+){0,5})$/);
  if (pizzaMatch) {
    if (!r.pizza_enabled) throw new Error('Esta loja não está vendendo pizzas montadas no momento.');
    const size = await one('SELECT * FROM pizza_sizes WHERE id = $1 AND restaurant_id = $2', [toId(pizzaMatch[1]), r.id]);
    if (!size) throw new Error('Tamanho de pizza inválido. Monte a pizza de novo.');
    const ids = [...new Set(pizzaMatch[2].split('-').map(toId))];
    if (ids.length > size.max_flavors) throw new Error(`O tamanho ${size.name} aceita até ${size.max_flavors} sabores.`);
    const rows = await all('SELECT * FROM pizza_flavors WHERE id = ANY($1::int[]) AND restaurant_id = $2 AND available = 1', [ids, r.id]);
    if (rows.length !== ids.length) throw new Error('Um sabor da sua pizza não está mais disponível. Monte a pizza de novo.');
    const flavors = ids.map((id) => rows.find((f) => f.id === id));
    const prices = flavors.map((f) => flavorPrice(f, size.id)).filter((v) => v > 0);
    if (!prices.length) throw new Error('Sabor sem preço para esse tamanho. Monte a pizza de novo.');
    // vale o preço do sabor mais caro
    let unitPrice = Math.max(...prices);
    // bordas/adicionais escolhidos (pelo nome, conferidos com a lista da loja)
    const extrasList = pizzaExtras(r);
    const chosen = [...new Set((Array.isArray(it.extras) ? it.extras : []).map(String))].slice(0, 12).map((n) => {
      const x = extrasList.find((e) => e.name === n);
      if (!x) throw new Error('Um adicional da sua pizza não existe mais. Monte a pizza de novo.');
      return x;
    });
    if (chosen.filter((x) => x.type === 'borda').length > 1) throw new Error('Escolha só uma borda por pizza.');
    unitPrice += chosen.reduce((s, x) => s + x.price, 0);
    const frac = FRACTIONS[flavors.length] || '';
    return {
      key: `pizza-${size.id}-${ids.join('-')}`,
      extras: chosen.map((x) => x.name),
      name: `Pizza ${size.name} (${size.slices} fatias)`,
      details: flavors.map((f) => `${frac ? frac + ' ' : ''}${f.name}`).join(' + ') + chosen.map((x) => ` • ${x.name}`).join(''),
      note,
      qty,
      unitPrice,
    };
  }
  throw new Error('Item inválido na sacola. Limpe a sacola e adicione os itens de novo.');
}

// Cliente que já pediu antes: devolve só o primeiro nome (nunca endereço ou pedidos), com limite de consultas.
app.post('/api/public/customer', customerLimit, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const d = phoneDigits(req.body?.phone);
  if (!d) return res.json({ name: '' });
  const o = await one(`SELECT o.customer_name FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
    WHERE regexp_replace(o.customer_phone, '[^0-9]', '', 'g') IN ($1, $2, $3) AND COALESCE(r.is_demo, 0) = 0
    ORDER BY o.id DESC LIMIT 1`, [d, `55${d}`, `0${d}`]);
  res.json({ name: o ? o.customer_name.split(/\s+/)[0] : '' });
});

app.post('/api/public/restaurants/:slug/orders', orderLimit, async (req, res) => {
  const r = await one('SELECT * FROM restaurants WHERE slug = $1', [String(req.params.slug)]);
  if (!r) return res.status(404).json({ error: 'Loja não encontrada.' });
  if (!isOpenNow(safeJSON(r.hours, {}), !!r.paused)) return res.status(400).json({ error: 'A loja está fechada no momento.' });
  if (!r.is_demo && !phoneDigits(r.phone)) return res.status(400).json({ error: 'Esta loja ainda não está recebendo pedidos.' });

  const b = req.body || {};
  const customerName = String(b.customer_name || '').trim().slice(0, 100);
  const customerPhone = String(b.customer_phone || '').trim().slice(0, 30);
  const deliveryMode = b.delivery_mode === 'pickup' ? 'pickup' : 'delivery';
  const address = String(b.address || '').trim().slice(0, 300);
  const paymentMethod = ['Pix', 'Cartão', 'Dinheiro'].includes(b.payment_method) ? b.payment_method : 'Pix';
  const changeFor = paymentMethod === 'Dinheiro' ? String(b.change_for || '').trim().slice(0, 40) : '';
  const note = String(b.note || '').trim().slice(0, 300);
  const rawItems = Array.isArray(b.items) ? b.items : [];

  if (!phoneDigits(customerPhone)) return res.status(400).json({ error: 'Informe um WhatsApp válido, com DDD.' });
  if (!customerName) return res.status(400).json({ error: 'Informe seu nome.' });
  if (deliveryMode === 'delivery' && (address.length < 10 || !/\d/.test(address))) {
    return res.status(400).json({ error: 'Informe o endereço completo: rua, número e bairro.' });
  }
  if (!rawItems.length) return res.status(400).json({ error: 'A sacola está vazia.' });

  let items;
  try {
    items = [];
    for (const it of rawItems.slice(0, 50)) items.push(await priceOrderItem(r, it));
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }

  const subtotal = items.reduce((s, it) => s + it.unitPrice * it.qty, 0);
  if (deliveryMode === 'delivery' && r.min_order > 0 && subtotal < r.min_order) {
    return res.status(400).json({ error: 'O pedido não atingiu o valor mínimo para entrega.' });
  }
  const deliveryFee = deliveryMode === 'delivery' ? (r.delivery_fee || 0) : 0;
  // o cliente só envia o valor que está vendo: se a loja mudou preço ou taxa, a tela atualiza e ele confere
  if (b.expected_total !== undefined && Number(b.expected_total) !== subtotal + deliveryFee) {
    return res.status(409).json({ error: 'A loja mudou algum valor. Confira o novo total e envie de novo.' });
  }
  if (paymentMethod === 'Dinheiro' && changeFor && !/sem/i.test(changeFor)) {
    const c = toCents(changeFor);
    if (Number.isNaN(c) || c === null) return res.status(400).json({ error: 'Troco inválido. Ex.: 100,00 ou "sem troco".' });
    if (c < subtotal + deliveryFee) return res.status(400).json({ error: 'O troco precisa ser maior que o total do pedido.' });
  }

  // número do pedido sem repetir, mesmo com dois pedidos ao mesmo tempo
  const { order_seq: code } = await one('UPDATE restaurants SET order_seq = order_seq + 1 WHERE id = $1 RETURNING order_seq', [r.id]);
  const created = await insertRow('orders', {
    restaurant_id: r.id, code, customer_name: customerName, customer_phone: customerPhone, delivery_mode: deliveryMode,
    address, payment_method: paymentMethod, change_for: changeFor, note, items: JSON.stringify(items),
    subtotal, delivery_fee: deliveryFee, total: subtotal + deliveryFee, status: 'new',
  });
  res.json(mapOrder(created));
});

// ---------------------------------------------------------------- vitrine pública
app.get('/api/public/restaurants', async (req, res) => {
  // HIDE_DEMO_STORES=1 esconde as lojas de exemplo da vitrine (continuam abrindo pelo link)
  const sql = process.env.HIDE_DEMO_STORES === '1' ? 'SELECT * FROM restaurants WHERE COALESCE(is_demo, 0) = 0' : 'SELECT * FROM restaurants';
  const stores = await all(sql);
  const promoCount = await all(`SELECT restaurant_id, COUNT(*)::int AS n FROM products
    WHERE promo_price IS NOT NULL AND available = 1 GROUP BY restaurant_id
    UNION ALL SELECT f.restaurant_id, COUNT(*)::int FROM pizza_flavors f JOIN restaurants r ON r.id = f.restaurant_id
    WHERE f.available = 1 AND r.pizza_enabled = 1 AND COALESCE(f.promo_prices, '{}') <> '{}' GROUP BY f.restaurant_id`);
  const promos = {};
  for (const x of promoCount) promos[x.restaurant_id] = (promos[x.restaurant_id] || 0) + x.n;
  // nomes dos pratos, para a busca "quem tem coxinha aberto agora?"
  const dishRows = await all(`SELECT restaurant_id, name FROM products WHERE available = 1
    UNION ALL SELECT f.restaurant_id, 'Pizza ' || f.name FROM pizza_flavors f JOIN restaurants r ON r.id = f.restaurant_id
    WHERE f.available = 1 AND r.pizza_enabled = 1`);
  const dishes = {};
  for (const d of dishRows) (dishes[d.restaurant_id] ||= []).push(d.name);
  // só aparece na vitrine quem já pode vender: tem WhatsApp e algum item no cardápio
  const rows = stores.map(publicRestaurant).filter((r) => r.is_demo || (phoneDigits(r.phone) && dishes[r.id]));
  rows.forEach((r) => { r.promo_count = promos[r.id] || 0; r.dishes = [...new Set(dishes[r.id] || [])].slice(0, 80); });
  // abertos primeiro — essa é a ideia central da plataforma
  rows.sort((a, b) => (b.is_open - a.is_open) || (b.promo_count - a.promo_count) || a.name.localeCompare(b.name));
  res.setHeader('Cache-Control', 'no-store');
  res.json(rows);
});

app.get('/api/public/restaurants/:slug', async (req, res) => {
  const r = await one('SELECT * FROM restaurants WHERE slug = $1', [String(req.params.slug)]);
  if (!r) return res.status(404).json({ error: 'Loja não encontrada.' });
  const [categories, products, sizes, flavors] = await Promise.all([
    all('SELECT id, name FROM categories WHERE restaurant_id = $1 ORDER BY position, id', [r.id]),
    all('SELECT * FROM products WHERE restaurant_id = $1 AND available = 1 ORDER BY position, id', [r.id]),
    r.pizza_enabled ? all('SELECT * FROM pizza_sizes WHERE restaurant_id = $1 ORDER BY position, id', [r.id]) : [],
    r.pizza_enabled ? all('SELECT * FROM pizza_flavors WHERE restaurant_id = $1 AND available = 1 ORDER BY position, id', [r.id]) : [],
  ]);
  res.setHeader('Cache-Control', 'no-store');
  const restaurant = publicRestaurant(r);
  if (!r.is_demo && !phoneDigits(r.phone)) Object.assign(restaurant, { is_open: false, closes_in: null, status_text: 'Ainda não está recebendo pedidos' });
  res.json({
    restaurant,
    categories,
    products: products.map(mapProduct),
    pizza: { enabled: !!r.pizza_enabled, pricing: 'max', sizes, flavors: flavors.map(mapFlavor) },
  });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

// erros (multer, banco etc.)
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'Imagem muito grande (máx. 4 MB).' });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Dados inválidos.' });
  if (err instanceof multer.MulterError || err.expose) return res.status(400).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Erro inesperado. Tente de novo.' });
});

module.exports = app;
