// Popula o banco com 6 lojas de exemplo (logo, banner e fotos nos produtos).
// Uso local: npm run seed   •   Na Vercel: variável SEED_DEMO=1 (roda sozinho se o banco estiver vazio)
// As fotos de exemplo usam o link direto do Unsplash (não ocupam espaço no Blob).
const crypto = require('crypto');
const { all, one } = require('./db');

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
    phone: '',
    address: 'Endereço de exemplo',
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
    phone: '',
    address: 'Endereço de exemplo',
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
    phone: '',
    address: 'Endereço de exemplo',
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
    phone: '',
    address: 'Endereço de exemplo',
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
    phone: '',
    address: 'Endereço de exemplo',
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
    phone: '',
    address: 'Endereço de exemplo',
    delivery_fee: 700,
    min_order: 3500,
    delivery_time: '35-55',
    hours: makeHours('00:00', '00:00'), // demo: aberta 24 horas para dar para testar
    logoKey: 'pizza_logo',
    bannerKey: 'pizza_banner',
    pizza: {
      pricing: 'max',
      extras: [
        { name: 'Borda de catupiry', price: 900 },
        { name: 'Borda de cheddar', price: 900 },
        { name: 'Borda de chocolate', price: 1100 },
        { name: 'Bacon extra', price: 600 },
      ],
      sizes: [
        { key: 'broto', name: 'Broto', slices: 4, max_flavors: 1 },
        { key: 'media', name: 'Média', slices: 6, max_flavors: 2 },
        { key: 'grande', name: 'Grande', slices: 8, max_flavors: 2 },
        { key: 'familia', name: 'Família', slices: 12, max_flavors: 4 },
      ],
      flavors: [
        { name: 'Margherita', promo_pct: 15, category: 'Tradicionais', desc: 'Molho de tomate italiano, mussarela fresca, manjericão e azeite.', img: 'pizza_marg', prices: { broto: 3290, media: 4490, grande: 5490, familia: 6890 } },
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

async function seedDemo({ log = console.log } = {}) {
  const img = (key) => IMAGES[key] || null;
  const ins = (table, data) => {
    const keys = Object.keys(data);
    return one(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`, keys.map((k) => data[k]));
  };

  for (const s of STORES) {
    const existing = await one('SELECT id FROM restaurants WHERE email = $1', [s.email]);
    if (existing) {
      await all('UPDATE restaurants SET logo = $1, banner = $2, hours = $3, phone = $4, address = $5, is_demo = 1 WHERE id = $6',
        [img(s.logoKey), img(s.bannerKey), s.hours, s.phone, s.address, existing.id]);
      for (const c of s.categories) {
        for (const p of c.items) await all('UPDATE products SET image = $1 WHERE restaurant_id = $2 AND name = $3', [img(p.img), existing.id, p.name]);
      }
      if (s.pizza) await seedPizza(existing.id, s.pizza, img, ins);
      log(`↻ Atualizada: ${s.name} (${s.email})`);
      continue;
    }

    const { id: rid } = await ins('restaurants', {
      email: s.email, password_hash: hashPassword('123456'), name: s.name, slug: s.slug, description: s.description,
      category: s.category, phone: s.phone, address: s.address, logo: img(s.logoKey), banner: img(s.bannerKey),
      delivery_fee: s.delivery_fee, min_order: s.min_order, delivery_time: s.delivery_time, hours: s.hours, is_demo: 1,
    });
    for (const [ci, cat] of s.categories.entries()) {
      const { id: catId } = await ins('categories', { restaurant_id: rid, name: cat.name, position: ci });
      for (const [pi, p] of cat.items.entries()) {
        await ins('products', {
          restaurant_id: rid, category_id: catId, name: p.name, description: p.desc, price: p.price, promo_price: p.promo,
          image: img(p.img), featured: p.featured, serves: p.serves, position: pi,
        });
      }
    }
    if (s.pizza) await seedPizza(rid, s.pizza, img, ins);
    log(`✔ Criada: ${s.name} (${s.email} / 123456) → /loja/${s.slug}`);
  }
}

async function seedPizza(rid, pizza, img, ins) {
  await all('UPDATE restaurants SET pizza_enabled = 1, pizza_pricing = $1, pizza_extras = $2 WHERE id = $3', [pizza.pricing || 'max', JSON.stringify(pizza.extras || []), rid]);
  const { n } = await one('SELECT COUNT(*)::int AS n FROM pizza_sizes WHERE restaurant_id = $1', [rid]);
  if (n > 0) return;
  const sizeIds = {};
  for (const [idx, sz] of pizza.sizes.entries()) {
    sizeIds[sz.key] = (await ins('pizza_sizes', { restaurant_id: rid, name: sz.name, slices: sz.slices, max_flavors: sz.max_flavors, position: idx })).id;
  }
  for (const [idx, fl] of pizza.flavors.entries()) {
    const pricesById = {};
    for (const [k, v] of Object.entries(fl.prices)) if (sizeIds[k]) pricesById[sizeIds[k]] = v;
    await ins('pizza_flavors', {
      restaurant_id: rid, name: fl.name, description: fl.desc, category: fl.category, image: img(fl.img),
      prices: JSON.stringify(pricesById), position: idx, promo_pct: fl.promo_pct || 0,
    });
  }
}

// Pedidos de exemplo para o restaurante demo (preços tirados do próprio cardápio)
const DEMO_ORDERS = [
  { min: 2, status: 'new', name: 'Mariana Souza', phone: '(71) 90000-0000', mode: 'delivery', address: 'Rua das Acácias, 88, ap 302 - Pituba', pay: 'Pix',
    items: [{ pizza: ['familia', ['Calabresa', 'Quatro Queijos']], qty: 1 }, { product: 'Coca-Cola 2L', qty: 1 }] },
  { min: 6, status: 'new', name: 'Carlos Henrique', phone: '(71) 90000-0000', mode: 'pickup', pay: 'Dinheiro', change: '100,00',
    items: [{ pizza: ['grande', ['Margherita']], qty: 1, note: 'Bem assada, por favor' }] },
  { min: 14, status: 'preparing', name: 'Juliana Alves', phone: '(71) 90000-0000', mode: 'delivery', address: 'Av. Sete de Setembro, 1500 - Vitória', pay: 'Cartão',
    items: [{ pizza: ['media', ['Pepperoni Especial', 'Suprema da Casa']], qty: 2 }] },
  { min: 27, status: 'dispatched', name: 'Rafael Lima', phone: '(71) 90000-0000', mode: 'delivery', address: 'Rua Chile, 22 - Centro', pay: 'Pix',
    items: [{ product: 'Pizza Pepperoni Especial', qty: 1 }, { product: 'Coca-Cola 2L', qty: 1 }] },
  { min: 75, status: 'done', name: 'Patrícia Gomes', phone: '(71) 90000-0000', mode: 'pickup', pay: 'Pix',
    items: [{ pizza: ['broto', ['Rúcula com Tomate Seco']], qty: 2 }] },
  { min: 110, status: 'done', name: 'Bruno Carvalho', phone: '(71) 90000-0000', mode: 'delivery', address: 'Rua do Canal, 310 - Rio Vermelho', pay: 'Cartão',
    items: [{ pizza: ['familia', ['Margherita', 'Calabresa', 'Quatro Queijos', 'Suprema da Casa']], qty: 1 }] },
  { min: 140, status: 'canceled', name: 'Lucas Prado', phone: '(71) 90000-0000', mode: 'delivery', address: 'Rua A, 10 - Barra', pay: 'Dinheiro',
    items: [{ product: 'Pizza Suprema da Casa', qty: 1 }] },
];
const FRAC = { 2: '½', 3: '⅓', 4: '¼' };

async function seedDemoOrders(email) {
  const r = await one('SELECT * FROM restaurants WHERE email = $1', [email]);
  if (!r || email !== 'pizza@demo.com') return;
  const sizes = await all('SELECT * FROM pizza_sizes WHERE restaurant_id = $1', [r.id]);
  const flavors = await all('SELECT * FROM pizza_flavors WHERE restaurant_id = $1', [r.id]);
  const products = await all('SELECT * FROM products WHERE restaurant_id = $1', [r.id]);
  const sizeKey = { broto: 'Broto', media: 'Média', grande: 'Grande', familia: 'Família' };
  let code = 1000;
  for (const o of [...DEMO_ORDERS].reverse()) {
    const items = o.items.map((it) => {
      if (it.product) {
        const p = products.find((x) => x.name === it.product);
        return { key: `prod-${p.id}`, name: p.name, details: '', note: it.note || '', qty: it.qty, unitPrice: p.promo_price || p.price };
      }
      const [sk, names] = it.pizza;
      const size = sizes.find((x) => x.name === sizeKey[sk]);
      const fl = names.map((n) => flavors.find((f) => f.name === n));
      const prices = fl.map((f) => { const b = JSON.parse(f.prices)[size.id] || 0; return f.promo_pct ? Math.round(b * (100 - f.promo_pct) / 100) : b; });
      const unit = r.pizza_pricing === 'avg' ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) : Math.max(...prices);
      const frac = FRAC[fl.length] || '';
      return { key: `pizza-${size.id}-${fl.map((f) => f.id).sort((a, b) => a - b).join('-')}`, name: `Pizza ${size.name} (${size.slices} fatias)`,
        details: fl.map((f) => `${frac ? frac + ' ' : ''}${f.name}`).join(' + '), note: it.note || '', qty: it.qty, unitPrice: unit };
    });
    const subtotal = items.reduce((s, it) => s + it.unitPrice * it.qty, 0);
    const fee = o.mode === 'delivery' ? r.delivery_fee : 0;
    await all(`INSERT INTO orders (restaurant_id, code, customer_name, customer_phone, delivery_mode, address, payment_method, change_for, note, items, subtotal, delivery_fee, total, status, created_at, updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'',$9,$10,$11,$12,$13, now() - ($14 || ' minutes')::interval, now() - ($14 || ' minutes')::interval)`,
      [r.id, ++code, o.name, o.phone, o.mode, o.address || '', o.pay, o.change || '', JSON.stringify(items), subtotal, fee, subtotal + fee, o.status, String(o.min)]);
  }
  await all('UPDATE restaurants SET order_seq = $1 WHERE id = $2', [code, r.id]);
}

// Volta a demo ao original: apaga pedidos das lojas de exemplo, recria a loja demo e os pedidos dela
async function resetDemo(email = 'pizza@demo.com') {
  const emails = STORES.map((s) => s.email);
  await all('DELETE FROM orders WHERE restaurant_id IN (SELECT id FROM restaurants WHERE email = ANY($1::text[]))', [emails]);
  await all('UPDATE restaurants SET order_seq = 1000 WHERE email = ANY($1::text[])', [emails]);
  await all('DELETE FROM restaurants WHERE email = $1', [email]);
  await seedDemo({ log: () => {} });
  await seedDemoOrders(email);
}

module.exports = { seedDemo, resetDemo, seedDemoOrders };

if (require.main === module) {
  seedDemo().then(() => seedDemoOrders('pizza@demo.com')).then(() => process.exit(0)).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
