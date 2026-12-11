// Cria um restaurante de demonstração: demo@demo.com / 123456
require('./db');
const { db } = require('./db');
const crypto = require('crypto');

const email = 'demo@demo.com';
if (db.prepare('SELECT id FROM restaurants WHERE email = ?').get(email)) {
  console.log('Restaurante demo já existe (demo@demo.com / 123456).');
  process.exit(0);
}
const salt = crypto.randomBytes(16).toString('hex');
const hash = `${salt}:${crypto.scryptSync('123456', salt, 64).toString('hex')}`;
const allDay = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, { open: true, from: '10:00', to: '02:00' }])));

const r = db.prepare(`INSERT INTO restaurants (email, password_hash, name, slug, description, category, phone, address, delivery_fee, min_order, delivery_time, hours)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
  email, hash, 'Burger da Esquina', 'burger-da-esquina',
  'Hambúrguer artesanal na brasa, pão brioche e muito queijo. Desde 2015.',
  'Lanches', '(11) 99999-0000', 'Rua das Flores, 123 - Centro', 599, 2000, '30-45', allDay,
);
const rid = Number(r.lastInsertRowid);
const cat = (name, pos) => Number(db.prepare('INSERT INTO categories (restaurant_id, name, position) VALUES (?, ?, ?)').run(rid, name, pos).lastInsertRowid);
const burgers = cat('Hambúrgueres', 0), combos = cat('Combos', 1), drinks = cat('Bebidas', 2);
const ins = db.prepare(`INSERT INTO products (restaurant_id, category_id, name, description, price, promo_price, featured, serves, position)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
[
  [burgers, 'X-Bacon Duplo', 'Dois blends de 150g, muito bacon crocante, cheddar e maionese da casa no pão brioche.', 3890, 3290, 1, 1],
  [burgers, 'Clássico da Casa', 'Blend 180g, queijo prato, alface, tomate, cebola roxa e molho especial.', 2990, null, 1, 1],
  [burgers, 'Smash Cheddar', 'Dois smash de 90g com cheddar derretido e cebola caramelizada.', 2790, null, 0, 1],
  [combos, 'Combo Família', '4 Clássicos + 2 batatas grandes + refri 2L.', 13990, 11990, 1, 4],
  [combos, 'Combo Individual', 'Clássico + batata média + refri lata.', 3990, null, 0, 1],
  [drinks, 'Coca-Cola Lata 350ml', '', 690, null, 0, 1],
  [drinks, 'Suco Natural 500ml', 'Laranja, limão ou maracujá.', 990, 790, 0, 1],
].forEach((p, i) => ins.run(rid, ...p, i));

console.log('✔ Restaurante demo criado: demo@demo.com / 123456  →  /loja/burger-da-esquina');
