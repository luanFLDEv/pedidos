// Popula o banco com 6 lojas completas (logo, banner e fotos nos produtos).
// Uso: npm run seed
require('./db');
const { db } = require('./db');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}

const makeHours = (from, to, closedDays = []) =>
  JSON.stringify(
    Object.fromEntries(
      [0, 1, 2, 3, 4, 5, 6].map((d) => [d, { open: !closedDays.includes(d), from, to }])
    )
  );

// Baixa a imagem do Unsplash para /uploads (reaproveita se já existir)
async function downloadImage(filename, url) {
  const dest = path.join(UPLOAD_DIR, filename);
  if (!fs.existsSync(dest)) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Falha ao baixar ${filename}: ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(dest, buf);
  }
  return `/uploads/${filename}`;
}

const U = (id, w = 800) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=80`;

const IMAGES = {
  // Burger da Esquina
  burger_logo: U('1568901346375-23c9450c58cd', 500),
  burger_banner: U('1555396273-367ea4eb4db5', 1400),
  burger_xbacon: U('1568901346375-23c9450c58cd', 800),
  burger_classic: U('1586190848861-99aa4a171e90', 800),
  burger_smash: U('1757834787931-ddd70f3379a5', 800),
  burger_combo_fam: U('1630384060421-cb20d0e0649d', 800),
  burger_combo_ind: U('1518013431117-eb1465fa5752', 800),
  drink_cola: U('1624552184280-9e9631bbeee9', 800),
  drink_juice: U('1600271886742-f049cd451bba', 800),

  // Pastelaria
  pastel_logo: U('1601050690597-df0568f70950', 500),
  pastel_banner: U('1761853321068-1477c9dfbbdb', 1400),
  pastel_carne: U('1769254870299-338bfd99aabd', 800),
  pastel_queijo: U('1601050690597-df0568f70950', 800),
  pastel_frango: U('1772729996007-40bad08b3c40', 800),
  pastel_doce: U('1682263167429-0dbcf2c1e127', 800),
  drink_cola_ice: U('1629654613528-5d0a2e4166de', 800),

  // Restaurante Brasileiro
  rest_logo: U('1600891964092-4316c288032e', 500),
  rest_banner: U('1622021142947-da7dedc7c39a', 1400),
  rest_bife: U('1600891964092-4316c288032e', 800),
  rest_picanha: U('1546964124-0cce460f38ef', 800),
  rest_frango: U('1606728035253-49e8a23146de', 800),
  rest_lasanha: U('1759409117421-1a64af35f118', 800),
  rest_executivo: U('1516714435131-44d6b64dc6a2', 800),

  // Churros
  churros_logo: U('1624371414361-e670edf4898d', 500),
  churros_banner: U('1551578657-a7e74acb0135', 1400),
  churros_trad: U('1624371414361-e670edf4898d', 800),
  churros_choc: U('1767489386700-cb3dbcbab13d', 800),
  churros_calda: U('1760445528687-3528e6e5ea73', 800),
  churros_bolo: U('1541783245831-57d6fb0926d3', 800),
  churros_shake: U('1572490122747-3968b75cc699', 800),

  // Salgados
  salg_logo: U('1683694062041-cc62c5390b13', 500),
  salg_banner: U('1649985396968-094ecbf96076', 1400),
  salg_coxinha: U('1683694062041-cc62c5390b13', 800),
  salg_croquete: U('1674480367370-4e4bd64eb3c5', 800),
  salg_porcao: U('1713517915303-ae3b3429f939', 800),
  salg_batata: U('1585109649139-366815a0d713', 800),
  salg_shake: U('1553787499-6f9133860278', 800),

  // Pizzaria
  pizza_logo: U('1513104890138-7c749659a591', 500),
  pizza_banner: U('1579751626657-72bc17010498', 1400),
  pizza_marg: U('1574071318508-1cdbab80d002', 800),
  pizza_pep: U('1534308983496-4fabb1a015ee', 800),
  pizza_calabresa: U('1628840042765-356cda07504e', 800),
  pizza_quatro: U('1593504049359-74330189a345', 800),
  pizza_suprema: U('1604382354936-07c5d9983bd3', 800),
  pizza_rucula: U('1593560708920-61dd98c46a4e', 800),
};

const STORES = [
  {
    email: 'demo@demo.com',
    name: 'Burger da Esquina',
    slug: 'burger-da-esquina',
    description: 'Hambúrguer artesanal na brasa, pão brioche e muito queijo. Desde 2015.',
    category: 'Lanches',
    phone: '(11) 99999-0001',
    address: 'Rua das Flores, 123 - Centro',
    delivery_fee: 599,
    min_order: 2000,
    delivery_time: '30-45',
    hours: makeHours('10:00', '02:00'),
    logoKey: 'burger_logo',
    bannerKey: 'burger_banner',
    categories: [
      {
        name: 'Hambúrgueres',
        items: [
          { name: 'X-Bacon Duplo', desc: 'Dois blends de 150g, muito bacon crocante, cheddar e maionese da casa no pão brioche.', price: 3890, promo: 3290, featured: 1, serves: 1, img: 'burger_xbacon' },
          { name: 'Clássico da Casa', desc: 'Blend 180g, queijo prato, alface, tomate, cebola roxa e molho especial.', price: 2990, promo: null, featured: 1, serves: 1, img: 'burger_classic' },
          { name: 'Smash Cheddar', desc: 'Dois smash de 90g com cheddar derretido e cebola caramelizada.', price: 2790, promo: 2290, featured: 0, serves: 1, img: 'burger_smash' },
        ],
      },
      {
        name: 'Combos',
        items: [
          { name: 'Combo Família', desc: '4 Clássicos + 2 batatas grandes + refri 2L.', price: 13990, promo: 11990, featured: 1, serves: 4, img: 'burger_combo_fam' },
          { name: 'Combo Individual', desc: 'Clássico + batata média + refri lata.', price: 3990, promo: null, featured: 0, serves: 1, img: 'burger_combo_ind' },
        ],
      },
      {
        name: 'Bebidas',
        items: [
          { name: 'Coca-Cola Lata 350ml', desc: 'Bem gelada para acompanhar seu lanche.', price: 690, promo: null, featured: 0, serves: 1, img: 'drink_cola' },
          { name: 'Suco Natural 500ml', desc: 'Laranja, limão ou maracujá feito na hora.', price: 990, promo: 790, featured: 0, serves: 1, img: 'drink_juice' },
        ],
      },
    ],
  },
  {
    email: 'pastel@demo.com',
    name: 'Pastel do Zé',
    slug: 'pastel-do-ze',
    description: 'Massa sequinha e crocante frita na hora, com recheio generoso de ponta a ponta.',
    category: 'Pastel',
    phone: '(11) 99999-0002',
    address: 'Av. Brasil, 450 - Vila Nova',
    delivery_fee: 0,
    min_order: 1500,
    delivery_time: '20-35',
    hours: makeHours('11:00', '01:00'),
    logoKey: 'pastel_logo',
    bannerKey: 'pastel_banner',
    categories: [
      {
        name: 'Pastéis Salgados',
        items: [
          { name: 'Pastel de Carne com Ovo', desc: 'Carne moída bem temperada, ovo cozido e azeitona verde.', price: 1490, promo: 1190, featured: 1, serves: 1, img: 'pastel_carne' },
          { name: 'Pastel de Queijo Coalho', desc: 'Muito queijo derretido com orégano fresco.', price: 1390, promo: null, featured: 1, serves: 1, img: 'pastel_queijo' },
          { name: 'Pastel de Frango com Catupiry', desc: 'Frango desfiado suculento com catupiry original.', price: 1590, promo: 1350, featured: 0, serves: 1, img: 'pastel_frango' },
        ],
      },
      {
        name: 'Pastéis Doces',
        items: [
          { name: 'Pastel de Chocolate com Morango', desc: 'Recheio cremoso de chocolate ao leite com morangos frescos.', price: 1690, promo: null, featured: 1, serves: 1, img: 'pastel_doce' },
        ],
      },
      {
        name: 'Bebidas',
        items: [
          { name: 'Caldo de Cana 500ml', desc: 'Moído na hora com limão.', price: 890, promo: null, featured: 0, serves: 1, img: 'drink_juice' },
          { name: 'Refrigerante Gelado', desc: 'Lata 350ml com gelo e limão.', price: 650, promo: null, featured: 0, serves: 1, img: 'drink_cola_ice' },
        ],
      },
    ],
  },
  {
    email: 'restaurante@demo.com',
    name: 'Sabor da Casa Restaurante',
    slug: 'sabor-da-casa',
    description: 'Comida caseira feita no fogão a lenha, porções fartas e tempero de verdade.',
    category: 'Brasileira',
    phone: '(11) 99999-0003',
    address: 'Rua Sete de Setembro, 88 - Centro',
    delivery_fee: 499,
    min_order: 2500,
    delivery_time: '35-50',
    // Horário de almoço: útil para demonstrar loja fechada fora do expediente na vitrine
    hours: makeHours('10:30', '15:30'),
    logoKey: 'rest_logo',
    bannerKey: 'rest_banner',
    categories: [
      {
        name: 'Pratos Executivos',
        items: [
          { name: 'Bife Acebolado Completo', desc: 'Contra-filé grelhado, arroz soltinho, feijão carioca, batata frita e salada.', price: 3290, promo: 2790, featured: 1, serves: 1, img: 'rest_bife' },
          { name: 'Picanha na Chapa (2 pessoas)', desc: 'Acompanha arroz, feijão tropeiro, vinagrete e mandioca.', price: 7990, promo: 6890, featured: 1, serves: 2, img: 'rest_picanha' },
          { name: 'Frango Assado com Legumes', desc: 'Sobrecoxa dourada ao forno com purê e legumes salteados.', price: 2890, promo: null, featured: 0, serves: 1, img: 'rest_frango' },
        ],
      },
      {
        name: 'Massas & Especiais',
        items: [
          { name: 'Lasanha à Bolonhesa', desc: 'Camadas de massa artesanal, molho bolonhesa e queijo gratinado.', price: 3490, promo: null, featured: 1, serves: 1, img: 'rest_lasanha' },
          { name: 'Marmita Executiva Tradicional', desc: 'Arroz, feijão, carne de panela, farofa e salada.', price: 2490, promo: 1990, featured: 0, serves: 1, img: 'rest_executivo' },
        ],
      },
      {
        name: 'Bebidas',
        items: [
          { name: 'Suco de Laranja Natural', desc: 'Garrafa 500ml 100% fruta.', price: 990, promo: null, featured: 0, serves: 1, img: 'drink_juice' },
        ],
      },
    ],
  },
  {
    email: 'churros@demo.com',
    name: 'Churros da Praça',
    slug: 'churros-da-praca',
    description: 'Churros crocantes por fora, macios por dentro e muito recheio artesanal.',
    category: 'Doces & Bolos',
    phone: '(11) 99999-0004',
    address: 'Praça da Matriz, 15 - Centro',
    delivery_fee: 399,
    min_order: 1500,
    delivery_time: '20-35',
    hours: makeHours('13:00', '23:59'),
    logoKey: 'churros_logo',
    bannerKey: 'churros_banner',
    categories: [
      {
        name: 'Churros Tradicionais',
        items: [
          { name: 'Churros de Doce de Leite', desc: 'Passado no açúcar e canela com recheio farto de doce de leite mineiro.', price: 1290, promo: 990, featured: 1, serves: 1, img: 'churros_trad' },
          { name: 'Porção Mini Churros (10 un)', desc: '10 mini churros crocantes com pote de açúcar e canela.', price: 2290, promo: null, featured: 1, serves: 2, img: 'churros_choc' },
        ],
      },
      {
        name: 'Churros Gourmet',
        items: [
          { name: 'Churros Espanhol com Calda', desc: 'Bastões crocantes acompanhados de calda quente de chocolate belga.', price: 2490, promo: 1990, featured: 1, serves: 2, img: 'churros_calda' },
          { name: 'Bolo Vulcão de Chocolate', desc: 'Fatia generosa com cobertura cremosa de brigadeiro.', price: 1890, promo: null, featured: 0, serves: 1, img: 'churros_bolo' },
        ],
      },
      {
        name: 'Combos & Shakes',
        items: [
          { name: 'Milkshake Oreo 400ml', desc: 'Sorvete de creme batido com biscoito Oreo e chantilly.', price: 1990, promo: 1690, featured: 0, serves: 1, img: 'churros_shake' },
        ],
      },
    ],
  },
  {
    email: 'salgados@demo.com',
    name: 'Rei dos Salgados',
    slug: 'rei-dos-salgados',
    description: 'Coxinhas, risoles, bolinhos e combos quentinhos para o seu lanche ou festa.',
    category: 'Lanches',
    phone: '(11) 99999-0005',
    address: 'Rua XV de Novembro, 310 - Jardim América',
    delivery_fee: 0,
    min_order: 1800,
    delivery_time: '25-40',
    hours: makeHours('08:00', '23:59'),
    logoKey: 'salg_logo',
    bannerKey: 'salg_banner',
    categories: [
      {
        name: 'Salgados Fritos',
        items: [
          { name: 'Coxinha de Frango com Catupiry', desc: 'Massa de batata douradinha, muito frango desfiado e catupiry.', price: 890, promo: 690, featured: 1, serves: 1, img: 'salg_coxinha' },
          { name: 'Croquete de Carne', desc: 'Croquete temperado crocante por fora e macio por dentro (4 unidades).', price: 1490, promo: null, featured: 0, serves: 1, img: 'salg_croquete' },
        ],
      },
      {
        name: 'Combos para Festa',
        items: [
          { name: 'Caixa Mix 25 Salgados', desc: 'Coxinha, bolinha de queijo, kibe e risole de presunto e queijo.', price: 3490, promo: 2890, featured: 1, serves: 3, img: 'salg_porcao' },
          { name: 'Porção Batata Frita Grande', desc: 'Batata palito sequinha com cheddar e bacon opcional.', price: 2190, promo: null, featured: 1, serves: 2, img: 'salg_batata' },
        ],
      },
      {
        name: 'Bebidas',
        items: [
          { name: 'Vitamina Cremosa 400ml', desc: 'Batida na hora bem gelada.', price: 1290, promo: null, featured: 0, serves: 1, img: 'salg_shake' },
          { name: 'Coca-Cola Lata 350ml', desc: 'Gelada.', price: 650, promo: null, featured: 0, serves: 1, img: 'drink_cola' },
        ],
      },
    ],
  },
  {
    email: 'pizza@demo.com',
    name: 'Pizzaria Bella Napoli',
    slug: 'bella-napoli',
    description: 'Massa de fermentação natural 48h, assada em forno a lenha a 450°C.',
    category: 'Pizza',
    phone: '(11) 99999-0006',
    address: 'Av. Itália, 780 - Bela Vista',
    delivery_fee: 700,
    min_order: 3500,
    delivery_time: '35-55',
    hours: makeHours('17:30', '02:00'),
    logoKey: 'pizza_logo',
    bannerKey: 'pizza_banner',
    pizza: {
      pricing: 'max',
      sizes: [
        { key: 'broto', name: 'Broto', slices: 4, max_flavors: 1 },
        { key: 'media', name: 'Média', slices: 6, max_flavors: 2 },
        { key: 'grande', name: 'Grande', slices: 8, max_flavors: 2 },
        { key: 'familia', name: 'Família', slices: 12, max_flavors: 4 },
      ],
      flavors: [
        { name: 'Margherita', category: 'Tradicionais', desc: 'Molho de tomate italiano, mussarela fresca, manjericão e azeite.', img: 'pizza_marg', prices: { broto: 3290, media: 4490, grande: 5490, familia: 6890 } },
        { name: 'Calabresa', category: 'Tradicionais', desc: 'Calabresa fatiada, cebola roxa, azeitonas pretas e orégano.', img: 'pizza_calabresa', prices: { broto: 3190, media: 4290, grande: 5290, familia: 6690 } },
        { name: 'Quatro Queijos', category: 'Tradicionais', desc: 'Mussarela, provolone, parmesão e gorgonzola.', img: 'pizza_quatro', prices: { broto: 3590, media: 4890, grande: 5990, familia: 7490 } },
        { name: 'Pepperoni Especial', category: 'Especiais', desc: 'Pepperoni artesanal crocante com borda recheada de catupiry.', img: 'pizza_pep', prices: { broto: 3890, media: 5290, grande: 6490, familia: 7990 } },
        { name: 'Suprema da Casa', category: 'Especiais', desc: 'Linguiça italiana, cogumelos frescos, azeitonas e mussarela.', img: 'pizza_suprema', prices: { broto: 3990, media: 5490, grande: 6690, familia: 8290 } },
        { name: 'Rúcula com Tomate Seco', category: 'Especiais', desc: 'Mussarela de búfala, tomate seco e rúcula fresca.', img: 'pizza_rucula', prices: { broto: 3790, media: 5090, grande: 6190, familia: 7690 } },
      ],
    },
    categories: [
      {
        name: 'Pizzas Tradicionais',
        items: [
          { name: 'Pizza Margherita', desc: 'Molho de tomate italiano, mussarela fresca, manjericão e azeite.', price: 5490, promo: 4690, featured: 1, serves: 3, img: 'pizza_marg' },
          { name: 'Pizza Calabresa', desc: 'Calabresa fatiada, cebola roxa, azeitonas pretas e orégano.', price: 5290, promo: null, featured: 1, serves: 3, img: 'pizza_calabresa' },
          { name: 'Pizza Quatro Queijos', desc: 'Mussarela, provolone, parmesão e gorgonzola.', price: 5990, promo: 5190, featured: 0, serves: 3, img: 'pizza_quatro' },
        ],
      },
      {
        name: 'Pizzas Especiais',
        items: [
          { name: 'Pizza Pepperoni Especial', desc: 'Pepperoni artesanal crocante com borda recheada de catupiry.', price: 6490, promo: null, featured: 1, serves: 3, img: 'pizza_pep' },
          { name: 'Pizza Suprema da Casa', desc: 'Linguiça italiana, cogumelos frescos, azeitonas e mussarela.', price: 6690, promo: 5790, featured: 0, serves: 3, img: 'pizza_suprema' },
          { name: 'Pizza Rúcula com Tomate Seco', desc: 'Mussarela de búfala, tomate seco e rúcula fresca.', price: 6190, promo: null, featured: 0, serves: 3, img: 'pizza_rucula' },
        ],
      },
      {
        name: 'Bebidas',
        items: [
          { name: 'Coca-Cola 2L', desc: 'Garrafa 2 litros gelada.', price: 1490, promo: 1190, featured: 0, serves: 4, img: 'drink_cola' },
        ],
      },
    ],
  },
];

async function run() {
  console.log('Baixando fotos reais para uploads/...');
  const localImages = {};
  await Promise.all(
    Object.entries(IMAGES).map(async ([key, url]) => {
      try {
        localImages[key] = await downloadImage(`seed-${key}.jpg`, url);
      } catch (e) {
        console.warn(`⚠ Sem foto para ${key} (${e.cause?.code || e.message}); seguindo sem imagem.`);
        localImages[key] = null;
      }
    })
  );
  console.log(`✔ ${Object.keys(localImages).length} imagens prontas em uploads/`);

  const findStore = db.prepare('SELECT id FROM restaurants WHERE email = ?');
  const insertStore = db.prepare(`
    INSERT INTO restaurants (email, password_hash, name, slug, description, category, phone, address, logo, banner, delivery_fee, min_order, delivery_time, hours)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertCat = db.prepare('INSERT INTO categories (restaurant_id, name, position) VALUES (?, ?, ?)');
  const insertProd = db.prepare(`
    INSERT INTO products (restaurant_id, category_id, name, description, price, promo_price, image, featured, serves, position)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const s of STORES) {
    const existing = findStore.get(s.email);
    const logo = localImages[s.logoKey];
    const banner = localImages[s.bannerKey];

    if (existing) {
      // Atualiza logo, banner e fotos dos produtos existentes (ex.: demo@demo.com criado antes)
      db.prepare('UPDATE restaurants SET logo = ?, banner = ?, hours = ? WHERE id = ?').run(logo, banner, s.hours, existing.id);
      const updProd = db.prepare('UPDATE products SET image = ? WHERE restaurant_id = ? AND name = ?');
      for (const c of s.categories) {
        for (const p of c.items) updProd.run(localImages[p.img], existing.id, p.name);
      }
      if (s.pizza) seedPizza(existing.id, s.pizza, localImages);
      console.log(`↻ Atualizada: ${s.name} (${s.email})`);
      continue;
    }

    const r = insertStore.run(
      s.email,
      hashPassword('123456'),
      s.name,
      s.slug,
      s.description,
      s.category,
      s.phone,
      s.address,
      logo,
      banner,
      s.delivery_fee,
      s.min_order,
      s.delivery_time,
      s.hours
    );
    const rid = Number(r.lastInsertRowid);

    s.categories.forEach((cat, ci) => {
      const catId = Number(insertCat.run(rid, cat.name, ci).lastInsertRowid);
      cat.items.forEach((p, pi) => {
        insertProd.run(rid, catId, p.name, p.desc, p.price, p.promo, localImages[p.img], p.featured, p.serves, pi);
      });
    });
    if (s.pizza) seedPizza(rid, s.pizza, localImages);

    console.log(`✔ Criada: ${s.name} (${s.email} / 123456) → /loja/${s.slug}`);
  }
}

function seedPizza(rid, pizza, localImages) {
  db.prepare('UPDATE restaurants SET pizza_enabled = 1, pizza_pricing = ? WHERE id = ?').run(pizza.pricing || 'max', rid);
  const hasSizes = db.prepare('SELECT COUNT(*) AS n FROM pizza_sizes WHERE restaurant_id = ?').get(rid).n;
  if (hasSizes > 0) return;

  const insSize = db.prepare('INSERT INTO pizza_sizes (restaurant_id, name, slices, max_flavors, position) VALUES (?, ?, ?, ?, ?)');
  const sizeIds = {};
  pizza.sizes.forEach((sz, idx) => {
    sizeIds[sz.key] = Number(insSize.run(rid, sz.name, sz.slices, sz.max_flavors, idx).lastInsertRowid);
  });

  const insFlavor = db.prepare('INSERT INTO pizza_flavors (restaurant_id, name, description, category, image, prices, position) VALUES (?, ?, ?, ?, ?, ?, ?)');
  pizza.flavors.forEach((fl, idx) => {
    const pricesById = {};
    for (const [k, v] of Object.entries(fl.prices)) {
      if (sizeIds[k]) pricesById[sizeIds[k]] = v;
    }
    insFlavor.run(rid, fl.name, fl.desc, fl.category, localImages[fl.img], JSON.stringify(pricesById), idx);
  });
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
