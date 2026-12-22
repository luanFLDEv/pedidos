// ============================================================================
// Painel do restaurante
// ============================================================================
const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // exibe de segunda a domingo

const state = { me: null, categories: [], products: [], pizzaSizes: [], pizzaFlavors: [], orders: [], soundOn: localStorage.getItem('painel_som') !== 'off', openOrder: null, filter: 'all', search: '' };
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

// ---------------------------------------------------------------- imagens
// Redimensiona no navegador antes de enviar: upload rápido e imagens leves na loja.
function compressImage(file, maxSize = 1200, quality = 0.85) {
  return new Promise((resolve) => {
    if (!file.type.startsWith('image/') || file.type === 'image/gif') return resolve(file);
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => resolve(blob && blob.size < file.size ? new File([blob], 'img.webp', { type: 'image/webp' }) : file), 'image/webp', quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}

// ---------------------------------------------------------------- navegação
const TITLES = { pedidos: 'Pedidos', cardapio: 'Cardápio', pizzas: 'Pizzas', perfil: 'Perfil da loja', horarios: 'Horários', conta: 'Conta' };
function showTab(tab) {
  if (!TITLES[tab]) tab = 'pedidos';
  $$('.tab').forEach((t) => t.classList.toggle('hidden', t.id !== `tab-${tab}`));
  $$('.side-nav a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
  $('#page-title').textContent = TITLES[tab];
  history.replaceState(null, '', `#${tab}`);
  closeSidebar();
  window.scrollTo(0, 0);
}
$$('.side-nav a').forEach((a) => a.addEventListener('click', () => showTab(a.dataset.tab)));
window.addEventListener('hashchange', () => showTab(location.hash.slice(1)));
const closeSidebar = () => { $('#sidebar').classList.remove('open'); $('#sidebar-backdrop').classList.remove('open'); };
$('#open-sidebar').addEventListener('click', () => { $('#sidebar').classList.add('open'); $('#sidebar-backdrop').classList.add('open'); });
$('#sidebar-backdrop').addEventListener('click', closeSidebar);

$('#logout').addEventListener('click', async () => {
  await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
  location.href = '/entrar';
});

// ---------------------------------------------------------------- carregamento
// Aviso fixo quando é o restaurante de demonstração
function renderDemoBanner() {
  if (!state.me?.demo || document.getElementById('demo-banner')) return;
  const bar = document.createElement('div');
  bar.id = 'demo-banner';
  bar.className = 'demo-banner';
  bar.innerHTML = `<span><b>Modo demonstração.</b> Fique à vontade para testar: fotos, exclusões e senha estão travadas.
    Para ver um pedido chegando, faça um na <a href="/loja/${encodeURIComponent(state.me.slug)}" target="_blank" rel="noopener">página da loja</a>.</span>
    <a class="btn" href="/entrar?modo=cadastro" id="demo-signup">Cadastrar meu restaurante</a>`;
  document.querySelector('.topbar').after(bar);
  bar.querySelector('#demo-signup').addEventListener('click', async (e) => {
    e.preventDefault();
    try { await api('/api/auth/logout', { method: 'POST' }); } catch {}
    location.href = '/entrar?modo=cadastro';
  });
}

// O que falta para a loja aparecer e vender (some quando estiver tudo certo)
function renderSetup() {
  const me = state.me;
  if (!me || me.demo) return;
  const hasFlavor = me.pizza_enabled && state.pizzaFlavors.some((f) => f.available);
  const todo = [
    String(me.phone || '').replace(/\D/g, '').length < 10 && ['perfil', 'Cadastre o WhatsApp da loja'],
    !state.products.some((p) => p.available) && !hasFlavor && ['cardapio', 'Adicione um produto ao cardápio'],
    !Object.values(me.hours || {}).some((h) => h.open) && ['horarios', 'Defina os dias e horários em que você abre'],
  ].filter(Boolean);
  const bar = $('#setup-bar');
  bar.classList.toggle('hidden', !todo.length);
  bar.innerHTML = `<b>Falta pouco para sua loja receber pedidos:</b> ${todo.map(([tab, t]) => `<a href="#${tab}">${t}</a>`).join('')}`;
}

async function init() {
  try {
    const [me, categories, products, pizzaSizes, pizzaFlavors, orders] = await Promise.all([
      api('/api/me'),
      api('/api/categories'),
      api('/api/products'),
      api('/api/pizza/sizes'),
      api('/api/pizza/flavors'),
      api('/api/orders'),
    ]);
    Object.assign(state, { me, categories, products, pizzaSizes, pizzaFlavors, orders });
  } catch (e) {
    if (e.status === 401) return (location.href = '/entrar');
    return toast(e.message, 'error');
  }
  renderHeader();
  renderDemoBanner();
  renderOrders();
  renderSoundBtn();
  connectOrderStream();
  renderMenu();
  renderPizzas();
  fillProfile();
  renderHours();
  $('#acc-email').value = state.me.email;
  showTab(location.hash.slice(1));
}

// ---------------------------------------------------------------- cabeçalho / status
function renderHeader() {
  const me = state.me;
  $('#side-name').textContent = me.name;
  const st = $('#side-status');
  st.className = `pill ${me.is_open ? 'pill-open' : 'pill-closed'}`;
  st.innerHTML = `<span class="dot"></span>${esc(me.is_open ? 'Aberto agora' : me.status_text)}`;
  const av = $('#side-avatar');
  av.style.backgroundImage = me.logo ? `url('${me.logo}')` : '';
  av.textContent = me.logo ? '' : me.name.charAt(0).toUpperCase();
  $('#view-store').href = `/loja/${me.slug}`;
  $('#store-toggle').checked = !me.paused;
  $('#toggle-label').textContent = me.paused ? 'Loja pausada' : 'Recebendo pedidos';
  renderPreview();
  renderSetup();
}

$('#store-toggle').addEventListener('change', async (e) => {
  try {
    state.me = await api('/api/me', { method: 'PUT', body: { paused: !e.target.checked } });
    renderHeader();
    toast(state.me.paused ? 'Loja pausada — ela aparece como fechada na vitrine.' : 'Loja ativa! Seguindo seus horários.');
  } catch (err) { e.target.checked = !e.target.checked; toast(err.message, 'error'); }
});

// ---------------------------------------------------------------- cardápio
function matchesFilter(p) {
  if (state.filter === 'featured' && !p.featured) return false;
  if (state.filter === 'promo' && !p.promo_price) return false;
  if (state.filter === 'off' && p.available) return false;
  if (state.search) {
    const q = state.search.toLowerCase();
    if (!p.name.toLowerCase().includes(q) && !(p.description || '').toLowerCase().includes(q)) return false;
  }
  return true;
}

function productRow(p) {
  const priceHtml = p.promo_price
    ? `<span class="price-old">${money(p.price)}</span><span class="price-promo">${money(p.promo_price)}</span>`
    : money(p.price);
  return `
    <div class="prod-row ${p.available ? '' : 'off'}" data-id="${p.id}">
      <div class="prod-thumb" data-act="edit" style="${p.image ? `background-image:url('${esc(p.image)}')` : ''}">${p.image ? '' : ICONS.image}</div>
      <div class="prod-info" data-act="edit">
        <h4>${esc(p.name)}
          ${p.featured ? '<span class="pill pill-featured">Destaque</span>' : ''}
          ${p.promo_price ? `<span class="pill pill-promo">-${discountPct(p.price, p.promo_price)}%</span>` : ''}
          ${p.available ? '' : '<span class="pill pill-off">Pausado</span>'}
        </h4>
        <p>${esc(p.description) || '<i>Sem descrição</i>'}</p>
      </div>
      <div class="prod-price">${priceHtml}</div>
      <div class="prod-actions">
        <button class="icon-btn star-btn ${p.featured ? 'on' : ''}" data-act="feature" title="${p.featured ? 'Remover dos destaques' : 'Colocar em destaque'}">${p.featured ? ICONS.star : ICONS.starO}</button>
        <label class="switch" title="Disponível"><input type="checkbox" data-act="toggle" ${p.available ? 'checked' : ''} /><span class="slider"></span></label>
        <button class="icon-btn" data-act="edit" title="Editar">${ICONS.edit}</button>
      </div>
    </div>`;
}

function renderMenu() {
  const { products, categories } = state;
  renderSetup();
  $('#st-products').textContent = products.length;
  $('#st-featured').textContent = products.filter((p) => p.featured).length;
  $('#st-promo').textContent = products.filter((p) => p.promo_price).length;
  $('#st-off').textContent = products.filter((p) => !p.available).length;

  const list = $('#menu-list');
  if (!categories.length && !products.length) {
    list.innerHTML = `<div class="empty-menu">${ICONS.menu.replace('<svg', '<svg width="48" height="48" style="color:#ccc"')}
      <h3>Seu cardápio está vazio</h3><p>Comece criando uma categoria e adicionando seus produtos.</p>
      <button class="btn" onclick="openCategoryModal()">Criar primeira categoria</button></div>`;
    return;
  }

  const filtering = state.filter !== 'all' || state.search;
  const groups = categories.map((c) => ({ ...c, items: products.filter((p) => p.category_id === c.id) }));
  const orphans = products.filter((p) => !categories.some((c) => c.id === p.category_id));
  if (orphans.length) groups.push({ id: null, name: 'Sem categoria', items: orphans });

  let html = '';
  let shown = 0;
  for (const g of groups) {
    const items = g.items.filter(matchesFilter);
    if (filtering && !items.length) continue;
    shown += items.length;
    html += `
      <div class="cat-block" data-cat="${g.id ?? ''}">
        <div class="cat-head">
          <h3>${esc(g.name)}</h3><span class="count">${g.items.length} ${g.items.length === 1 ? 'item' : 'itens'}</span>
          ${g.id ? `
            <button class="btn btn-sm btn-ghost" data-cact="add">${ICONS.plus.replace('<svg', '<svg width="15" height="15"')} Produto</button>
            <button class="icon-btn" data-cact="up" title="Subir">▲</button>
            <button class="icon-btn" data-cact="down" title="Descer">▼</button>
            <button class="icon-btn" data-cact="rename" title="Renomear">${ICONS.edit}</button>
            <button class="icon-btn" data-cact="delete" title="Excluir categoria">${ICONS.trash}</button>` : ''}
        </div>
        ${items.length ? items.map(productRow).join('') : `<div class="cat-empty">Nenhum produto nesta categoria. <a data-cact="add">Adicionar produto</a></div>`}
      </div>`;
  }
  if (filtering && !shown) html = '<div class="empty-menu"><h3>Nada encontrado</h3><p>Tente outra busca ou filtro.</p></div>';
  list.innerHTML = html;
}

$('#menu-search').addEventListener('input', (e) => { state.search = e.target.value.trim(); renderMenu(); });
$$('#menu-filters .chip').forEach((c) => c.addEventListener('click', () => {
  $$('#menu-filters .chip').forEach((x) => x.classList.remove('active'));
  c.classList.add('active');
  state.filter = c.dataset.filter;
  renderMenu();
}));

// ações dos produtos/categorias (delegação de eventos)
$('#menu-list').addEventListener('click', async (e) => {
  const pAct = e.target.closest('[data-act]');
  const cAct = e.target.closest('[data-cact]');
  if (pAct) {
    const id = Number(pAct.closest('.prod-row').dataset.id);
    const p = state.products.find((x) => x.id === id);
    if (pAct.dataset.act === 'edit') openProductModal(p);
    if (pAct.dataset.act === 'feature') quickUpdate(p, { featured: !p.featured }, p.featured ? 'Removido dos destaques' : '⭐ Produto em destaque!');
  }
  if (cAct) {
    const catId = Number(cAct.closest('.cat-block').dataset.cat) || null;
    const cat = state.categories.find((c) => c.id === catId);
    const act = cAct.dataset.cact;
    if (act === 'add') openProductModal(null, catId);
    if (act === 'rename') openCategoryModal(cat);
    if (act === 'delete') deleteCategory(cat);
    if (act === 'up' || act === 'down') moveCategory(cat, act === 'up' ? -1 : 1);
  }
});
$('#menu-list').addEventListener('change', (e) => {
  if (e.target.dataset.act !== 'toggle') return;
  const p = state.products.find((x) => x.id === Number(e.target.closest('.prod-row').dataset.id));
  quickUpdate(p, { available: e.target.checked }, e.target.checked ? 'Produto disponível' : 'Produto pausado');
});

async function quickUpdate(p, body, msg) {
  try {
    const updated = await api(`/api/products/${p.id}`, { method: 'PUT', body });
    state.products = state.products.map((x) => (x.id === p.id ? updated : x));
    renderMenu();
    toast(msg);
  } catch (e) { toast(e.message, 'error'); renderMenu(); }
}

// ---------------------------------------------------------------- categorias
let editingCategory = null;
function openCategoryModal(cat = null) {
  editingCategory = cat;
  $('#cm-title').textContent = cat ? 'Renomear categoria' : 'Nova categoria';
  $('#category-form').name.value = cat ? cat.name : '';
  openModal('category-modal');
  setTimeout(() => $('#category-form').name.focus(), 50);
}
window.openCategoryModal = openCategoryModal;
$('#new-category').addEventListener('click', () => openCategoryModal());

$('#category-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = e.target.name.value.trim();
  try {
    if (editingCategory) {
      await api(`/api/categories/${editingCategory.id}`, { method: 'PUT', body: { name } });
      editingCategory.name = name;
    } else {
      state.categories.push(await api('/api/categories', { method: 'POST', body: { name } }));
    }
    closeModal('category-modal');
    renderMenu();
    toast('Categoria salva');
  } catch (err) { toast(err.message, 'error'); }
});

async function deleteCategory(cat) {
  const n = state.products.filter((p) => p.category_id === cat.id).length;
  const msg = n ? `Excluir "${cat.name}"? Os ${n} produto(s) dela ficarão em "Sem categoria".` : `Excluir a categoria "${cat.name}"?`;
  if (!confirm(msg)) return;
  try {
    await api(`/api/categories/${cat.id}`, { method: 'DELETE' });
    state.categories = state.categories.filter((c) => c.id !== cat.id);
    state.products.forEach((p) => { if (p.category_id === cat.id) p.category_id = null; });
    renderMenu();
    toast('Categoria excluída');
  } catch (e) { toast(e.message, 'error'); }
}

async function moveCategory(cat, dir) {
  const i = state.categories.indexOf(cat);
  const j = i + dir;
  if (j < 0 || j >= state.categories.length) return;
  [state.categories[i], state.categories[j]] = [state.categories[j], state.categories[i]];
  renderMenu();
  await api('/api/categories/reorder', { method: 'POST', body: { ids: state.categories.map((c) => c.id) } }).catch((e) => toast(e.message, 'error'));
}

// ---------------------------------------------------------------- modal de produto
const pForm = $('#product-form');
let editingProduct = null;
let pendingImage = null;   // File novo
let removeImage = false;

$$('.money').forEach(moneyMask);

function setPhotoPreview(src) {
  $('#pm-img').classList.toggle('hidden', !src);
  $('#photo-empty').classList.toggle('hidden', !!src);
  $('#photo-actions').classList.toggle('hidden', !src);
  if (src) $('#pm-img').src = src;
}

function openProductModal(p = null, categoryId = null) {
  editingProduct = p;
  pendingImage = null;
  removeImage = false;
  pForm.reset();
  $('#pm-title').textContent = p ? 'Editar produto' : 'Novo produto';
  $('#pm-delete').classList.toggle('hidden', !p);
  $('#pm-category').innerHTML = '<option value="">Sem categoria</option>' +
    state.categories.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');

  pForm.name.value = p?.name || '';
  pForm.description.value = p?.description || '';
  pForm.category_id.value = p ? (p.category_id ?? '') : (categoryId ?? state.categories[0]?.id ?? '');
  pForm.serves.value = p?.serves || 1;
  pForm.price.value = centsToInput(p?.price);
  pForm.promo_price.value = centsToInput(p?.promo_price);
  pForm.featured.checked = !!p?.featured;
  pForm.available.checked = p ? p.available : true;
  setPhotoPreview(p?.image || null);
  updateDiscount();
  openModal('product-modal');
  setTimeout(() => pForm.name.focus(), 50);
}
$('#new-product').addEventListener('click', () => openProductModal());

const parseMoney = (v) => Math.round(Number(String(v).replace(/\./g, '').replace(',', '.')) * 100) || 0;
function updateDiscount() {
  const price = parseMoney(pForm.price.value);
  const promo = parseMoney(pForm.promo_price.value);
  const el = $('#pm-discount');
  if (promo && price && promo < price) { el.textContent = `🔥 ${discountPct(price, promo)}% de desconto`; el.style.color = 'var(--green)'; }
  else if (promo && promo >= price) { el.textContent = 'Deve ser menor que o preço'; el.style.color = 'var(--brand)'; }
  else el.textContent = '';
}
pForm.price.addEventListener('input', updateDiscount);
pForm.promo_price.addEventListener('input', updateDiscount);

// foto: clique, troca, arrastar e soltar
const drop = $('#photo-drop');
drop.addEventListener('click', () => $('#pm-file').click());
$('#pm-change').addEventListener('click', () => $('#pm-file').click());
$('#pm-remove').addEventListener('click', () => { pendingImage = null; removeImage = true; setPhotoPreview(null); });
$('#pm-file').addEventListener('change', (e) => { if (e.target.files[0]) pickImage(e.target.files[0]); e.target.value = ''; });
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('drag'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('drag'); }));
drop.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f) pickImage(f); });

async function pickImage(file) {
  if (!file.type.startsWith('image/')) return toast('Escolha um arquivo de imagem.', 'error');
  pendingImage = await compressImage(file, 1200);
  removeImage = false;
  setPhotoPreview(URL.createObjectURL(pendingImage));
}

pForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#pm-save');
  const fd = new FormData();
  fd.append('name', pForm.name.value);
  fd.append('description', pForm.description.value);
  fd.append('category_id', pForm.category_id.value);
  fd.append('serves', pForm.serves.value);
  fd.append('price', pForm.price.value);
  fd.append('promo_price', pForm.promo_price.value);
  fd.append('featured', pForm.featured.checked ? '1' : '0');
  fd.append('available', pForm.available.checked ? '1' : '0');
  if (pendingImage) fd.append('image', pendingImage);
  if (removeImage) fd.append('remove_image', '1');

  btn.disabled = true;
  btn.textContent = 'Salvando…';
  try {
    if (editingProduct) {
      const updated = await api(`/api/products/${editingProduct.id}`, { method: 'PUT', form: fd });
      state.products = state.products.map((x) => (x.id === updated.id ? updated : x));
    } else {
      state.products.push(await api('/api/products', { method: 'POST', form: fd }));
    }
    closeModal('product-modal');
    renderMenu();
    toast(editingProduct ? 'Produto atualizado' : 'Produto adicionado ao cardápio!');
  } catch (err) { toast(err.message, 'error'); }
  btn.disabled = false;
  btn.textContent = 'Salvar produto';
});

$('#pm-delete').addEventListener('click', async () => {
  if (!editingProduct || !confirm(`Excluir "${editingProduct.name}" do cardápio?`)) return;
  try {
    await api(`/api/products/${editingProduct.id}`, { method: 'DELETE' });
    state.products = state.products.filter((p) => p.id !== editingProduct.id);
    closeModal('product-modal');
    renderMenu();
    toast('Produto excluído');
  } catch (e) { toast(e.message, 'error'); }
});

// ---------------------------------------------------------------- perfil
const prof = $('#profile-form');
// ---------------------------------------------------------------- divulgar: link, QR Code e story "Aberto agora"
const storeUrl = () => `${location.origin}/loja/${encodeURIComponent(state.me.slug)}`;
let qrLib = null;
function loadQrLib() {
  if (qrLib) return qrLib;
  qrLib = new Promise((ok, fail) => {
    const sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js';
    sc.onload = () => ok(window.qrcode);
    sc.onerror = fail;
    document.head.appendChild(sc);
  });
  return qrLib;
}
async function drawQr(ctx, text, x, y, size) {
  const qrcode = await loadQrLib();
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const cell = size / (n + 8);
  ctx.fillStyle = '#fff';
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = '#111';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (qr.isDark(r, c)) ctx.fillRect(x + (c + 4) * cell, y + (r + 4) * cell, Math.ceil(cell), Math.ceil(cell));
  }
}
function loadImg(src) {
  return new Promise((ok) => {
    if (!src) return ok(null);
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => ok(im);
    im.onerror = () => ok(null);
    im.src = src;
  });
}
function wrapText(ctx, text, x, y, maxW, lineH, maxLines = 2) {
  const words = String(text).split(' ');
  let line = '', lines = 0;
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > maxW && line) {
      ctx.fillText(line, x, y); y += lineH; line = w;
      if (++lines >= maxLines - 1) { line = words.slice(words.indexOf(w)).join(' '); break; }
    } else line = t;
  }
  while (ctx.measureText(line).width > maxW && line.length > 3) line = line.slice(0, -2);
  ctx.fillText(line, x, y);
  return y;
}
async function renderStory() {
  const me = state.me;
  const cv = document.getElementById('story-canvas');
  const ctx = cv.getContext('2d');
  const W = 1080, H = 1920;
  const brand = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() || '#ea1d2c';
  ctx.fillStyle = brand; ctx.fillRect(0, 0, W, H);
  const banner = await loadImg(me.banner);
  if (banner) {
    const h = 760, r = Math.max(W / banner.width, h / banner.height);
    ctx.drawImage(banner, (W - banner.width * r) / 2, (h - banner.height * r) / 2, banner.width * r, banner.height * r);
    const g = ctx.createLinearGradient(0, 300, 0, 780); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, brand);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 780);
  }
  // logo
  const logo = await loadImg(me.logo);
  ctx.save(); ctx.beginPath(); ctx.arc(W / 2, 760, 130, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.clip();
  if (logo) { const r = Math.max(260 / logo.width, 260 / logo.height); ctx.drawImage(logo, W / 2 - logo.width * r / 2, 760 - logo.height * r / 2, logo.width * r, logo.height * r); }
  else { ctx.fillStyle = brand; ctx.font = '800 130px Inter, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(me.name.charAt(0).toUpperCase(), W / 2, 768); }
  ctx.restore();
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff';
  ctx.font = '800 76px Inter, sans-serif';
  const yEnd = wrapText(ctx, me.name, W / 2, 1000, 940, 86);
  // selo
  const until = me.status_text.startsWith('Aberto até') ? me.status_text.replace('Aberto', 'abertos')
    : me.status_text === 'Aberto 24 horas' ? 'abertos 24 horas' : 'abertos';
  ctx.font = '800 64px Inter, sans-serif';
  // fechada agora: o story vira "abre às ..." em vez de mentir que está aberto
  const label = me.is_open ? '🟢 ABERTO AGORA' : `🕐 ${me.status_text.toUpperCase()}`;
  const bw = ctx.measureText(label).width + 90;
  ctx.fillStyle = '#fff'; roundRect(ctx, W / 2 - bw / 2, yEnd + 60, bw, 120, 60); ctx.fill();
  ctx.fillStyle = me.is_open ? '#0f7a40' : '#a35a00'; ctx.fillText(label, W / 2, yEnd + 143);
  ctx.fillStyle = '#fff'; ctx.font = '600 46px Inter, sans-serif';
  ctx.fillText(me.is_open ? `Estamos ${until}. Peça já!` : 'Já separa o pedido e confere o cardápio', W / 2, yEnd + 260);
  // QR + link
  const qrSize = 380, qy = H - 640;
  ctx.fillStyle = '#fff'; roundRect(ctx, W / 2 - qrSize / 2 - 20, qy - 20, qrSize + 40, qrSize + 40, 28); ctx.fill();
  try { await drawQr(ctx, storeUrl(), W / 2 - qrSize / 2, qy, qrSize); } catch {}
  ctx.fillStyle = '#fff'; ctx.font = '600 40px Inter, sans-serif';
  ctx.fillText(storeUrl().replace(/^https?:\/\//, ''), W / 2, qy + qrSize + 100);
  ctx.font = '700 38px Inter, sans-serif'; ctx.globalAlpha = .85;
  ctx.fillText(`${BRAND.name}`, W / 2, H - 70); ctx.globalAlpha = 1;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function downloadCanvas(cv, name) {
  try {
    const a = document.createElement('a');
    a.download = name; a.href = cv.toDataURL('image/png'); a.click();
  } catch { toast('Não consegui gerar a imagem. Tente trocar o banner e de novo.', 'error'); }
}
function fillShare() {
  const url = storeUrl();
  $('#share-url').value = url;
  $('#share-open').href = url;
  $('#share-wa').href = `https://wa.me/?text=${encodeURIComponent(`Estamos abertos! Veja o cardápio e peça: ${url}`)}`;
  renderStory();
}
$('#share-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#share-url').value); toast('Link copiado!'); }
  catch { $('#share-url').select(); document.execCommand('copy'); toast('Link copiado!'); }
});
$('#qr-download').addEventListener('click', async () => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1000;
  const ctx = cv.getContext('2d');
  try { await drawQr(ctx, storeUrl(), 0, 0, 1000); downloadCanvas(cv, `qrcode-${state.me.slug}.png`); }
  catch { toast('Não consegui carregar o gerador de QR Code. Verifique a internet.', 'error'); }
});
$('#story-download').addEventListener('click', async () => {
  await renderStory();
  downloadCanvas(document.getElementById('story-canvas'), `aberto-agora-${state.me.slug}.png`);
});

function fillProfile() {
  const me = state.me;
  fillShare();
  prof.name.value = me.name;
  prof.category.value = me.category || 'Lanches';
  prof.description.value = me.description || '';
  prof.slug.value = me.slug;
  prof.phone.value = me.phone || '';
  prof.address.value = me.address || '';
  prof.delivery_fee.value = centsToInput(me.delivery_fee);
  prof.min_order.value = centsToInput(me.min_order);
  prof.delivery_time.value = me.delivery_time || '';
  $('#slug-prefix').textContent = `${location.host}/loja/`;
  $('#desc-count').textContent = prof.description.value.length;
}
prof.description.addEventListener('input', () => ($('#desc-count').textContent = prof.description.value.length));

function renderPreview() {
  const me = state.me;
  const banner = $('#banner-box');
  banner.style.backgroundImage = me.banner ? `url('${me.banner}')` : '';
  $('#banner-empty').classList.toggle('hidden', !!me.banner);
  $('#banner-del').classList.toggle('hidden', !me.banner);
  const logo = $('#logo-box');
  logo.style.backgroundImage = me.logo ? `url('${me.logo}')` : '';
  $('#logo-initial').textContent = me.logo ? '' : me.name.charAt(0).toUpperCase();
  $('#pv-name').textContent = me.name;
  const fee = me.delivery_fee ? money(me.delivery_fee) : 'Grátis';
  $('#pv-meta').textContent = `${me.category} • ${me.delivery_time || '–'} min • Entrega ${fee}`;
}

prof.addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(prof));
  try {
    state.me = await api('/api/me', { method: 'PUT', body });
    fillProfile();
    renderHeader();
    toast('Perfil salvo!');
  } catch (err) { toast(err.message, 'error'); }
});

async function uploadStoreImage(kind, file) {
  const img = await compressImage(file, kind === 'banner' ? 1800 : 500, 0.88);
  const fd = new FormData();
  fd.append('image', img);
  try {
    const { url } = await api(`/api/me/${kind}`, { method: 'POST', form: fd });
    state.me[kind] = url;
    renderHeader();
    toast(kind === 'logo' ? 'Foto de perfil atualizada' : 'Banner atualizado');
  } catch (e) { toast(e.message, 'error'); }
}
$('#logo-box').addEventListener('click', (e) => { if (e.target.id !== 'logo-input') $('#logo-input').click(); });
$('#banner-btn').addEventListener('click', () => $('#banner-input').click());
$('#logo-input').addEventListener('change', (e) => { if (e.target.files[0]) uploadStoreImage('logo', e.target.files[0]); e.target.value = ''; });
$('#banner-input').addEventListener('change', (e) => { if (e.target.files[0]) uploadStoreImage('banner', e.target.files[0]); e.target.value = ''; });
$('#banner-del').addEventListener('click', async () => {
  await api('/api/me/banner', { method: 'DELETE' });
  state.me.banner = null;
  renderHeader();
});

// ---------------------------------------------------------------- horários
function renderHours() {
  const h = state.me.hours || {};
  $('#hours-list').innerHTML = DAY_ORDER.map((d) => {
    const x = h[d] || { open: false, from: '18:00', to: '23:00' };
    return `
      <div class="hour-row" data-day="${d}">
        <span class="day">${DAY_NAMES[d]}</span>
        <label class="switch"><input type="checkbox" class="h-open" ${x.open ? 'checked' : ''} /><span class="slider"></span></label>
        <div class="hour-times">
          <input type="time" class="h-from" value="${x.from}" ${x.open ? '' : 'hidden'} />
          <span ${x.open ? '' : 'hidden'}>até</span>
          <input type="time" class="h-to" value="${x.to}" ${x.open ? '' : 'hidden'} />
          <span class="closed" ${x.open ? 'hidden' : ''}>Fechado</span>
          <span class="overnight" ${x.open && x.to <= x.from ? '' : 'hidden'}>termina no dia seguinte</span>
        </div>
      </div>`;
  }).join('');
}
$('#hours-list').addEventListener('input', (e) => {
  const row = e.target.closest('.hour-row');
  const open = $('.h-open', row).checked;
  const from = $('.h-from', row).value;
  const to = $('.h-to', row).value;
  const t = $('.hour-times', row);
  [...t.children].forEach((el) => {
    if (el.classList.contains('closed')) el.hidden = open;
    else if (el.classList.contains('overnight')) el.hidden = !(open && to <= from);
    else el.hidden = !open;
  });
});
$('#hours-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const hours = {};
  $$('.hour-row').forEach((row) => {
    hours[row.dataset.day] = { open: $('.h-open', row).checked, from: $('.h-from', row).value, to: $('.h-to', row).value };
  });
  try {
    state.me = await api('/api/me', { method: 'PUT', body: { hours } });
    renderHeader();
    toast('Horários salvos!');
  } catch (err) { toast(err.message, 'error'); }
});

// ---------------------------------------------------------------- conta
$('#password-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/api/auth/password', { method: 'PUT', body: Object.fromEntries(new FormData(e.target)) });
    e.target.reset();
    toast('Senha alterada!');
  } catch (err) { toast(err.message, 'error'); }
});

// ---------------------------------------------------------------- pizzas
// ---------------------------------------------------------------- bordas e adicionais da pizza
let extrasDraft = null;
function renderExtras() {
  if (!extrasDraft) extrasDraft = (state.me.pizza_extras || []).map((x) => ({ name: x.name, price: centsToInput(x.price), type: x.type }));
  $('#extras-list').innerHTML = extrasDraft.length ? extrasDraft.map((x, i) => `
    <div class="extra-row" data-xi="${i}">
      <select class="x-type" aria-label="Tipo"><option value="borda" ${x.type === 'borda' ? 'selected' : ''}>Borda</option><option value="adicional" ${x.type === 'borda' ? '' : 'selected'}>Adicional</option></select>
      <input type="text" class="x-name" maxlength="60" value="${esc(x.name)}" placeholder="Ex.: Borda de catupiry" />
      <div class="input-prefix"><span>+ R$</span><input type="text" inputmode="numeric" class="money x-price" value="${esc(x.price)}" placeholder="0,00" /></div>
      <button class="icon-btn" type="button" data-xdel title="Remover">${ICONS.trash}</button>
    </div>`).join('') : '<p class="muted" style="margin:0">Nenhuma borda ou adicional ainda.</p>';
  $$('.x-price').forEach(moneyMask);
}
function readExtras() {
  extrasDraft = $$('.extra-row').map((row) => ({ name: $('.x-name', row).value, price: $('.x-price', row).value, type: $('.x-type', row).value }));
}
$('#new-extra').addEventListener('click', () => { readExtras(); extrasDraft.push({ name: '', price: '', type: 'borda' }); renderExtras(); $$('.x-name').at(-1)?.focus(); });
$('#extras-list').addEventListener('click', (e) => {
  if (!e.target.closest('[data-xdel]')) return;
  readExtras();
  extrasDraft.splice(Number(e.target.closest('.extra-row').dataset.xi), 1);
  renderExtras();
});
$('#save-extras').addEventListener('click', async () => {
  readExtras();
  try {
    state.me = await api('/api/me', { method: 'PUT', body: { pizza_extras: extrasDraft.filter((x) => x.name.trim()) } });
    extrasDraft = null;
    renderExtras();
    toast('Bordas e adicionais salvos!');
  } catch (err) { toast(err.message, 'error'); }
});

function renderPizzas() {
  renderSetup();
  renderExtras();
  $('#pizza-enabled').checked = !!state.me.pizza_enabled;

  const sl = $('#sizes-list');
  if (!state.pizzaSizes.length) {
    sl.innerHTML = `<p class="muted" style="margin:0 0 10px">Nenhum tamanho cadastrado.</p>
      <button type="button" class="btn btn-sm btn-outline" data-sact="defaults">Criar Pequena, Média, Grande e Família</button>`;
  } else {
    sl.innerHTML = state.pizzaSizes.map((s) => `
      <div class="size-row" data-sid="${s.id}">
        <div>
          <strong>${esc(s.name)}</strong>
          <span>${s.slices} fatias • até ${s.max_flavors} ${s.max_flavors === 1 ? 'sabor' : 'sabores'}</span>
        </div>
        <button class="icon-btn" data-sact="edit" title="Editar">${ICONS.edit}</button>
        <button class="icon-btn" data-sact="delete" title="Excluir">${ICONS.trash}</button>
      </div>`).join('');
  }

  const fl = $('#flavors-list');
  if (!state.pizzaFlavors.length) {
    fl.innerHTML = '<p class="muted" style="margin:0">Nenhum sabor cadastrado ainda.</p>';
  } else {
    fl.innerHTML = state.pizzaFlavors.map((f) => {
      const priceTags = state.pizzaSizes
        .filter((s) => f.prices?.[s.id])
        .map((s) => `${esc(s.name)}: ${f.promo_prices?.[s.id] ? `<s>${money(f.prices[s.id])}</s> <b class="price-promo">${money(f.promo_prices[s.id])}</b>` : `<b>${money(f.prices[s.id])}</b>`}`)
        .join(' • ');
      return `
        <div class="prod-row ${f.available ? '' : 'off'}" data-fid="${f.id}">
          <div class="prod-thumb" data-fact="edit" style="${f.image ? `background-image:url('${esc(f.image)}')` : ''}">${f.image ? '' : ICONS.image}</div>
          <div class="prod-info" data-fact="edit">
            <h4>${esc(f.name)} <span class="pill pill-closed">${esc(f.category || 'Tradicionais')}</span>${f.available ? '' : '<span class="pill pill-off">Pausado</span>'}${Object.keys(f.promo_prices || {}).length ? '<span class="pill pill-promo">Promoção</span>' : ''}</h4>
            <p>${esc(f.description) || '<i>Sem descrição</i>'}</p>
            <div class="muted" style="font-size:12.5px;margin-top:4px">${priceTags || 'Sem preço definido'}</div>
          </div>
          <div class="prod-actions">
            <label class="switch" title="Disponível"><input type="checkbox" data-fact="toggle" ${f.available ? 'checked' : ''} /><span class="slider"></span></label>
            <button class="icon-btn" data-fact="edit" title="Editar">${ICONS.edit}</button>
          </div>
        </div>`;
    }).join('');
  }
}

$('#pizza-enabled').addEventListener('change', async (e) => {
  try {
    state.me = await api('/api/me', { method: 'PUT', body: { pizza_enabled: e.target.checked } });
    toast(state.me.pizza_enabled ? 'Pizzas ativadas na loja!' : 'Pizzas desativadas.');
    renderSetup();
  } catch (err) { e.target.checked = !e.target.checked; toast(err.message, 'error'); }
});


// Tamanhos
let editingSize = null;
const sForm = $('#size-form');
function openSizeModal(s = null) {
  editingSize = s;
  $('#sm-title').textContent = s ? 'Editar tamanho' : 'Novo tamanho';
  sForm.name.value = s?.name || '';
  sForm.slices.value = s?.slices || 8;
  sForm.max_flavors.value = s?.max_flavors || 2;
  openModal('size-modal');
  setTimeout(() => sForm.name.focus(), 50);
}
$('#new-size').addEventListener('click', () => openSizeModal());

sForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(sForm));
  try {
    if (editingSize) {
      const upd = await api(`/api/pizza/sizes/${editingSize.id}`, { method: 'PUT', body });
      state.pizzaSizes = state.pizzaSizes.map((x) => (x.id === upd.id ? upd : x));
    } else {
      state.pizzaSizes.push(await api('/api/pizza/sizes', { method: 'POST', body }));
    }
    closeModal('size-modal');
    renderPizzas();
    toast('Tamanho salvo!');
  } catch (err) { toast(err.message, 'error'); }
});

$('#sizes-list').addEventListener('click', async (e) => {
  const act = e.target.closest('[data-sact]');
  if (!act) return;
  if (act.dataset.sact === 'defaults') {
    act.disabled = true;
    try {
      for (const [name, slices, max_flavors] of [['Pequena', 4, 1], ['Média', 6, 2], ['Grande', 8, 2], ['Família', 12, 3]]) {
        state.pizzaSizes.push(await api('/api/pizza/sizes', { method: 'POST', body: { name, slices, max_flavors } }));
      }
      toast('Tamanhos criados! Ajuste fatias e sabores se precisar.');
    } catch (err) { toast(err.message, 'error'); }
    return renderPizzas();
  }
  const id = Number(act.closest('.size-row').dataset.sid);
  const s = state.pizzaSizes.find((x) => x.id === id);
  if (act.dataset.sact === 'edit') openSizeModal(s);
  if (act.dataset.sact === 'delete') {
    if (!confirm(`Excluir o tamanho "${s.name}"?`)) return;
    try {
      await api(`/api/pizza/sizes/${s.id}`, { method: 'DELETE' });
      state.pizzaSizes = state.pizzaSizes.filter((x) => x.id !== s.id);
      renderPizzas();
      toast('Tamanho excluído');
    } catch (err) { toast(err.message, 'error'); }
  }
});

// Sabores
const fForm = $('#flavor-form');
let editingFlavor = null;
let pendingFlavorImg = null;
let removeFlavorImg = false;

function setFlavorPhoto(src) {
  $('#fm-img').classList.toggle('hidden', !src);
  $('#f-photo-empty').classList.toggle('hidden', !!src);
  $('#f-photo-actions').classList.toggle('hidden', !src);
  if (src) $('#fm-img').src = src;
}

function openFlavorModal(f = null) {
  if (!state.pizzaSizes.length) return toast('Cadastre pelo menos um tamanho antes de criar sabores.', 'error');
  editingFlavor = f;
  pendingFlavorImg = null;
  removeFlavorImg = false;
  fForm.reset();
  $('#fm-title').textContent = f ? 'Editar sabor' : 'Novo sabor';
  $('#fm-delete').classList.toggle('hidden', !f);
  fForm.name.value = f?.name || '';
  fForm.category.value = f?.category || 'Tradicionais';
  fForm.description.value = f?.description || '';
  fForm.available.checked = f ? f.available : true;

  $('#fm-prices').innerHTML = state.pizzaSizes.map((s) => `
    <div class="size-price-item">
      <label>${esc(s.name)} (${s.slices} fat.)</label>
      <div class="input-prefix"><span>R$</span><input type="text" inputmode="numeric" class="money flavor-price" data-sid="${s.id}" value="${centsToInput(f?.prices?.[s.id])}" placeholder="0,00" /></div>
      <label class="promo-label">Promoção (opcional)</label>
      <div class="input-prefix"><span>R$</span><input type="text" inputmode="numeric" class="money flavor-promo" data-sid="${s.id}" value="${centsToInput(f?.promo_prices?.[s.id])}" placeholder="Sem promoção" /></div>
    </div>`).join('');
  $$('.flavor-price, .flavor-promo', fForm).forEach(moneyMask);

  setFlavorPhoto(f?.image || null);
  openModal('flavor-modal');
  setTimeout(() => fForm.name.focus(), 50);
}
$('#new-flavor').addEventListener('click', () => openFlavorModal());

const fDrop = $('#f-photo-drop');
fDrop.addEventListener('click', () => $('#fm-file').click());
$('#fm-change').addEventListener('click', () => $('#fm-file').click());
$('#fm-remove').addEventListener('click', () => { pendingFlavorImg = null; removeFlavorImg = true; setFlavorPhoto(null); });
$('#fm-file').addEventListener('change', (e) => { if (e.target.files[0]) pickFlavorImg(e.target.files[0]); e.target.value = ''; });
['dragenter', 'dragover'].forEach((ev) => fDrop.addEventListener(ev, (e) => { e.preventDefault(); fDrop.classList.add('drag'); }));
['dragleave', 'drop'].forEach((ev) => fDrop.addEventListener(ev, (e) => { e.preventDefault(); fDrop.classList.remove('drag'); }));
fDrop.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f) pickFlavorImg(f); });

async function pickFlavorImg(file) {
  if (!file.type.startsWith('image/')) return toast('Escolha um arquivo de imagem.', 'error');
  pendingFlavorImg = await compressImage(file, 1000);
  removeFlavorImg = false;
  setFlavorPhoto(URL.createObjectURL(pendingFlavorImg));
}

fForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const prices = {};
  $$('.flavor-price', fForm).forEach((inp) => {
    if (inp.value.trim()) prices[inp.dataset.sid] = inp.value.trim();
  });
  const promo = {};
  $$('.flavor-promo', fForm).forEach((inp) => { if (inp.value.trim()) promo[inp.dataset.sid] = inp.value.trim(); });
  const fd = new FormData();
  fd.append('promo_prices', JSON.stringify(promo));
  fd.append('name', fForm.name.value);
  fd.append('category', fForm.category.value);
  fd.append('description', fForm.description.value);
  fd.append('prices', JSON.stringify(prices));
  fd.append('available', fForm.available.checked ? '1' : '0');
  if (pendingFlavorImg) fd.append('image', pendingFlavorImg);
  if (removeFlavorImg) fd.append('remove_image', '1');

  const btn = $('#fm-save');
  btn.disabled = true;
  try {
    if (editingFlavor) {
      const upd = await api(`/api/pizza/flavors/${editingFlavor.id}`, { method: 'PUT', form: fd });
      state.pizzaFlavors = state.pizzaFlavors.map((x) => (x.id === upd.id ? upd : x));
    } else {
      state.pizzaFlavors.push(await api('/api/pizza/flavors', { method: 'POST', form: fd }));
    }
    closeModal('flavor-modal');
    renderPizzas();
    toast('Sabor salvo!');
  } catch (err) { toast(err.message, 'error'); }
  btn.disabled = false;
});

$('#fm-delete').addEventListener('click', async () => {
  if (!editingFlavor || !confirm(`Excluir o sabor "${editingFlavor.name}"?`)) return;
  try {
    await api(`/api/pizza/flavors/${editingFlavor.id}`, { method: 'DELETE' });
    state.pizzaFlavors = state.pizzaFlavors.filter((x) => x.id !== editingFlavor.id);
    closeModal('flavor-modal');
    renderPizzas();
    toast('Sabor excluído');
  } catch (err) { toast(err.message, 'error'); }
});

$('#flavors-list').addEventListener('click', (e) => {
  const act = e.target.closest('[data-fact]');
  if (!act || act.dataset.fact !== 'edit') return;
  const f = state.pizzaFlavors.find((x) => x.id === Number(act.closest('.prod-row').dataset.fid));
  openFlavorModal(f);
});
$('#flavors-list').addEventListener('change', async (e) => {
  if (e.target.dataset.fact !== 'toggle') return;
  const f = state.pizzaFlavors.find((x) => x.id === Number(e.target.closest('.prod-row').dataset.fid));
  try {
    const upd = await api(`/api/pizza/flavors/${f.id}`, { method: 'PUT', body: { available: e.target.checked } });
    state.pizzaFlavors = state.pizzaFlavors.map((x) => (x.id === upd.id ? upd : x));
    renderPizzas();
    toast(upd.available ? 'Sabor disponível' : 'Sabor pausado');
  } catch (err) { toast(err.message, 'error'); renderPizzas(); }
});

// ---------------------------------------------------------------- pedidos (quadro em tempo real)
const freshOrders = new Set(); // ids que acabaram de chegar (animação)

let audioCtx = null;
function getAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!audioCtx && AC) { audioCtx = new AC(); audioCtx.onstatechange = renderSoundBtn; }
  return audioCtx;
}
// O navegador só libera som depois de um toque na página
const soundBlocked = () => state.soundOn && getAudio()?.state !== 'running';
document.addEventListener('pointerdown', () => { getAudio()?.resume().catch(() => {}); });

function renderSoundBtn() {
  const btn = $('#sound-toggle');
  const blocked = soundBlocked();
  btn.textContent = !state.soundOn ? '🔕 Som desligado' : blocked ? '🔇 Toque para ativar o som' : '🔔 Som ligado';
  btn.classList.toggle('off', !state.soundOn);
  btn.classList.toggle('blocked', blocked);
}

function playOrderChime() {
  const ctx = getAudio();
  if (!state.soundOn || ctx?.state !== 'running') return;
  [880, 1174, 880, 1174].forEach((freq, i) => {
    const t = ctx.currentTime + i * 0.16;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.32);
  });
}
// Repete o aviso enquanto houver pedido novo sem resposta
setInterval(() => {
  if (state.me && !state.me.demo && state.orders.some((o) => o.status === 'new')) playOrderChime();
}, 12000);

const parseDbDate = (s) => new Date(String(s).replace(' ', 'T') + (String(s).endsWith('Z') ? '' : 'Z'));
const minutesSince = (s) => Math.max(0, Math.floor((Date.now() - parseDbDate(s).getTime()) / 60000));
const clockTime = (s) => parseDbDate(s).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const waLink = (phone, text = '') => {
  if (state.me?.demo) return ''; // pedidos de exemplo: não abre WhatsApp de ninguém
  const d = String(phone || '').replace(/\D/g, '').replace(/^0+/, '');
  return d ? `https://wa.me/${d.length <= 11 ? '55' + d : d}${text ? `?text=${encodeURIComponent(text)}` : ''}` : '';
};
// Mensagem pronta para o cliente, de acordo com a etapa do pedido
function orderMessage(o) {
  const hi = `Olá, ${o.customer_name.split(' ')[0]}! Aqui é ${state.me.name}.`;
  const pickup = o.delivery_mode === 'pickup';
  if (o.status === 'preparing') return `${hi} Recebemos seu pedido #${o.code} (${money(o.total)}) e já estamos preparando.`;
  if (o.status === 'dispatched') return pickup ? `${hi} Seu pedido #${o.code} está pronto. Pode vir buscar!` : `${hi} Seu pedido #${o.code} saiu para entrega.`;
  if (o.status === 'canceled') return `${hi} Infelizmente não vamos conseguir atender seu pedido #${o.code}. Desculpe pelo transtorno.`;
  return `${hi} Sobre o seu pedido #${o.code}:`;
}
const orderWaLink = (o) => waLink(o.customer_phone, orderMessage(o));

function ticketHtml(o) {
  const isPickup = o.delivery_mode === 'pickup';
  const mins = minutesSince(o.created_at);
  const timerCls = mins >= 40 ? 'late' : mins >= 20 ? 'warn' : '';
  const wa = orderWaLink(o);

  let actions = '';
  if (o.status === 'new') {
    actions = `
      <button class="btn btn-accept" data-oact="preparing">Aceitar</button>
      <button class="btn btn-outline t-mini" data-oact="canceled" title="Recusar pedido">Recusar</button>
      <button class="btn btn-outline t-mini" data-oprint title="Imprimir comanda">🖨</button>`;
  } else if (o.status === 'preparing') {
    actions = `
      <button class="btn btn-blue" data-oact="dispatched">${isPickup ? 'Pronto p/ retirar' : 'Saiu p/ entrega'}</button>
      <button class="btn btn-outline t-mini" data-oprint title="Imprimir comanda">🖨</button>`;
  } else if (o.status === 'dispatched') {
    actions = `
      <button class="btn btn-accept" data-oact="done">${isPickup ? 'Cliente retirou' : 'Entregue'}</button>
      <button class="btn btn-outline t-mini" data-oprint title="Imprimir comanda">🖨</button>`;
  }

  return `
    <article class="ticket ${freshOrders.has(o.id) ? 'fresh' : ''}" data-oid="${o.id}">
      <div class="t-head">
        <div>
          <span class="t-code">#${o.code}</span>
          <span class="t-type ${isPickup ? 'pickup' : 'delivery'}">${isPickup ? 'Retirada' : 'Entrega'}</span>
        </div>
        <span class="t-timer ${timerCls}" title="Recebido às ${clockTime(o.created_at)}">${ICONS.clock}${mins < 1 ? 'agora' : `${mins} min`}</span>
      </div>

      <div class="t-customer">
        <b>${esc(o.customer_name)}</b>
        <span class="t-phone">${esc(o.customer_phone)}</span>
      </div>
      ${isPickup ? '' : `<div class="t-addr">${esc(o.address)}</div>`}

      <ul class="t-items">
        ${o.items.map((it) => `
          <li>
            <span class="q">${it.qty}x</span>
            <div>${esc(it.name)}
              ${it.details ? `<small>${esc(it.details)}</small>` : ''}
              ${it.note ? `<small class="obs">“${esc(it.note)}”</small>` : ''}
            </div>
            <span class="p">${money(it.unitPrice * it.qty)}</span>
          </li>`).join('')}
      </ul>
      ${o.note ? `<div class="t-note">${esc(o.note)}</div>` : ''}

      <div class="t-foot">
        <span class="t-pay"><b>${esc(o.payment_method)}</b>${o.change_for ? ` · troco p/ ${esc(o.change_for)}` : ''}</span>
        <span class="t-total">${money(o.total)}</span>
      </div>
      ${actions ? `<div class="t-actions">${actions}</div>` : ''}
      ${wa ? `<a class="btn t-reply" href="${esc(wa)}" target="_blank" rel="noopener">${{ new: 'Falar com o cliente', preparing: 'Avisar que está em preparo', dispatched: isPickup ? 'Avisar que está pronto' : 'Avisar que saiu para entrega' }[o.status]}</a>` : ''}
    </article>`;
}

// Detalhes de um pedido finalizado (abre ao tocar na linha do histórico)
function historyDetail(o) {
  const wa = orderWaLink(o);
  return `
    <div class="h-detail" data-oid="${o.id}">
      <div><b>${esc(o.customer_name)}</b> · ${esc(o.customer_phone)}</div>
      <div>${o.delivery_mode === 'pickup' ? 'Retirada na loja' : `Entrega: ${esc(o.address)}`}</div>
      <ul>${o.items.map((it) => `<li>${it.qty}x ${esc(it.name)}${it.details ? ` (${esc(it.details)})` : ''}${it.note ? ` — ${esc(it.note)}` : ''}</li>`).join('')}</ul>
      ${o.note ? `<div>Obs.: ${esc(o.note)}</div>` : ''}
      <div>${esc(o.payment_method)}${o.change_for ? ` · troco p/ ${esc(o.change_for)}` : ''} · <b>${money(o.total)}</b></div>
      <div class="h-actions">
        ${wa ? `<a class="btn btn-sm t-reply" href="${esc(wa)}" target="_blank" rel="noopener">${o.status === 'canceled' ? 'Avisar que foi recusado' : 'Falar com o cliente'}</a>` : ''}
        <button class="btn btn-sm btn-outline" data-oprint>🖨 Imprimir</button>
        <button class="btn btn-sm btn-outline" data-oact="${o.status === 'canceled' ? 'new' : 'dispatched'}">Reabrir pedido</button>
      </div>
    </div>`;
}

function renderOrders() {
  const orders = state.orders;
  const by = (st) => orders.filter((o) => o.status === st);
  const cols = { new: by('new'), preparing: by('preparing'), dispatched: by('dispatched') };
  const history = orders.filter((o) => o.status === 'done' || o.status === 'canceled');
  const activeCount = cols.new.length + cols.preparing.length + cols.dispatched.length;

  // badge da sidebar e contadores
  const badge = $('#orders-badge');
  badge.textContent = cols.new.length;
  badge.classList.toggle('hidden', cols.new.length === 0);
  $('#cnt-active').textContent = activeCount;
  $('#cnt-history').textContent = history.length;
  $('#c-new').textContent = cols.new.length;
  $('#c-preparing').textContent = cols.preparing.length;
  $('#c-dispatched').textContent = cols.dispatched.length;

  // resumo do dia (sem cancelados)
  const today = new Date().toDateString();
  const todays = orders.filter((o) => o.status !== 'canceled' && parseDbDate(o.created_at).toDateString() === today);
  const revenue = todays.reduce((s, o) => s + o.total, 0);
  $('#today-sum').innerHTML = `Hoje: <b>${todays.length} ${todays.length === 1 ? 'pedido' : 'pedidos'}</b> · <b>${money(revenue)}</b>`;

  const emptyText = {
    new: 'Nenhum pedido novo.<br>Eles aparecem aqui na hora, com aviso sonoro.',
    preparing: 'Nada em preparo.',
    dispatched: 'Nada saindo agora.',
  };
  // pedidos mais antigos primeiro dentro de cada coluna (fila da cozinha)
  for (const [st, list] of Object.entries(cols)) {
    const body = $(`.col-body[data-col="${st}"]`);
    const sorted = [...list].sort((a, b) => a.id - b.id);
    body.innerHTML = sorted.length ? sorted.map(ticketHtml).join('') : `<div class="col-empty">${emptyText[st]}</div>`;
  }

  // histórico
  const hist = $('#orders-history');
  hist.innerHTML = history.length
    ? `<div class="h-row h-head"><span>Pedido</span><span>Cliente</span><span class="h-hide">Itens</span><span class="h-hide">Pagamento</span><span>Total</span><span class="h-hide">Status</span></div>` +
      history.map((o) => `
        <div class="h-row h-click" data-hid="${o.id}" title="Ver detalhes">
          <span class="t-code">#${o.code}</span>
          <span>${esc(o.customer_name)}<small>${parseDbDate(o.created_at).toLocaleDateString('pt-BR')} · ${clockTime(o.created_at)} · <span class="h-status ${o.status}">${o.status === 'done' ? 'Concluído' : 'Cancelado'}</span></small></span>
          <span class="h-hide">${o.items.map((it) => `${it.qty}x ${esc(it.name)}`).join(', ')}</span>
          <span class="h-hide">${esc(o.payment_method)}</span>
          <span><b>${money(o.total)}</b></span>
          <span class="h-hide h-status ${o.status}">${o.status === 'done' ? 'Concluído' : 'Cancelado'}</span>
        </div>${state.openOrder === o.id ? historyDetail(o) : ''}`).join('')
    : '<div class="col-empty" style="margin:16px">Nenhum pedido finalizado ainda.</div>';
}

// alterna quadro / histórico
$$('#orders-view button').forEach((b) => b.addEventListener('click', () => {
  $$('#orders-view button').forEach((x) => x.classList.toggle('active', x === b));
  const board = b.dataset.view === 'board';
  $('#orders-board').classList.toggle('hidden', !board);
  $('#orders-history').classList.toggle('hidden', board);
}));

$('#sound-toggle').addEventListener('click', async () => {
  // bloqueado pelo navegador: o toque ativa o som em vez de desligar
  if ($('#sound-toggle').classList.contains('blocked')) await getAudio()?.resume().catch(() => {});
  else state.soundOn = !state.soundOn;
  try { localStorage.setItem('painel_som', state.soundOn ? 'on' : 'off'); } catch {}
  renderSoundBtn();
  playOrderChime(); // prévia do som
});

// imprime a comanda (impressora térmica ou comum)
function printOrder(o) {
  const isPickup = o.delivery_mode === 'pickup';
  const w = window.open('', '_blank', 'width=380,height=600');
  if (!w) return toast('Permita pop-ups para imprimir a comanda.', 'error');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Pedido #${o.code}</title>
    <style>
      body{font-family:ui-monospace,Consolas,monospace;font-size:13px;width:280px;margin:10px auto;color:#000}
      h1{font-size:18px;text-align:center;margin:0 0 4px} .c{text-align:center} hr{border:0;border-top:1px dashed #000;margin:8px 0}
      .r{display:flex;justify-content:space-between;gap:8px} small{display:block;padding-left:22px} b{font-weight:700}
    </style></head><body>
    <h1>${esc(state.me.name)}</h1>
    <div class="c">Pedido <b>#${o.code}</b> · ${clockTime(o.created_at)}</div>
    <div class="c"><b>${isPickup ? 'RETIRADA NA LOJA' : 'ENTREGA'}</b></div><hr>
    <div><b>${esc(o.customer_name)}</b> ${esc(o.customer_phone || '')}</div>
    ${isPickup ? '' : `<div>${esc(o.address)}</div>`}<hr>
    ${o.items.map((it) => `<div class="r"><span>${it.qty}x ${esc(it.name)}</span><span>${money(it.unitPrice * it.qty)}</span></div>
      ${it.details ? `<small>${esc(it.details)}</small>` : ''}${it.note ? `<small>Obs: ${esc(it.note)}</small>` : ''}`).join('')}
    <hr>
    <div class="r"><span>Subtotal</span><span>${money(o.subtotal)}</span></div>
    <div class="r"><span>${isPickup ? 'Retirada' : 'Entrega'}</span><span>${o.delivery_fee ? money(o.delivery_fee) : 'Grátis'}</span></div>
    <div class="r"><b>TOTAL</b><b>${money(o.total)}</b></div><hr>
    <div>Pagamento: ${esc(o.payment_method)}${o.change_for ? ` (troco p/ ${esc(o.change_for)})` : ''}</div>
    ${o.note ? `<div>Obs: ${esc(o.note)}</div>` : ''}
    <script>window.onload=()=>{window.print();}<\/script></body></html>`);
  w.document.close();
}

async function setOrderStatus(id, status) {
  const upd = await api(`/api/orders/${id}/status`, { method: 'PUT', body: { status } });
  freshOrders.delete(id);
  state.orders = state.orders.map((x) => (x.id === upd.id ? upd : x));
  renderOrders();
  return upd;
}

// Barra depois de cada ação: avisar o cliente no WhatsApp ou desfazer
let noticeTimer = null;
function showOrderNotice(o, previous) {
  const text = { new: 'voltou para Novos', preparing: 'aceito', dispatched: o.delivery_mode === 'pickup' ? 'pronto para retirar' : 'saiu para entrega', done: 'concluído', canceled: 'recusado' }[o.status];
  const wa = o.status === 'done' || o.status === 'new' ? '' : orderWaLink(o);
  const bar = $('#order-notice');
  bar.innerHTML = `<span>Pedido #${o.code} ${text}.</span>
    ${wa ? `<a class="btn btn-sm t-reply" href="${esc(wa)}" target="_blank" rel="noopener">Avisar cliente no WhatsApp</a>` : ''}
    <button type="button" class="btn btn-sm btn-outline" id="notice-undo">Desfazer</button>`;
  bar.classList.remove('hidden');
  $('#notice-undo').onclick = async () => {
    bar.classList.add('hidden');
    try { await setOrderStatus(o.id, previous); } catch (err) { toast(err.message, 'error'); }
  };
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => bar.classList.add('hidden'), 15000);
}

$('#tab-pedidos').addEventListener('click', async (e) => {
  const row = e.target.closest('[data-hid]');
  if (row) {
    const hid = Number(row.dataset.hid);
    state.openOrder = state.openOrder === hid ? null : hid;
    return renderOrders();
  }
  const card = e.target.closest('[data-oid]');
  if (!card) return;
  const id = Number(card.dataset.oid);
  const order = state.orders.find((x) => x.id === id);

  if (e.target.closest('[data-oprint]')) return printOrder(order);

  const btn = e.target.closest('[data-oact]');
  if (!btn) return;
  const status = btn.dataset.oact;
  if (status === 'canceled' && !confirm(`Recusar o pedido #${order.code}?`)) return;
  btn.disabled = true;
  try {
    showOrderNotice(await setOrderStatus(id, status), order.status);
  } catch (err) {
    btn.disabled = false;
    toast(err.message, 'error');
  }
});

// Busca os pedidos a cada 5s (funciona na Vercel, que não mantém conexões abertas).
// Pedido novo => som, destaque e aviso.
let orderPollTimer = null;
let orderPollBusy = false;
let orderPollFails = 0;
function setOffline(off) { $('#offline-bar').classList.toggle('hidden', !off); }
window.addEventListener('offline', () => setOffline(true));
window.addEventListener('online', () => pollOrders());
async function pollOrders() {
  if (orderPollBusy || !state.me) return;
  orderPollBusy = true;
  try {
    const list = await api('/api/orders', { signal: AbortSignal.timeout(10000) });
    orderPollFails = 0;
    setOffline(false);
    const known = new Set(state.orders.map((o) => o.id));
    const arrived = list.filter((o) => !known.has(o.id) && o.status === 'new');
    const changed = list.length !== state.orders.length || list.some((o) => {
      const old = state.orders.find((x) => x.id === o.id);
      return !old || old.status !== o.status;
    });
    state.orders = list;
    if (arrived.length) {
      arrived.forEach((o) => {
        freshOrders.add(o.id);
        setTimeout(() => freshOrders.delete(o.id), 6000);
      });
      playOrderChime();
      const o = arrived[0];
      toast(arrived.length > 1 ? `${arrived.length} pedidos novos!` : `Novo pedido #${o.code} — ${o.customer_name}`);
      document.title = `(${list.filter((x) => x.status === 'new').length}) Novo pedido!`;
    }
    if (changed) renderOrders();
  } catch (err) {
    if (err.status === 401) location.href = '/entrar';
    else if (++orderPollFails >= 2) setOffline(true);
  } finally {
    orderPollBusy = false;
  }
}
function connectOrderStream() {
  clearInterval(orderPollTimer);
  orderPollTimer = setInterval(pollOrders, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pollOrders(); });
}

// atualiza os cronômetros a cada 30s e restaura o título quando não há pedidos novos
setInterval(() => {
  if (!state.me) return;
  renderOrders();
  if (!state.orders.some((o) => o.status === 'new')) document.title = 'Painel do restaurante | Quem Tá Aberto?';
}, 30000);

init();
