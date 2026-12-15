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
  // Atualiza metadados caso a loja tenha mudado taxa/telefone
  bag.restaurantName = r.name;
  bag.phone = r.phone || '';
  bag.deliveryFee = r.delivery_fee || 0;
  bag.minOrder = r.min_order || 0;

  const sameExtras = (a, b) => (a.extras || []).join('|') === (b.extras || []).join('|');
  const existing = bag.items.find((x) => x.key === item.key && (x.note || '') === (item.note || '') && sameExtras(x, item));
  if (existing) existing.qty += item.qty;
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
  const prices = data.pizza.flavors.map((f) => f.prices?.[sizeId]).filter((v) => v > 0);
  return prices.length ? Math.min(...prices) : 0;
}

function pizzaSizeCard(s) {
  const min = sizeMinPrice(s.id);
  return `<div class="pz-size-card" data-size-id="${s.id}">
    <div class="pz-icon">${ICONS.pizza}</div>
    <div>
      <h3>Pizza ${esc(s.name)}</h3>
      <p>${s.slices} fatias • até ${s.max_flavors} ${s.max_flavors === 1 ? 'sabor' : 'sabores'}</p>
      ${min ? `<div class="pz-from">A partir de ${money(min)}</div>` : ''}
    </div>
  </div>`;
}

// Selo de status: "Aberto agora", "Fecha em 20 min" ou "Fechado"
function openPill(r) {
  if (!r.is_open) return '<span class="pill pill-closed"><span class="dot"></span>Fechado</span>';
  if (r.closes_in != null && r.closes_in <= 30) return `<span class="pill pill-warn"><span class="dot"></span>Fecha em ${r.closes_in} min</span>`;
  return '<span class="pill pill-open"><span class="dot"></span>Aberto agora</span>';
}

// Atualiza o status (aberto/fechado) a cada minuto, sem recarregar a página
setInterval(async () => {
  if (!data || document.hidden) return;
  try {
    const fresh = await api(`/api/public/restaurants/${encodeURIComponent(slug)}`);
    const bucket = (d) => { const r = d.restaurant; return `${r.is_open}|${r.closes_in != null && r.closes_in <= 30 ? r.closes_in : ''}|${r.status_text}|${d.products.map((p) => p.id).join()}|${d.pizza.flavors.map((f) => f.id).join()}`; };
    if (bucket(data) === bucket(fresh)) return;
    const y = window.scrollY;
    data = fresh;
    render();
    window.scrollTo(0, y);
    if (document.getElementById('bag-drawer').classList.contains('open') && !sending) renderBagDrawer();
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

  if (featured.length) sections.push({ id: 'destaques', name: 'Destaques', featured: true, items: featured });
  if (hasPizza) sections.push({ id: 'monte-pizza', name: 'Monte sua pizza 🍕', pizza: true, items: pizza.sizes });
  if (promos.length) sections.push({ id: 'promocoes', name: 'Promoções 🔥', items: promos });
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
          <h2>${esc(s.name)} ${s.featured ? '<small>Os mais pedidos da casa</small>' : s.pizza ? '<small>Escolha o tamanho e combine os sabores</small>' : ''}</h2>
          ${s.featured ? `<div class="featured-row">${s.items.map(featuredCard).join('')}</div>`
            : s.pizza ? `<div class="pizza-sizes-grid">${s.items.map(pizzaSizeCard).join('')}</div>`
            : `<div class="p-grid">${s.items.map(productCard).join('')}</div>`}
        </section>`).join('')}
    </div>
    <div id="search-results" class="hidden"></div>`
    : '<div class="empty" style="padding:70px 20px"><h3>Cardápio em construção</h3><p>Este restaurante ainda está montando o cardápio. Volte em breve!</p></div>'}
    <div style="height:90px"></div>
  `;

  bindEvents(sections);
  updateBagIndicators();
}

function bindEvents(sections) {
  let tabDragged = false;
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
    });
    window.addEventListener('mouseup', () => {
      if (!down) return;
      down = false;
      catTabs.classList.remove('dragging');
      setTimeout(() => { tabDragged = false; }, 0);
    });
    catTabs.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        catTabs.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    }, { passive: false });
  }

  root.addEventListener('click', (e) => {
    const card = e.target.closest('[data-id]');
    if (card) openProduct(Number(card.dataset.id));
    const pz = e.target.closest('[data-size-id]');
    if (pz) openPizzaBuilder(Number(pz.dataset.sizeId));
    const tab = e.target.closest('[data-target]');
    if (tab && !tabDragged) document.getElementById(tab.dataset.target)?.scrollIntoView({ behavior: 'smooth' });
  });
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
      res.innerHTML = `<section class="section"><h2>Resultados para "${esc(search.value.trim())}"</h2>
        ${found.length ? `<div class="p-grid">${found.map(productCard).join('')}</div>` : '<p class="muted">Nenhum item encontrado.</p>'}</section>`;
    });
  }

  const tabs = [...document.querySelectorAll('#cat-tabs a')];
  if (!tabs.length) return;
  const obs = new IntersectionObserver((entries) => {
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
// preço do sabor no tamanho, com a promoção (%) do sabor
const flavorPrice = (f, sizeId) => {
  const base = f?.prices?.[sizeId] || 0;
  return base && f.promo_pct > 0 ? Math.round(base * (100 - f.promo_pct) / 100) : base;
};
const pizzaExtras = () => data.restaurant.pizza_extras || [];
const FRACTIONS = { 1: '', 2: '½', 3: '⅓', 4: '¼', 5: '⅕', 6: '⅙' };

function calcPizzaPrice() {
  const sizeId = pzState.sizeId;
  const prices = pzState.flavors
    .map((fid) => flavorPrice(data.pizza.flavors.find((f) => f.id === fid), sizeId))
    .filter((v) => v > 0);
  if (!prices.length) return 0;
  const extras = pizzaExtras().filter((x) => pzState.extras.includes(x.name)).reduce((s, x) => s + x.price, 0);
  if (data.pizza.pricing === 'avg') return Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) + extras;
  return Math.max(...prices) + extras;
}

function openPizzaBuilder(sizeId) {
  const sizes = data.pizza.sizes;
  pzState.sizeId = sizeId || sizes[0].id;
  pzState.flavors = [];
  pzState.extras = [];
  pzState.qty = 1;
  pzState.note = '';
  renderPizzaBuilder();
  openModal('pizza-modal');
}

function renderPizzaBuilder() {
  const sizes = data.pizza.sizes;
  const size = sizes.find((s) => s.id === pzState.sizeId) || sizes[0];
  pzState.sizeId = size.id;

  // Remove sabores indisponíveis nesse tamanho ou que passem do limite ao trocar de tamanho
  pzState.flavors = pzState.flavors
    .filter((fid) => data.pizza.flavors.find((f) => f.id === fid)?.prices?.[size.id] > 0)
    .slice(0, size.max_flavors);

  const ruleText = data.pizza.pricing === 'avg' ? 'Preço pela média dos sabores' : 'Preço pelo sabor de maior valor';
  document.getElementById('pz-title').textContent = `Pizza ${size.name}`;
  document.getElementById('pz-subtitle').textContent = `${size.slices} fatias • até ${size.max_flavors} ${size.max_flavors === 1 ? 'sabor' : 'sabores'} • ${ruleText}`;

  const cats = [...new Set(data.pizza.flavors.map((f) => f.category || 'Tradicionais'))];
  const frac = FRACTIONS[pzState.flavors.length] || '';

  document.getElementById('pz-body').innerHTML = `
    <div class="pz-size-tabs">
      ${sizes.map((s) => `
        <button type="button" class="pz-tab ${s.id === size.id ? 'active' : ''}" data-pz-size="${s.id}">
          <strong>${esc(s.name)}</strong>
          <span>${s.slices} fatias • até ${s.max_flavors} ${s.max_flavors === 1 ? 'sabor' : 'sabores'}</span>
        </button>`).join('')}
    </div>
    <div class="pz-counter">
      <strong>Escolha de 1 até ${size.max_flavors} ${size.max_flavors === 1 ? 'sabor' : 'sabores'}</strong>
      <span class="pill ${pzState.flavors.length ? 'pill-open' : 'pill-closed'}">${pzState.flavors.length} / ${size.max_flavors}</span>
    </div>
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
            <div class="pz-f-price">${f.promo_pct > 0
              ? `<span class="price-promo">${money(flavorPrice(f, size.id))}</span><span class="price-old">${money(f.prices[size.id])}</span>`
              : money(f.prices[size.id])}</div>
            <div class="pz-check">${sel ? '✓' : ''}</div>
          </div>`;
      }).join('');
    }).join('')}
    ${pizzaExtras().length ? `
      <div class="pz-cat-title">Borda e adicionais <small>(opcional)</small></div>
      ${pizzaExtras().map((x) => `
        <label class="pz-extra">
          <input type="checkbox" data-pz-extra="${esc(x.name)}" ${pzState.extras.includes(x.name) ? 'checked' : ''} />
          <span>${esc(x.name)}</span>
          <b>${x.price ? `+ ${money(x.price)}` : 'grátis'}</b>
        </label>`).join('')}` : ''}
    <div style="margin-top:14px">
      <input type="text" class="pm-note" id="pz-note" maxlength="160" value="${esc(pzState.note)}" placeholder="Observação (ex.: borda sem cebola, bem assada)" />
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
  const details = selected.map((f) => `${frac ? frac + ' ' : ''}${f.name}`).join(' + ') + extras.map((n) => ` + ${n}`).join('');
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
  const unavailable = (it) => {
    const pm = String(it.key).match(/^prod-(\d+)$/);
    if (pm) return !data?.products.some((p) => p.id === Number(pm[1]));
    const zm = String(it.key).match(/^pizza-(\d+)-([\d-]+)$/);
    if (zm) {
      if (!data?.pizza?.enabled || !data.pizza.sizes.some((s) => s.id === Number(zm[1]))) return true;
      if (zm[2].split('-').some((id) => !data.pizza.flavors.some((f) => f.id === Number(id)))) return true;
      return (it.extras || []).some((n) => !pizzaExtras().some((x) => x.name === n));
    }
    return false;
  };
  const gone = data ? bag.items.filter(unavailable) : [];

  const cust = loadCustomer();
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
      <div class="field" style="margin-bottom:10px"><label>Seu nome *</label><input type="text" id="c-name" value="${esc(cust.name || '')}" placeholder="Como podemos te chamar?" /></div>
      <div class="field" style="margin-bottom:10px"><label>Seu WhatsApp *</label><input type="tel" id="c-phone" value="${esc(cust.phone || '')}" placeholder="(71) 99999-9999" inputmode="tel" autocomplete="tel" /></div>
      <div class="field ${deliveryMode === 'pickup' ? 'hidden' : ''}" style="margin-bottom:10px" id="c-addr-wrap">
        <label>Endereço de entrega *</label><input type="text" id="c-addr" value="${esc(cust.address || '')}" placeholder="Rua, número, bairro e complemento" />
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
        <label>Troco para quanto?</label><input type="text" id="c-change" placeholder="Ex.: R$ 100,00 (ou sem troco)" />
      </div>
      <div class="field" style="margin-bottom:0"><label>Observação do pedido</label><input type="text" id="c-note" placeholder="Interfone, ponto de referência…" /></div>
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
    <button type="button" class="btn btn-block" id="send-wa" style="margin-top:12px" ${missingMin || gone.length || (data && !data.restaurant.is_open) ? 'disabled' : ''}>Enviar pedido para a loja</button>
  `;
}

document.getElementById('bag-body').addEventListener('click', (e) => {
  const bAct = e.target.closest('[data-bact]');
  if (bAct) {
    const idx = Number(bAct.closest('.bag-item').dataset.idx);
    if (bAct.dataset.bact === 'inc') bag.items[idx].qty++;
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

document.getElementById('bag-foot').addEventListener('click', async (e) => {
  const btn = e.target.closest('#send-wa');
  if (!btn) return;
  const name = document.getElementById('c-name').value.trim();
  const cPhone = document.getElementById('c-phone').value.trim();
  const address = document.getElementById('c-addr').value.trim();
  const change = document.getElementById('c-change').value.trim();
  const orderNote = document.getElementById('c-note').value.trim();

  if (sending) return;
  if (!name) return toast('Informe seu nome para enviar o pedido.', 'error');
  const digits = cPhone.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  if (digits.length < 10 || digits.length > 11) return toast('Informe seu WhatsApp com DDD. Ex.: (71) 99999-9999', 'error');
  if (deliveryMode === 'delivery' && (address.length < 10 || !/\d/.test(address))) return toast('Informe o endereço completo: rua, número e bairro.', 'error');
  if (payMethod === 'Dinheiro' && change && !/sem/i.test(change)) {
    const c = Number(change.replace(/[^\d,.]/g, '').replace(/\.(?=\d{3})/g, '').replace(',', '.'));
    const sub0 = bag.items.reduce((s, it) => s + it.unitPrice * it.qty, 0) + (deliveryMode === 'delivery' ? bag.deliveryFee || 0 : 0);
    if (!c || c * 100 < sub0) return toast(`O troco precisa ser maior que o total (${money(sub0)}).`, 'error');
  }

  localStorage.setItem(CUSTOMER_KEY, JSON.stringify({ name, phone: cPhone, address }));

  sending = true;
  btn.disabled = true;
  btn.textContent = 'Enviando pedido…';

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
      },
    });
  } catch (err) {
    sending = false;
    btn.disabled = false;
    btn.textContent = 'Enviar pedido para a loja';
    return toast(err.message, 'error');
  }

  const sub = created.subtotal;
  const fee = created.delivery_fee;
  const total = created.total;
  const lines = [
    `*Pedido #${created.code} — ${bag.restaurantName}*`,
    '',
    ...created.items.map((it) => {
      let l = `• ${it.qty}x *${it.name}* — ${money(it.unitPrice * it.qty)}`;
      if (it.details) l += `\n   Sabores: ${it.details}`;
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

  const storePhone = (bag.phone || '').replace(/\D/g, '');
  const waUrl = storePhone ? `https://wa.me/${storePhone.length <= 11 ? `55${storePhone}` : storePhone}?text=${encodeURIComponent(lines.join('\n'))}` : '';

  bag.items = [];
  saveBag(bag);

  document.getElementById('bag-foot').classList.add('hidden');
  document.getElementById('bag-body').innerHTML = `
    <div class="empty" style="padding:36px 12px">
      <div class="pill pill-open" style="font-size:14px;padding:6px 14px;margin-bottom:14px">Pedido #${created.code} recebido!</div>
      <h3>Pedido enviado para o restaurante</h3>
      <p>A loja já recebeu seu pedido e vai confirmar com você pelo WhatsApp informado.</p>
      <p class="muted">Pagamento (${esc(payMethod)}) ${deliveryMode === 'pickup' ? 'na retirada' : 'na entrega'}, direto com a loja.</p>
      ${waUrl ? `<a class="btn btn-outline btn-block" href="${waUrl}" target="_blank" rel="noopener" style="margin-top:16px">Falar com a loja no WhatsApp (opcional)</a>` : ''}
      <button type="button" class="btn btn-outline btn-block" id="bag-done-close" style="margin-top:10px">Voltar ao cardápio</button>
    </div>`;
  document.getElementById('bag-done-close').onclick = closeBag;
  sending = false;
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
  .then((d) => { data = d; render(); })
  .catch(() => {
    root.innerHTML = '<div class="not-found"><h1>Loja não encontrada</h1><p class="muted">Confira o endereço ou veja outros restaurantes.</p><a class="btn" href="/">Ver restaurantes</a></div>';
  });
