// ============================================================================
// Página pública da loja — cardápio, montador de pizza e sacola (WhatsApp)
// ============================================================================
const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const BAG_KEY = 'vitrine_bag';
const CUSTOMER_KEY = 'vitrine_customer';

const slug = decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || '');
const root = document.getElementById('store');
let data = null;

const priceHtml = (p) => p.promo_price
  ? `<span class="price-promo">${money(p.promo_price)}</span><span class="price-old">${money(p.price)}</span>`
  : `<span>${money(p.price)}</span>`;
const promoPill = (p) => (p.promo_price ? `<span class="pill pill-promo">-${discountPct(p.price, p.promo_price)}%</span>` : '');
const bg = (url) => (url ? `style="background-image:url('${esc(url)}')"` : '');

// ---------------------------------------------------------------- Sacola (localStorage)
function loadBag() {
  try {
    const b = JSON.parse(localStorage.getItem(BAG_KEY));
    if (b && Array.isArray(b.items)) return b;
  } catch {}
  return { restaurantId: null, restaurantSlug: '', restaurantName: '', phone: '', deliveryFee: 0, minOrder: 0, items: [] };
}
function saveBag(b) {
  localStorage.setItem(BAG_KEY, JSON.stringify(b));
  updateBagIndicators();
}
function loadCustomer() {
  try { return JSON.parse(localStorage.getItem(CUSTOMER_KEY)) || {}; } catch { return {}; }
}

let bag = loadBag();
let pendingAdd = null;

// O que o cliente está digitando na sacola: fica guardado aqui para não sumir quando a tela se atualiza
const saved = loadCustomer();
const form = { phone: saved.phone || '', name: saved.name || '', address: saved.address || '', change: '', note: '' };
let autoName = form.phone ? form.name : ''; // nome que o sistema preencheu (o que a pessoa digita nunca é trocado)

const phoneDigits = (v) => {
  const d = String(v || '').replace(/\D/g, '').replace(/^0+/, '').replace(/^55(?=\d{10,11}$)/, '');
  return d.length === 10 || d.length === 11 ? d : '';
};

// Último pedido enviado: mantém a confirmação (e o botão do WhatsApp) mesmo se a página recarregar
const LAST_KEY = `vitrine_last_${slug}`;
let lastOrder = null;
try {
  const l = JSON.parse(sessionStorage.getItem(LAST_KEY));
  if (l && Date.now() - l.at < 30 * 60000) lastOrder = l;
} catch {}
function setLastOrder(o) {
  lastOrder = o;
  try { o ? sessionStorage.setItem(LAST_KEY, JSON.stringify(o)) : sessionStorage.removeItem(LAST_KEY); } catch {}
}

// Preço atual de um item da sacola pelo cardápio carregado (null = não está mais à venda)
function currentPrice(it) {
  const pm = String(it.key).match(/^prod-(\d+)$/);
  if (pm) {
    const p = data.products.find((x) => x.id === Number(pm[1]));
    return p ? p.promo_price || p.price : null;
  }
  const zm = String(it.key).match(/^pizza-(\d+)-([\d-]+)$/);
  if (!zm || !data.pizza?.enabled || !data.pizza.sizes.some((s) => s.id === Number(zm[1]))) return null;
  const flavors = zm[2].split('-').map((id) => data.pizza.flavors.find((f) => f.id === Number(id)));
  const extras = (it.extras || []).map((n) => pizzaExtras().find((x) => x.name === n));
  if (flavors.includes(undefined) || extras.includes(undefined)) return null;
  const prices = flavors.map((f) => flavorPrice(f, zm[1])).filter((v) => v > 0);
  return prices.length ? Math.max(...prices) + extras.reduce((t, x) => t + x.price, 0) : null;
}

// Deixa a sacola com os preços, a taxa e o WhatsApp atuais da loja. Devolve true se o total mudou.
function syncBag() {
  if (!data || !bag.items.length || bag.restaurantId !== data.restaurant.id) return false;
  const total = () => bag.items.reduce((t, it) => t + it.unitPrice * it.qty, 0) + (deliveryMode === 'delivery' ? bag.deliveryFee : 0);
  const before = total();
  const r = data.restaurant;
  Object.assign(bag, { restaurantSlug: r.slug, restaurantName: r.name, phone: r.phone || '', deliveryFee: r.delivery_fee || 0, minOrder: r.min_order || 0 });
  bag.items.forEach((it) => { it.unitPrice = currentPrice(it) ?? it.unitPrice; it.qty = Math.min(50, it.qty); });
  saveBag(bag);
  return total() !== before;
}

function updateBagIndicators() {
  const count = bag.items.reduce((s, it) => s + it.qty, 0);
  const sub = bag.items.reduce((s, it) => s + it.unitPrice * it.qty, 0);
  const label = `${count} ${count === 1 ? 'item' : 'itens'}`;

  const hb = document.getElementById('header-bag');
  const bar = document.getElementById('bag-bar');
  hb.classList.toggle('hidden', count === 0);
  bar.classList.toggle('hidden', count === 0);
  if (count > 0) {
    document.getElementById('hb-total').textContent = money(sub);
    const other = data && bag.restaurantId !== data.restaurant.id;
    document.getElementById('hb-count').textContent = other ? `${label} · ${bag.restaurantName}` : label;
    document.getElementById('bb-count').textContent = other ? `${label} de ${bag.restaurantName}` : label;
    document.getElementById('bb-total').textContent = money(sub);
  }
}

function addToBag(item) {
  const r = data.restaurant;
  if (bag.items.length > 0 && bag.restaurantId !== r.id) {
    pendingAdd = item;
    document.getElementById('swap-other').textContent = bag.restaurantName;
    openModal('swap-modal');
    return false;
  }
  pushItemToBag(item);
  return true;
}

function pushItemToBag(item) {
  const r = data.restaurant;
  if (!bag.items.length || bag.restaurantId !== r.id) {
    bag = {
      restaurantId: r.id,
      restaurantSlug: r.slug,
      restaurantName: r.name,
      phone: r.phone || '',
      deliveryFee: r.delivery_fee || 0,
      minOrder: r.min_order || 0,
      items: [],
    };
  }
  setLastOrder(null);
  // Atualiza metadados caso a loja tenha mudado taxa/telefone
  bag.restaurantName = r.name;
  bag.phone = r.phone || '';
  bag.deliveryFee = r.delivery_fee || 0;
  bag.minOrder = r.min_order || 0;

  const sameExtras = (a, b) => (a.extras || []).join('|') === (b.extras || []).join('|');
  const existing = bag.items.find((x) => x.key === item.key && (x.note || '') === (item.note || '') && sameExtras(x, item));
  if (existing) existing.qty = Math.min(50, existing.qty + item.qty);
  else bag.items.push(item);

  saveBag(bag);
  toast('Adicionado à sacola!');
}

document.getElementById('swap-confirm').addEventListener('click', () => {
  if (!pendingAdd) return;
  bag.items = [];
  pushItemToBag(pendingAdd);
  pendingAdd = null;
  closeModal('swap-modal');
  closeModal('product-modal');
  closeModal('pizza-modal');
});

// ---------------------------------------------------------------- Cards
function featuredCard(p) {
  return `<div class="f-card" data-id="${p.id}">
    <div class="f-img" ${bg(p.image)}>${p.image ? '' : ICONS.image}${promoPill(p)}</div>
    <div class="f-body"><h3>${esc(p.name)}</h3><div class="price-line">${priceHtml(p)}</div></div>
  </div>`;
}

function productCard(p) {
  return `<div class="p-card" data-id="${p.id}">
    <div class="p-text">
      ${p.featured || p.promo_price ? `<div class="p-tags">${p.featured ? '<span class="pill pill-featured">⭐ Destaque</span>' : ''}${promoPill(p)}</div>` : ''}
      <h3>${esc(p.name)}</h3>
      ${p.description ? `<p>${esc(p.description)}</p>` : '<div style="flex:1"></div>'}
      <div class="price-line">${priceHtml(p)}${p.serves > 1 ? `<span class="serves">Serve ${p.serves} pessoas</span>` : ''}</div>
    </div>
    ${p.image ? `<div class="p-img" ${bg(p.image)}></div>` : ''}
  </div>`;
}

function sizeMinPrice(sizeId) {
  const prices = data.pizza.flavors.map((f) => flavorPrice(f, sizeId)).filter((v) => v > 0);
  return prices.length ? Math.min(...prices) : 0;
}

// Desenho da pizza com o número de fatias do tamanho
function pizzaArt(slices) {
  const n = Math.max(1, Math.min(16, slices));
  const cuts = n < 2 ? '' : Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI - Math.PI / 2;
    return `<path d="M50 50L${(50 + 41 * Math.cos(a)).toFixed(1)} ${(50 + 41 * Math.sin(a)).toFixed(1)}"/>`;
  }).join('');
  const dots = [[36, 30], [63, 28], [73, 52], [58, 70], [33, 66], [27, 47], [50, 45]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5.5"/>`).join('');
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" fill="#d9924a"/><circle cx="50" cy="50" r="41" fill="#ffd068"/><g fill="#d5402f">${dots}</g><g stroke="#d9924a" stroke-width="1.6">${cuts}</g></svg>`;
}

function pizzaSizeCard(s, i, list) {
  const min = sizeMinPrice(s.id);
  if (!min) return '';
  const scale = list.length > 1 ? 62 + (i / (list.length - 1)) * 38 : 90; // desenho cresce com o tamanho
  return `<button type="button" class="pz-size-card" data-size-id="${s.id}">
    <span class="pz-art"><span style="width:${scale.toFixed(0)}%">${pizzaArt(s.slices)}</span></span>
    <strong>${esc(s.name)}</strong>
    <span class="pz-info">${s.slices} fatias<br>até ${s.max_flavors} ${s.max_flavors === 1 ? 'sabor' : 'sabores'}</span>
    <span class="pz-from">a partir de <b>${money(min)}</b></span>
  </button>`;
}

// Sabor de pizza na lista de promoções ou na busca: abre a pizza já com esse sabor marcado
function flavorCard(f, promoOnly) {
  const sizes = data.pizza.sizes.filter((s) => (promoOnly ? flavorPromo(f, s.id) : flavorPrice(f, s.id)));
  if (!sizes.length) return '';
  const best = Math.max(...sizes.map((s) => (flavorPromo(f, s.id) ? discountPct(f.prices[s.id], flavorPromo(f, s.id)) : 0)));
  return `<div class="p-card" data-flavor-id="${f.id}" data-flavor-size="${sizes[0].id}">
    <div class="p-text">
      ${best ? `<div class="p-tags"><span class="pill pill-promo">-${best}%</span></div>` : ''}
      <h3>Pizza ${esc(f.name)}</h3>
      ${f.description ? `<p>${esc(f.description)}</p>` : '<div style="flex:1"></div>'}
      <div class="pz-promo-sizes">${sizes.map((s) => `<span>${esc(s.name)} ${flavorPromo(f, s.id) ? `<b class="price-promo">${money(flavorPromo(f, s.id))}</b> <s>${money(f.prices[s.id])}</s>` : `<b>${money(f.prices[s.id])}</b>`}</span>`).join('')}</div>
    </div>
    ${f.image ? `<div class="p-img" ${bg(f.image)}></div>` : ''}
  </div>`;
}

// Selo de status: "Aberto agora", "Fecha em 20 min" ou "Fechado"
function openPill(r) {
  if (!r.is_open) return '<span class="pill pill-closed"><span class="dot"></span>Fechado</span>';
  if (r.closes_in != null && r.closes_in <= 30) return `<span class="pill pill-warn"><span class="dot"></span>Fecha em ${r.closes_in} min</span>`;
  return '<span class="pill pill-open"><span class="dot"></span>Aberto agora</span>';
}

// Redesenha só se algo mudou, sem perder a rolagem, a busca nem o que está sendo digitado
function applyFresh(fresh, { quiet = false } = {}) {
  const bucket = (d) => JSON.stringify([d, d.restaurant.closes_in <= 30 ? d.restaurant.closes_in : 0], (k, v) => (k === 'closes_in' ? undefined : v));
  if (bucket(data) === bucket(fresh)) return;
  const y = window.scrollY;
  const q = document.getElementById('search')?.value || '';
  data = fresh;
  render();
  const search = document.getElementById('search');
  if (q && search) { search.value = q; search.dispatchEvent(new Event('input')); }
  window.scrollTo(0, y);
  const changed = syncBag();
  if (document.getElementById('bag-drawer').classList.contains('open') && !sending) {
    renderBagDrawer();
    if (changed && !quiet) toast('A loja mudou algum valor. Confira o novo total.', 'error');
  }
}

// Atualiza o status (aberto/fechado) a cada minuto, sem recarregar a página
setInterval(async () => {
  if (!data || document.hidden) return;
  try {
    const fresh = await api(`/api/public/restaurants/${encodeURIComponent(slug)}`);
    applyFresh(fresh);
  } catch {}
}, 60000);

// ---------------------------------------------------------------- Render da loja
function render() {
  const { restaurant: r, categories, products, pizza } = data;
  document.title = `${r.name} | ${BRAND.name}`;

  const hasPizza = pizza?.enabled && pizza.sizes?.length && pizza.flavors?.length;
  const featured = products.filter((p) => p.featured).slice(0, 4);
  const promos = products.filter((p) => p.promo_price);
  const sections = [];

  const flavorPromos = hasPizza ? pizza.flavors.filter((f) => pizza.sizes.some((s) => flavorPromo(f, s.id))) : [];

  if (hasPizza) sections.push({ id: 'pizzas', name: 'Pizzas 🍕', pizza: true, items: pizza.sizes });
  if (featured.length) sections.push({ id: 'destaques', name: 'Destaques', featured: true, items: featured });
  if (promos.length || flavorPromos.length) sections.push({ id: 'promocoes', name: 'Promoções 🔥', items: promos, flavors: flavorPromos });
  categories.forEach((c) => {
    const items = products.filter((p) => p.category_id === c.id);
    if (items.length) sections.push({ id: `cat-${c.id}`, name: c.name, items });
  });
  const orphans = products.filter((p) => !categories.some((c) => c.id === p.category_id));
  if (orphans.length) sections.push({ id: 'outros', name: 'Outros', items: orphans });

  const fee = r.delivery_fee ? money(r.delivery_fee) : '<span class="free">Entrega grátis</span>';

  root.innerHTML = `
    <div class="store-banner ${r.is_open ? '' : 'closed'}" ${bg(r.banner)}></div>
    <div class="store-head">
      <div class="store-logo" ${bg(r.logo)}>${r.logo ? '' : esc(r.name.charAt(0).toUpperCase())}</div>
      <div class="store-title">
        <h1>${esc(r.name)}
          ${openPill(r)}
        </h1>
        <div class="store-meta">
          <span>${esc(r.category)}</span>
          <span>${ICONS.clock}${esc(r.delivery_time || '–')} min</span>
          <span>${ICONS.bike}${r.delivery_fee ? `Entrega ${fee}` : fee}</span>
          ${r.min_order ? `<span>Pedido mín. ${money(r.min_order)}</span>` : ''}
        </div>
        ${r.description ? `<p class="store-desc">${esc(r.description)}</p>` : ''}
      </div>
      <div class="store-side">
        <span class="muted" style="font-size:13.5px">${esc(r.status_text)}</span>
        <button class="link-btn" id="open-info">Ver mais</button>
      </div>
    </div>
    ${r.is_demo ? `<div class="demo-bar">🧪 <div><b>Loja de exemplo.</b> Ela existe para você conhecer como o site funciona. Pedidos feitos aqui são de teste e não são entregues.</div></div>` : ''}
    ${r.is_open ? '' : `<div class="closed-bar">${ICONS.clock}<div><b>Loja fechada no momento.</b> ${esc(r.status_text)}. Você pode ver o cardápio à vontade.</div></div>`}

    ${sections.length ? `
    <nav class="cat-nav">
      <div class="cat-tabs" id="cat-tabs">${sections.map((s, i) => `<a data-target="${s.id}" class="${i === 0 ? 'active' : ''}">${esc(s.name)}</a>`).join('')}</div>
      <div class="menu-search">${ICONS.search}<input type="search" id="search" placeholder="Buscar no cardápio" /></div>
    </nav>
    <div id="sections">
      ${sections.map((s) => `
        <section class="section" id="${s.id}">
          <h2>${esc(s.name)} ${s.featured ? '<small>Os mais pedidos da casa</small>' : s.pizza ? '<small>Escolha o tamanho, depois os sabores e a borda</small>' : ''}</h2>
          ${s.featured ? `<div class="featured-row">${s.items.map(featuredCard).join('')}</div>`
            : s.pizza ? `<div class="pizza-sizes-grid">${s.items.map(pizzaSizeCard).join('')}</div>`
            : `<div class="p-grid">${(s.flavors || []).map((f) => flavorCard(f, true)).join('')}${s.items.map(productCard).join('')}</div>`}
        </section>`).join('')}
    </div>
    <div id="search-results" class="hidden"></div>`
    : '<div class="empty" style="padding:70px 20px"><h3>Cardápio em construção</h3><p>Este restaurante ainda está montando o cardápio. Volte em breve!</p></div>'}
    <div style="height:90px"></div>
  `;

  bindEvents(sections);
  updateBagIndicators();
}

let tabDragged = false;
let renderEvents = null; // ouvintes da última renderização (removidos antes de criar os novos)
let tabObserver = null;

root.addEventListener('click', (e) => {
  const card = e.target.closest('[data-id]');
  if (card) openProduct(Number(card.dataset.id));
  const pz = e.target.closest('[data-size-id]');
  if (pz) openPizzaBuilder(Number(pz.dataset.sizeId));
  const fl = e.target.closest('[data-flavor-id]');
  if (fl) openPizzaBuilder(Number(fl.dataset.flavorSize), Number(fl.dataset.flavorId));
  const tab = e.target.closest('[data-target]');
  if (tab && !tabDragged) document.getElementById(tab.dataset.target)?.scrollIntoView({ behavior: 'smooth' });
});

function bindEvents(sections) {
  renderEvents?.abort();
  tabObserver?.disconnect();
  renderEvents = new AbortController();
  const { signal } = renderEvents;
  const catTabs = document.getElementById('cat-tabs');
  if (catTabs) {
    let down = false, startX = 0, startScroll = 0;
    catTabs.addEventListener('mousedown', (e) => {
      down = true;
      tabDragged = false;
      startX = e.pageX;
      startScroll = catTabs.scrollLeft;
      catTabs.classList.add('dragging');
    });
    window.addEventListener('mousemove', (e) => {
      if (!down) return;
      const dx = e.pageX - startX;
      if (Math.abs(dx) > 4) tabDragged = true;
      catTabs.scrollLeft = startScroll - dx;
    }, { signal });
    window.addEventListener('mouseup', () => {
      if (!down) return;
      down = false;
      catTabs.classList.remove('dragging');
      setTimeout(() => { tabDragged = false; }, 0);
    }, { signal });
    catTabs.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        catTabs.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    }, { passive: false });
  }

  document.getElementById('open-info').addEventListener('click', openInfo);

  const search = document.getElementById('search');
  if (search) {
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      const res = document.getElementById('search-results');
      document.getElementById('sections').classList.toggle('hidden', !!q);
      res.classList.toggle('hidden', !q);
      if (!q) return;
      const found = data.products.filter((p) => p.name.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q));
      const pizzas = data.pizza?.enabled ? data.pizza.flavors.filter((f) => `pizza ${f.name} ${f.description || ''}`.toLowerCase().includes(q)).map((f) => flavorCard(f, false)).join('') : '';
      res.innerHTML = `<section class="section"><h2>Resultados para "${esc(search.value.trim())}"</h2>
        ${found.length || pizzas ? `<div class="p-grid">${pizzas}${found.map(productCard).join('')}</div>` : '<p class="muted">Nenhum item encontrado.</p>'}</section>`;
    });
  }

  const tabs = [...document.querySelectorAll('#cat-tabs a')];
  if (!tabs.length) return;
  const obs = tabObserver = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      tabs.forEach((t) => t.classList.toggle('active', t.dataset.target === en.target.id));
      tabs.find((t) => t.dataset.target === en.target.id)?.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
  }, { rootMargin: '-140px 0px -60% 0px' });
  sections.forEach((s) => obs.observe(document.getElementById(s.id)));
}

// ---------------------------------------------------------------- Modal Produto Comum
function openProduct(id) {
  const p = data.products.find((x) => x.id === id);
  const r = data.restaurant;
  if (!p) return;

  const unit = p.promo_price || p.price;
  let qty = 1;

  document.getElementById('pmodal').innerHTML = `
    <div class="pm-image" ${bg(p.image)}>${p.image ? '' : ICONS.image}</div>
    <div class="pm-info">
      ${p.featured || p.promo_price ? `<div class="p-tags">${p.featured ? '<span class="pill pill-featured">⭐ Destaque</span>' : ''}${promoPill(p)}</div>` : ''}
      <h2>${esc(p.name)}</h2>
      ${p.description ? `<p>${esc(p.description)}</p>` : ''}
      <div class="pm-price">${priceHtml(p)}</div>
      ${p.serves > 1 ? `<p class="muted" style="margin:8px 0 0">Serve ${p.serves} pessoas</p>` : ''}
      <div class="pm-cta">
        ${r.is_open ? `
          <input type="text" class="pm-note" id="pm-note" maxlength="160" placeholder="Alguma observação? (ex.: sem cebola)" />
          <div class="pm-actions-row">
            <div class="qty-box">
              <button type="button" id="pm-dec">−</button>
              <span id="pm-qty">1</span>
              <button type="button" id="pm-inc">+</button>
            </div>
            <button type="button" class="btn" id="pm-add" style="flex:1">Adicionar • ${money(unit)}</button>
          </div>`
        : `<button class="btn btn-block" disabled>Loja fechada</button><p class="note">${esc(r.status_text)}</p>`}
      </div>
    </div>`;

  if (r.is_open) {
    const sync = () => {
      document.getElementById('pm-qty').textContent = qty;
      document.getElementById('pm-add').textContent = `Adicionar • ${money(unit * qty)}`;
    };
    document.getElementById('pm-dec').onclick = () => { if (qty > 1) { qty--; sync(); } };
    document.getElementById('pm-inc').onclick = () => { if (qty < 20) { qty++; sync(); } };
    document.getElementById('pm-add').onclick = () => {
      const note = document.getElementById('pm-note').value.trim();
      const added = addToBag({
        key: `prod-${p.id}`,
        type: 'product',
        name: p.name,
        details: '',
        unitPrice: unit,
        qty,
        note,
        image: p.image || '',
      });
      if (added) closeModal('product-modal');
    };
  }
  openModal('product-modal');
}

// ---------------------------------------------------------------- Montador de Pizza
const pzState = { sizeId: null, flavors: [], extras: [], qty: 1, note: '' };
const flavorPromo = (f, sizeId) => { // preço promocional do sabor nesse tamanho (0 = sem promoção)
  const promo = f?.promo_prices?.[sizeId] || 0;
  return promo > 0 && promo < (f.prices?.[sizeId] || 0) ? promo : 0;
};
const flavorPrice = (f, sizeId) => flavorPromo(f, sizeId) || f?.prices?.[sizeId] || 0;
const pizzaExtras = () => data.restaurant.pizza_extras || [];
const FRACTIONS = { 1: '', 2: '½', 3: '⅓', 4: '¼', 5: '⅕', 6: '⅙' };

function calcPizzaPrice() {
  const sizeId = pzState.sizeId;
  const prices = pzState.flavors
    .map((fid) => flavorPrice(data.pizza.flavors.find((f) => f.id === fid), sizeId))
    .filter((v) => v > 0);
  if (!prices.length) return 0;
  const extras = pizzaExtras().filter((x) => pzState.extras.includes(x.name)).reduce((s, x) => s + x.price, 0);
  return Math.max(...prices) + extras; // vale o sabor mais caro
}

function openPizzaBuilder(sizeId, flavorId) {
  const sizes = data.pizza.sizes;
  pzState.sizeId = sizeId || sizes[0].id;
  pzState.flavors = flavorId ? [flavorId] : [];
  pzState.extras = [];
  pzState.qty = 1;
  pzState.note = '';
  renderPizzaBuilder();
  openModal('pizza-modal');
  document.getElementById('pz-body').scrollTop = 0;
}

function renderPizzaBuilder() {
  const sizes = data.pizza.sizes;
  const size = sizes.find((s) => s.id === pzState.sizeId) || sizes[0];
  pzState.sizeId = size.id;

  // Remove sabores indisponíveis nesse tamanho ou que passem do limite ao trocar de tamanho
  pzState.flavors = pzState.flavors
    .filter((fid) => data.pizza.flavors.find((f) => f.id === fid)?.prices?.[size.id] > 0)
    .slice(0, size.max_flavors);

  document.getElementById('pz-title').textContent = `Pizza ${size.name}`;
  document.getElementById('pz-subtitle').textContent = `${size.slices} fatias • até ${size.max_flavors} ${size.max_flavors === 1 ? 'sabor' : 'sabores'}`;

  const bordas = pizzaExtras().filter((x) => x.type === 'borda');
  const adicionais = pizzaExtras().filter((x) => x.type !== 'borda');
  const cats = [...new Set(data.pizza.flavors.map((f) => f.category || 'Tradicionais'))];
  const frac = FRACTIONS[pzState.flavors.length] || '';

  document.getElementById('pz-body').innerHTML = `
    <h4 class="pz-step"><b>1</b> Tamanho</h4>
    <div class="pz-size-tabs">
      ${sizes.map((s) => `
        <button type="button" class="pz-tab ${s.id === size.id ? 'active' : ''}" data-pz-size="${s.id}">
          <strong>${esc(s.name)}</strong>
          <span>${s.slices} fatias • até ${s.max_flavors} ${s.max_flavors === 1 ? 'sabor' : 'sabores'}</span>
        </button>`).join('')}
    </div>
    <div class="pz-counter">
      <h4 class="pz-step"><b>2</b> ${size.max_flavors === 1 ? 'Escolha o sabor' : `Escolha até ${size.max_flavors} sabores`}</h4>
      <span class="pill ${pzState.flavors.length ? 'pill-open' : 'pill-closed'}">${pzState.flavors.length} / ${size.max_flavors}</span>
    </div>
    ${size.max_flavors > 1 ? '<p class="pz-rule">Com mais de um sabor, vale o preço do mais caro.</p>' : ''}
    ${cats.map((c) => {
      const items = data.pizza.flavors.filter((f) => (f.category || 'Tradicionais') === c && f.prices?.[size.id] > 0);
      if (!items.length) return '';
      return `<div class="pz-cat-title">${esc(c)}</div>` + items.map((f) => {
        const sel = pzState.flavors.includes(f.id);
        const full = !sel && pzState.flavors.length >= size.max_flavors && size.max_flavors > 1;
        return `
          <div class="pz-flavor ${sel ? 'selected' : ''} ${full ? 'disabled' : ''}" data-pz-flavor="${f.id}">
            <div class="pz-f-img" ${bg(f.image)}>${f.image ? '' : ICONS.pizza}</div>
            <div class="pz-f-info">
              <h4>${sel && frac ? `<span class="pill pill-featured">${frac}</span>` : ''}${esc(f.name)}</h4>
              ${f.description ? `<p>${esc(f.description)}</p>` : ''}
            </div>
            <div class="pz-f-price">${flavorPromo(f, size.id) ? `<s>${money(f.prices[size.id])}</s><span class="price-promo">${money(flavorPromo(f, size.id))}</span>` : money(f.prices[size.id])}</div>
            <div class="pz-check">${sel ? '✓' : ''}</div>
          </div>`;
      }).join('');
    }).join('')}
    ${bordas.length ? `
      <h4 class="pz-step"><b>3</b> Borda</h4>
      ${[{ name: '', price: 0 }, ...bordas].map((x) => `
        <label class="pz-extra">
          <input type="radio" name="pz-borda" data-pz-borda="${esc(x.name)}" ${(x.name ? pzState.extras.includes(x.name) : !bordas.some((b) => pzState.extras.includes(b.name))) ? 'checked' : ''} />
          <span>${x.name ? esc(x.name) : 'Sem borda recheada'}</span>
          <b>${x.price ? `+ ${money(x.price)}` : x.name ? 'grátis' : ''}</b>
        </label>`).join('')}` : ''}
    ${adicionais.length ? `
      <h4 class="pz-step"><b>${bordas.length ? 4 : 3}</b> Adicionais <small>(opcional)</small></h4>
      ${adicionais.map((x) => `
        <label class="pz-extra">
          <input type="checkbox" data-pz-extra="${esc(x.name)}" ${pzState.extras.includes(x.name) ? 'checked' : ''} />
          <span>${esc(x.name)}</span>
          <b>${x.price ? `+ ${money(x.price)}` : 'grátis'}</b>
        </label>`).join('')}` : ''}
    <div style="margin-top:14px">
      <input type="text" class="pm-note" id="pz-note" maxlength="160" value="${esc(pzState.note)}" placeholder="Observação (ex.: sem cebola, bem assada)" />
    </div>
  `;

  syncPizzaFooter();
}

function syncPizzaFooter() {
  const unit = calcPizzaPrice();
  const r = data.restaurant;
  document.getElementById('pz-qty').textContent = pzState.qty;
  const addBtn = document.getElementById('pz-add');
  if (!r.is_open) {
    addBtn.disabled = true;
    addBtn.textContent = 'Loja fechada';
  } else if (!pzState.flavors.length) {
    addBtn.disabled = true;
    addBtn.textContent = 'Selecione pelo menos 1 sabor';
  } else {
    addBtn.disabled = false;
    addBtn.textContent = `Adicionar à sacola • ${money(unit * pzState.qty)}`;
  }
}

document.getElementById('pz-body').addEventListener('click', (e) => {
  const sBtn = e.target.closest('[data-pz-size]');
  if (sBtn) {
    pzState.sizeId = Number(sBtn.dataset.pzSize);
    renderPizzaBuilder();
    return;
  }
  const fBtn = e.target.closest('[data-pz-flavor]');
  if (!fBtn) return;
  const fid = Number(fBtn.dataset.pzFlavor);
  const size = data.pizza.sizes.find((s) => s.id === pzState.sizeId);
  if (pzState.flavors.includes(fid)) {
    pzState.flavors = pzState.flavors.filter((x) => x !== fid);
  } else if (size.max_flavors === 1) {
    pzState.flavors = [fid];
  } else if (pzState.flavors.length < size.max_flavors) {
    pzState.flavors.push(fid);
  } else {
    toast(`O tamanho ${size.name} aceita até ${size.max_flavors} sabores.`, 'error');
    return;
  }
  renderPizzaBuilder();
});

document.getElementById('pz-body').addEventListener('change', (e) => {
  const borda = e.target.closest('[data-pz-borda]');
  if (borda) { // só uma borda por pizza
    pzState.extras = pzState.extras.filter((n) => pizzaExtras().find((o) => o.name === n)?.type !== 'borda');
    if (borda.dataset.pzBorda) pzState.extras.push(borda.dataset.pzBorda);
    return syncPizzaFooter();
  }
  const x = e.target.closest('[data-pz-extra]');
  if (!x) return;
  const name = x.dataset.pzExtra;
  pzState.extras = x.checked ? [...new Set([...pzState.extras, name])] : pzState.extras.filter((n) => n !== name);
  syncPizzaFooter();
});
document.getElementById('pz-body').addEventListener('input', (e) => {
  if (e.target.id === 'pz-note') pzState.note = e.target.value;
});
document.getElementById('pz-dec').addEventListener('click', () => { if (pzState.qty > 1) { pzState.qty--; syncPizzaFooter(); } });
document.getElementById('pz-inc').addEventListener('click', () => { if (pzState.qty < 20) { pzState.qty++; syncPizzaFooter(); } });
document.getElementById('pz-add').addEventListener('click', () => {
  if (!pzState.flavors.length) return;
  const size = data.pizza.sizes.find((s) => s.id === pzState.sizeId);
  const selected = pzState.flavors.map((id) => data.pizza.flavors.find((f) => f.id === id)).filter(Boolean);
  const frac = FRACTIONS[selected.length] || '';
  const extras = pizzaExtras().filter((x) => pzState.extras.includes(x.name)).map((x) => x.name);
  const details = selected.map((f) => `${frac ? frac + ' ' : ''}${f.name}`).join(' + ') + extras.map((n) => ` • ${n}`).join('');
  const unit = calcPizzaPrice();
  const sortedIds = [...pzState.flavors].sort((a, b) => a - b).join('-');
  const added = addToBag({
    key: `pizza-${size.id}-${sortedIds}`,
    type: 'pizza',
    extras,
    name: `Pizza ${size.name} (${size.slices} fatias)`,
    details,
    unitPrice: unit,
    qty: pzState.qty,
    note: pzState.note.trim(),
    image: selected[0]?.image || '',
  });
  if (added) closeModal('pizza-modal');
});

// ---------------------------------------------------------------- Gaveta da Sacola & WhatsApp
let deliveryMode = 'delivery'; // 'delivery' | 'pickup'
let payMethod = 'Pix';
let sending = false;

function openBag() {
  syncBag();
  renderBagDrawer();
  document.getElementById('bag-backdrop').classList.add('open');
  const drawer = document.getElementById('bag-drawer');
  drawer.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
}
function closeBag() {
  document.getElementById('bag-backdrop').classList.remove('open');
  const drawer = document.getElementById('bag-drawer');
  drawer.classList.remove('open');
  drawer.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
}
document.getElementById('header-bag').addEventListener('click', openBag);
document.getElementById('open-bag-bar').addEventListener('click', openBag);
document.getElementById('close-bag').addEventListener('click', closeBag);
document.getElementById('bag-backdrop').addEventListener('click', closeBag);

function renderBagDrawer() {
  const body = document.getElementById('bag-body');
  const foot = document.getElementById('bag-foot');
  document.getElementById('bag-store-name').textContent = bag.items.length ? bag.restaurantName : '';

  if (!bag.items.length && lastOrder) return renderOrderSent();

  if (!bag.items.length) {
    body.innerHTML = `<div class="empty">${ICONS.bag}<h3>Sua sacola está vazia</h3><p>Adicione itens do cardápio para fazer seu pedido.</p></div>`;
    foot.classList.add('hidden');
    return;
  }

  // sacola de outra loja: avisa e leva até ela, em vez de finalizar daqui
  if (data && bag.restaurantId !== data.restaurant.id) {
    body.innerHTML = `
      <div class="bag-other">
        <p>Esta sacola é de <b>${esc(bag.restaurantName)}</b>, não de ${esc(data.restaurant.name)}.</p>
        <p class="muted">${bag.items.reduce((n, it) => n + it.qty, 0)} item(ns) • ${money(bag.items.reduce((s, it) => s + it.unitPrice * it.qty, 0))}</p>
        <a class="btn btn-block" href="/loja/${encodeURIComponent(bag.restaurantSlug)}">Ir para ${esc(bag.restaurantName)} e finalizar</a>
        <button type="button" class="btn btn-outline btn-block" id="bag-clear" style="margin-top:10px">Esvaziar sacola</button>
      </div>`;
    foot.classList.add('hidden');
    return;
  }

  // confere com o cardápio atual: item pausado/removido não pode seguir para o pedido
  const gone = data ? bag.items.filter((it) => currentPrice(it) === null) : [];

  const sub = bag.items.reduce((s, it) => s + it.unitPrice * it.qty, 0);
  const fee = deliveryMode === 'delivery' ? (bag.deliveryFee || 0) : 0;
  const total = sub + fee;
  const missingMin = deliveryMode === 'delivery' && bag.minOrder > 0 && sub < bag.minOrder;

  body.innerHTML = `
    <div>
      ${bag.items.map((it, idx) => `
        <div class="bag-item" data-idx="${idx}">
          <div class="bag-item-info">
            <h4>${esc(it.name)}</h4>
            ${it.details ? `<small>${esc(it.details)}</small>` : ''}
            ${it.note ? `<small><i>Obs.: ${esc(it.note)}</i></small>` : ''}
            <div class="bag-item-price">${money(it.unitPrice * it.qty)}</div>
            ${gone.includes(it) ? '<small class="bag-gone">Esgotado agora. Remova para continuar.</small>' : ''}
          </div>
          <div class="qty-box sm">
            <button type="button" data-bact="dec">−</button>
            <span>${it.qty}</span>
            <button type="button" data-bact="inc">+</button>
          </div>
        </div>`).join('')}
    </div>
    <div style="text-align:right;margin:8px 0 12px"><button type="button" class="link-btn" id="bag-clear" style="font-size:13px">Limpar sacola</button></div>

    <div class="bag-checkout">
      <div class="seg-group">
        <button type="button" class="seg-btn ${deliveryMode === 'delivery' ? 'active' : ''}" data-dmode="delivery">Entrega</button>
        <button type="button" class="seg-btn ${deliveryMode === 'pickup' ? 'active' : ''}" data-dmode="pickup">Retirar na loja</button>
      </div>
      <div class="field" style="margin-bottom:10px"><label for="c-phone">Seu WhatsApp *</label><input type="tel" id="c-phone" value="${esc(form.phone)}" placeholder="(77) 99999-9999" inputmode="tel" autocomplete="tel" /><span class="hint">A loja responde seu pedido neste número.</span></div>
      <div class="field" style="margin-bottom:10px"><label for="c-name">Seu nome *</label><input type="text" id="c-name" value="${esc(form.name)}" placeholder="Como podemos te chamar?" autocomplete="name" /></div>
      <div class="field ${deliveryMode === 'pickup' ? 'hidden' : ''}" style="margin-bottom:10px" id="c-addr-wrap">
        <label>Endereço de entrega *</label><input type="text" id="c-addr" value="${esc(form.address)}" placeholder="Rua, número, bairro e complemento" />
      </div>
      <div class="field" style="margin-bottom:10px"><label>Pagamento ${deliveryMode === 'pickup' ? 'na retirada' : 'na entrega'}</label>
        <select id="c-pay">
          <option ${payMethod === 'Pix' ? 'selected' : ''}>Pix</option>
          <option ${payMethod === 'Cartão' ? 'selected' : ''}>Cartão</option>
          <option ${payMethod === 'Dinheiro' ? 'selected' : ''}>Dinheiro</option>
        </select>
      </div>
      <p class="pay-note">Você paga direto para a loja ${deliveryMode === 'pickup' ? 'quando retirar' : 'quando o pedido chegar'}. Nada é cobrado pelo site.</p>
      <div class="field ${payMethod === 'Dinheiro' ? '' : 'hidden'}" style="margin-bottom:10px" id="c-change-wrap">
        <label>Troco para quanto?</label><input type="text" id="c-change" value="${esc(form.change)}" placeholder="Ex.: R$ 100,00 (ou sem troco)" />
      </div>
      <div class="field" style="margin-bottom:0"><label>Observação do pedido</label><input type="text" id="c-note" value="${esc(form.note)}" placeholder="Interfone, ponto de referência…" /></div>
    </div>
  `;

  foot.classList.remove('hidden');
  foot.innerHTML = `
    <div class="bag-line"><span>Subtotal</span><span>${money(sub)}</span></div>
    <div class="bag-line"><span>${deliveryMode === 'delivery' ? 'Taxa de entrega' : 'Retirada'}</span><span>${fee ? money(fee) : 'Grátis'}</span></div>
    <div class="bag-line total"><span>Total</span><span>${money(total)}</span></div>
    ${missingMin ? `<p class="muted" style="color:var(--brand);font-size:13px;margin:8px 0 0">Pedido mínimo para entrega: ${money(bag.minOrder)} (faltam ${money(bag.minOrder - sub)}).</p>` : ''}
    ${gone.length ? `<p class="muted" style="color:var(--brand);font-size:13px;margin:8px 0 0">${gone.length > 1 ? 'Alguns itens acabaram' : 'Um item acabou'} enquanto você escolhia. Remova da sacola para enviar.</p>` : ''}
    ${data && !data.restaurant.is_open ? `<p class="muted" style="color:var(--brand);font-size:13px;margin:8px 0 0">A loja fechou. ${esc(data.restaurant.status_text)}.</p>` : ''}
    <button type="button" class="btn btn-block" id="send-wa" style="margin-top:12px" ${missingMin || gone.length || (data && !data.restaurant.is_open) ? 'disabled' : ''}>Fazer pedido</button>
  `;
}

document.getElementById('bag-body').addEventListener('click', (e) => {
  const bAct = e.target.closest('[data-bact]');
  if (bAct) {
    const idx = Number(bAct.closest('.bag-item').dataset.idx);
    if (bAct.dataset.bact === 'inc') bag.items[idx].qty = Math.min(50, bag.items[idx].qty + 1);
    if (bAct.dataset.bact === 'dec') {
      bag.items[idx].qty--;
      if (bag.items[idx].qty <= 0) bag.items.splice(idx, 1);
    }
    saveBag(bag);
    renderBagDrawer();
    return;
  }
  if (e.target.id === 'bag-clear') {
    bag.items = [];
    saveBag(bag);
    renderBagDrawer();
    return;
  }
  const dm = e.target.closest('[data-dmode]');
  if (dm) {
    deliveryMode = dm.dataset.dmode;
    renderBagDrawer();
  }
});

document.getElementById('bag-body').addEventListener('change', (e) => {
  if (e.target.id === 'c-pay') {
    payMethod = e.target.value;
    document.getElementById('c-change-wrap').classList.toggle('hidden', payMethod !== 'Dinheiro');
  }
});

// Guarda o que é digitado. Com o WhatsApp completo, puxa o nome de quem já pediu antes.
const FORM_FIELDS = { 'c-phone': 'phone', 'c-name': 'name', 'c-addr': 'address', 'c-change': 'change', 'c-note': 'note' };
document.getElementById('bag-body').addEventListener('input', (e) => {
  const field = FORM_FIELDS[e.target.id];
  if (!field) return;
  form[field] = e.target.value;
  if (field === 'name') autoName = '';
  if (field === 'phone') {
    if (autoName) setAutoName(''); // trocou o número: o nome puxado não vale mais
    if (phoneDigits(form.phone).length === 11) fillNameByPhone();
  }
});
// telefone de 10 dígitos (sem o 9): só procura quando a pessoa sai do campo
document.getElementById('bag-body').addEventListener('focusout', (e) => {
  if (e.target.id === 'c-phone' && phoneDigits(form.phone).length === 10) fillNameByPhone();
});
function setAutoName(name) {
  form.name = autoName = name;
  const el = document.getElementById('c-name');
  if (el) el.value = name;
}
async function fillNameByPhone() {
  const digits = phoneDigits(form.phone);
  if (form.name.trim()) return;
  const mine = loadCustomer();
  if (mine.name && phoneDigits(mine.phone) === digits) { // mesmo aparelho: nome completo e endereço
    setAutoName(mine.name);
    if (!form.address && mine.address) {
      form.address = mine.address;
      const el = document.getElementById('c-addr');
      if (el) el.value = mine.address;
    }
    return;
  }
  try {
    const { name } = await api('/api/public/customer', { method: 'POST', body: { phone: digits } });
    if (name && !form.name.trim() && phoneDigits(form.phone) === digits) setAutoName(name);
  } catch { /* sem o nome, a pessoa digita */ }
}

// Tela de pedido enviado, com o WhatsApp como próximo passo
function renderOrderSent() {
  const o = lastOrder;
  document.getElementById('bag-store-name').textContent = o.store;
  document.getElementById('bag-foot').classList.add('hidden');
  document.getElementById('bag-body').innerHTML = `
    <div class="empty" style="padding:36px 12px">
      <div class="pill pill-open" style="font-size:14px;padding:6px 14px;margin-bottom:14px">Pedido #${o.code} • ${money(o.total)}</div>
      ${o.waUrl ? `
        <h3>Agora envie no WhatsApp da loja</h3>
        <p>A mensagem já está pronta. É só tocar em <b>enviar</b> na conversa com ${esc(o.store)}.</p>
        <a class="btn btn-wa btn-block" href="${esc(o.waUrl)}" target="_blank" rel="noopener" id="open-wa">Abrir WhatsApp e enviar</a>
        <p class="muted" style="margin-top:14px">${o.demo ? 'Loja de exemplo: é um pedido de teste e não será entregue.' : 'O pedido também já está no painel da loja, que vai responder no seu WhatsApp.'}</p>`
      : `<h3>Pedido enviado para a loja</h3>
        <p>${o.demo ? 'Esta é uma loja de exemplo: o pedido é de teste e não será entregue.' : 'A loja vai responder no WhatsApp que você informou.'}</p>`}
      <p class="muted">Pagamento (${esc(o.pay)}) ${o.mode === 'pickup' ? 'na retirada' : 'na entrega'}, direto com a loja.</p>
      <button type="button" class="btn btn-outline btn-block" id="bag-done-close" style="margin-top:10px">Voltar ao cardápio</button>
    </div>`;
  document.getElementById('bag-done-close').onclick = () => { setLastOrder(null); closeBag(); };
}

document.getElementById('bag-foot').addEventListener('click', async (e) => {
  const btn = e.target.closest('#send-wa');
  if (!btn) return;
  const name = document.getElementById('c-name').value.trim();
  const cPhone = document.getElementById('c-phone').value.trim();
  const address = document.getElementById('c-addr').value.trim();
  const change = document.getElementById('c-change').value.trim();
  const orderNote = document.getElementById('c-note').value.trim();

  if (sending) return;
  if (!phoneDigits(cPhone)) return toast('Informe seu WhatsApp com DDD. Ex.: (77) 99999-9999', 'error');
  if (!name) return toast('Informe seu nome para enviar o pedido.', 'error');
  if (deliveryMode === 'delivery' && (address.length < 10 || !/\d/.test(address))) return toast('Informe o endereço completo: rua, número e bairro.', 'error');
  if (payMethod === 'Dinheiro' && change && !/sem/i.test(change)) {
    const c = Number(change.replace(/[^\d,.]/g, '').replace(/\.(?=\d{3})/g, '').replace(',', '.'));
    const sub0 = bag.items.reduce((s, it) => s + it.unitPrice * it.qty, 0) + (deliveryMode === 'delivery' ? bag.deliveryFee || 0 : 0);
    if (!c || c * 100 < sub0) return toast(`O troco precisa ser maior que o total (${money(sub0)}).`, 'error');
  }

  const seenTotal = bag.items.reduce((t, it) => t + it.unitPrice * it.qty, 0) + (deliveryMode === 'delivery' ? bag.deliveryFee || 0 : 0);
  localStorage.setItem(CUSTOMER_KEY, JSON.stringify({ name, phone: cPhone, address }));

  sending = true;
  btn.disabled = true;
  btn.textContent = 'Enviando pedido…';

  // a aba precisa abrir no toque do cliente; depois ela recebe o endereço do WhatsApp
  const waTab = phoneDigits(bag.phone) ? window.open('', '_blank') : null;
  if (waTab) waTab.document.body.textContent = 'Abrindo o WhatsApp…';

  let created;
  try {
    created = await api(`/api/public/restaurants/${encodeURIComponent(bag.restaurantSlug)}/orders`, {
      method: 'POST',
      body: {
        customer_name: name,
        customer_phone: cPhone,
        delivery_mode: deliveryMode,
        address,
        payment_method: payMethod,
        change_for: change,
        note: orderNote,
        items: bag.items,
        expected_total: seenTotal,
      },
    });
  } catch (err) {
    waTab?.close();
    sending = false;
    if (err.status === 409) { // preço ou taxa mudou: mostra o valor novo
      try { applyFresh(await api(`/api/public/restaurants/${encodeURIComponent(slug)}`), { quiet: true }); } catch {}
      return toast(err.message, 'error');
    }
    btn.disabled = false;
    btn.textContent = 'Fazer pedido';
    return toast(err.message, 'error');
  }

  const sub = created.subtotal;
  const fee = created.delivery_fee;
  const total = created.total;
  const lines = [
    `*${data.restaurant.is_demo ? '[TESTE] ' : ''}Pedido #${created.code} — ${bag.restaurantName}*`,
    '',
    ...created.items.map((it) => {
      let l = `• ${it.qty}x *${it.name}* — ${money(it.unitPrice * it.qty)}`;
      if (it.details) l += `\n   ${it.details}`;
      if (it.note) l += `\n   Obs.: ${it.note}`;
      return l;
    }),
    '',
    `Subtotal: ${money(sub)}`,
    deliveryMode === 'delivery' ? `Entrega: ${fee ? money(fee) : 'Grátis'}` : 'Retirada no balcão',
    `*Total: ${money(total)}*`,
    '',
    `Cliente: ${name} (${cPhone})`,
    deliveryMode === 'delivery' ? `Endereço: ${address}` : 'Retirada na loja',
    `Pagamento: ${payMethod}${payMethod === 'Dinheiro' && change ? ` (troco p/ ${change})` : ''}`,
    orderNote ? `Obs.: ${orderNote}` : '',
  ].filter((x) => x !== '');

  const storePhone = phoneDigits(bag.phone);
  const waUrl = storePhone ? `https://wa.me/55${storePhone}?text=${encodeURIComponent(lines.join('\n'))}` : '';
  setLastOrder({ at: Date.now(), code: created.code, total, waUrl, store: bag.restaurantName, pay: payMethod, mode: deliveryMode, demo: data.restaurant.is_demo });

  bag.items = [];
  saveBag(bag);
  form.note = '';
  form.change = '';
  sending = false;
  renderOrderSent();
  if (waTab) { waTab.opener = null; waTab.location.replace(waUrl); }
});

// ---------------------------------------------------------------- Modal Info
function openInfo() {
  const r = data.restaurant;
  const today = new Date().getDay();
  const rows = [1, 2, 3, 4, 5, 6, 0].map((d) => {
    const h = r.hours[d];
    return `<tr class="${d === today ? 'today' : ''}"><td>${DAY_NAMES[d]}</td><td>${h?.open ? `${h.from} às ${h.to}` : 'Fechado'}</td></tr>`;
  }).join('');
  document.getElementById('info-body').innerHTML = `
    <div class="info-list">
      ${r.description ? `<div><h4>Descrição</h4><p>${esc(r.description)}</p></div>` : ''}
      ${r.address ? `<div><h4>Endereço</h4><p>${esc(r.address)}</p></div>` : ''}
      ${r.phone ? `<div><h4>Telefone</h4><p>${esc(r.phone)}</p></div>` : ''}
      <div><h4>Horário de funcionamento</h4><table class="hours-table">${rows}</table></div>
      <div><h4>Entrega</h4><p>Taxa: ${r.delivery_fee ? money(r.delivery_fee) : 'Grátis'} • Tempo: ${esc(r.delivery_time || '–')} min${r.min_order ? ` • Pedido mínimo: ${money(r.min_order)}` : ''}</p></div>
    </div>`;
  openModal('info-modal');
}

api(`/api/public/restaurants/${encodeURIComponent(slug)}`)
  .then((d) => { data = d; render(); syncBag(); if (lastOrder && !bag.items.length) openBag(); })
  .catch(() => {
    root.innerHTML = '<div class="not-found"><h1>Loja não encontrada</h1><p class="muted">Confira o endereço ou veja outros restaurantes.</p><a class="btn" href="/">Ver restaurantes</a></div>';
  });
