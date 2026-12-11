// ============================================================================
// Página pública da loja (o que o cliente vê)
// ============================================================================
const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const slug = decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || '');
const root = document.getElementById('store');
let data = null;

const priceHtml = (p) => p.promo_price
  ? `<span class="price-promo">${money(p.promo_price)}</span><span class="price-old">${money(p.price)}</span>`
  : `<span>${money(p.price)}</span>`;
const promoPill = (p) => (p.promo_price ? `<span class="pill pill-promo">-${discountPct(p.price, p.promo_price)}%</span>` : '');
const bg = (url) => (url ? `style="background-image:url('${esc(url)}')"` : '');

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

function render() {
  const { restaurant: r, categories, products } = data;
  document.title = `${r.name} | ${BRAND.name}`;

  const featured = products.filter((p) => p.featured).slice(0, 4);
  const promos = products.filter((p) => p.promo_price);
  const sections = [];
  if (featured.length) sections.push({ id: 'destaques', name: 'Destaques', featured: true, items: featured });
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
          <span class="pill ${r.is_open ? 'pill-open' : 'pill-closed'}"><span class="dot"></span>${r.is_open ? 'Aberto agora' : 'Fechado'}</span>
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
    ${r.is_open ? '' : `<div class="closed-bar">${ICONS.clock}<div><b>Loja fechada no momento.</b> ${esc(r.status_text)}. Você pode ver o cardápio à vontade.</div></div>`}

    ${products.length ? `
    <nav class="cat-nav">
      <div class="cat-tabs" id="cat-tabs">${sections.map((s, i) => `<a data-target="${s.id}" class="${i === 0 ? 'active' : ''}">${esc(s.name)}</a>`).join('')}</div>
      <div class="menu-search">${ICONS.search}<input type="search" id="search" placeholder="Buscar no cardápio" /></div>
    </nav>
    <div id="sections">
      ${sections.map((s) => `
        <section class="section" id="${s.id}">
          <h2>${esc(s.name)} ${s.featured ? '<small>Os mais pedidos da casa</small>' : ''}</h2>
          ${s.featured ? `<div class="featured-row">${s.items.map(featuredCard).join('')}</div>`
                       : `<div class="p-grid">${s.items.map(productCard).join('')}</div>`}
        </section>`).join('')}
    </div>
    <div id="search-results" class="hidden"></div>`
    : '<div class="empty" style="padding:70px 20px"><h3>Cardápio em construção</h3><p>Este restaurante ainda está montando o cardápio. Volte em breve!</p></div>'}
    <div style="height:60px"></div>
  `;

  bindEvents(sections);
}

function bindEvents(sections) {
  root.addEventListener('click', (e) => {
    const card = e.target.closest('[data-id]');
    if (card) openProduct(Number(card.dataset.id));
    const tab = e.target.closest('[data-target]');
    if (tab) document.getElementById(tab.dataset.target)?.scrollIntoView({ behavior: 'smooth' });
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

  // aba ativa conforme rolagem
  const tabs = [...document.querySelectorAll('#cat-tabs a')];
  if (!tabs.length) return;
  const obs = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      tabs.forEach((t) => t.classList.toggle('active', t.dataset.target === en.target.id));
      const active = tabs.find((t) => t.dataset.target === en.target.id);
      active?.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
  }, { rootMargin: '-140px 0px -60% 0px' });
  sections.forEach((s) => obs.observe(document.getElementById(s.id)));
}

function openProduct(id) {
  const p = data.products.find((x) => x.id === id);
  const r = data.restaurant;
  if (!p) return;
  const phone = (r.phone || '').replace(/\D/g, '');
  const waText = encodeURIComponent(`Olá! Vi no ${BRAND.name} e gostaria de pedir: ${p.name} (${money(p.promo_price || p.price)})`);
  const cta = r.is_open
    ? (phone
      ? `<a class="btn btn-block" target="_blank" rel="noopener" href="https://wa.me/${phone.length <= 11 ? '55' + phone : phone}?text=${waText}">Pedir pelo WhatsApp</a>`
      : `<button class="btn btn-block" disabled>Adicionar • ${money(p.promo_price || p.price)}</button><p class="note">Pedidos online em breve.</p>`)
    : `<button class="btn btn-block" disabled>Loja fechada</button><p class="note">${esc(r.status_text)}</p>`;

  document.getElementById('pmodal').innerHTML = `
    <div class="pm-image" ${bg(p.image)}>${p.image ? '' : ICONS.image}</div>
    <div class="pm-info">
      ${p.featured || p.promo_price ? `<div class="p-tags">${p.featured ? '<span class="pill pill-featured">⭐ Destaque</span>' : ''}${promoPill(p)}</div>` : ''}
      <h2>${esc(p.name)}</h2>
      ${p.description ? `<p>${esc(p.description)}</p>` : ''}
      <div class="pm-price">${priceHtml(p)}</div>
      ${p.serves > 1 ? `<p class="muted" style="margin:8px 0 0">Serve ${p.serves} pessoas</p>` : ''}
      <div class="pm-cta">${cta}</div>
    </div>`;
  openModal('product-modal');
}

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
