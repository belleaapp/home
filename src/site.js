// Bellea — petits comportements du site (aucune dépendance).
(() => {
  const PACKAGE = 'com.pharmalium.bellea';
  const HOST = 'bellea.store';

  // Menu mobile
  const btn = document.querySelector('.menu-btn');
  const nav = document.getElementById('nav');
  if (btn && nav) {
    const setMenu = (open) => {
      nav.classList.toggle('open', open);
      document.body.classList.toggle('menu-open', open);
      document.body.style.overflow = open ? 'hidden' : '';
      btn.setAttribute('aria-expanded', String(open));
      btn.setAttribute('aria-label', open ? btn.dataset.close : btn.dataset.open);
    };
    btn.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
    nav.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && nav.classList.contains('open')) { setMenu(false); btn.focus(); }
    });
    // Passage en largeur ordinateur menu ouvert : on referme pour ne pas bloquer le défilement.
    matchMedia('(min-width: 861px)').addEventListener('change', (e) => { if (e.matches) setMenu(false); });
    // Retour arrière vers une page restée en cache avec le menu ouvert.
    addEventListener('pageshow', () => setMenu(false));
  }

  // Bandeau « Installer l'app » en haut, sur téléphone. Fermé, il ne revient
  // pas avant 7 jours (comme les bandeaux d'app des grandes boutiques).
  const banner = document.getElementById('smartbanner');
  if (banner) {
    const KEY = 'bellea.banner.v1';
    let closedAt = 0;
    try { closedAt = Number(localStorage.getItem(KEY)) || 0; } catch { /* rien */ }
    const standalone = matchMedia('(display-mode: standalone)').matches;
    if (!standalone && matchMedia('(max-width: 700px)').matches && Date.now() - closedAt > 7 * 864e5) banner.hidden = false;
    banner.querySelector('.sb-close').addEventListener('click', () => {
      banner.hidden = true;
      try { localStorage.setItem(KEY, String(Date.now())); } catch { /* rien */ }
    });
  }

  // Carrousels produits : flèches (ordinateur), sens inversé en arabe
  document.querySelectorAll('.rail-wrap').forEach((wrap) => {
    const list = wrap.querySelector('.rail');
    const rtl = getComputedStyle(list).direction === 'rtl';
    const [prev, next] = [wrap.querySelector('.prev'), wrap.querySelector('.next')];
    const update = () => {
      const max = list.scrollWidth - list.clientWidth - 2;
      const pos = Math.abs(list.scrollLeft);
      prev.disabled = pos <= 2;
      next.disabled = pos >= max;
    };
    wrap.querySelectorAll('.rail-btn').forEach((b) => b.addEventListener('click', () => {
      list.scrollBy({ left: Number(b.dataset.dir) * list.clientWidth * 0.85 * (rtl ? -1 : 1), behavior: 'smooth' });
    }));
    list.addEventListener('scroll', update, { passive: true });
    addEventListener('resize', update);
    update();
  });

  // Sur Android : « Ouvrir dans l'app » ouvre l'app si elle est installée
  // (même page grâce aux App Links), sinon la fiche Google Play.
  if (/Android/i.test(navigator.userAgent)) {
    document.querySelectorAll('a[data-app-path]').forEach((a) => {
      const path = a.getAttribute('data-app-path');
      const fallback = encodeURIComponent(a.href);
      a.href = `intent://${HOST}${path}#Intent;scheme=https;package=${PACKAGE};S.browser_fallback_url=${fallback};end`;
    });
  }

  // Catalogue : filtres côté navigateur (toutes les fiches sont déjà dans la page).
  // Les mêmes filtres que l'app (marque, objectif, peau, promotions), repris dans
  // l'adresse : les raccourcis de l'accueil et du test de peau y mènent directement.
  const list = document.getElementById('catalogue');
  if (!list) return;
  const cards = [...list.querySelectorAll('.card')];
  const tabs = [...document.querySelectorAll('.tabs button')];
  const search = document.getElementById('q');
  const brand = document.getElementById('marque');
  const effet = document.getElementById('effet');
  const peau = document.getElementById('peau');
  const promo = document.getElementById('promo');
  const count = document.getElementById('count');
  const empty = document.getElementById('empty');
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const params = new URLSearchParams(location.search);
  let type = params.get('type') === 'parfum' ? 'parfum' : 'soin';
  const escHtml = (n) => n.replace(/&/g, '&amp;').replace(/</g, '&lt;');

  function fill(select, values, allLabel) {
    const current = select.value || select.dataset.want || '';
    select.innerHTML = `<option value="">${escHtml(allLabel)}</option>` + values.map((n) => `<option>${escHtml(n)}</option>`).join('');
    select.value = values.includes(current) ? current : '';
    delete select.dataset.want;
  }
  function fillAll() {
    const ofType = cards.filter((c) => c.dataset.type === type);
    const uniq = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
    fill(brand, uniq(ofType.map((c) => c.dataset.brand)), list.dataset.all);
    fill(effet, uniq(ofType.map((c) => c.dataset.effet)), effet.dataset.all);
    fill(peau, uniq(ofType.flatMap((c) => (c.dataset.peau || '').split('|'))), peau.dataset.all);
    // Pour les parfums, l'objectif et le type de peau n'ont pas de sens.
    effet.closest('label').hidden = peau.closest('label').hidden = type === 'parfum';
  }

  function apply() {
    const q = norm(search.value.trim());
    const on = promo.getAttribute('aria-pressed') === 'true';
    let shown = 0;
    for (const c of cards) {
      const ok = c.dataset.type === type
        && (!brand.value || c.dataset.brand === brand.value)
        && (type === 'parfum' || !effet.value || c.dataset.effet === effet.value)
        && (type === 'parfum' || !peau.value || (c.dataset.peau || '').split('|').includes(peau.value))
        && (!on || c.dataset.promo === '1')
        && (!q || c.dataset.search.includes(q));
      c.hidden = !ok;
      if (ok) shown++;
    }
    tabs.forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.type === type)));
    count.textContent = shown === 1 ? list.dataset.one : list.dataset.many.replace('{n}', shown);
    empty.classList.toggle('show', shown === 0);
    const u = new URLSearchParams();
    if (type !== 'soin') u.set('type', type);
    if (search.value.trim()) u.set('q', search.value.trim());
    if (brand.value) u.set('marque', brand.value);
    if (type === 'soin' && effet.value) u.set('effet', effet.value);
    if (type === 'soin' && peau.value) u.set('peau', peau.value);
    if (on) u.set('promo', '1');
    const qs = u.toString();
    history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
  }

  search.value = params.get('q') || '';
  brand.dataset.want = params.get('marque') || '';
  effet.dataset.want = params.get('effet') || '';
  peau.dataset.want = params.get('peau') || '';
  promo.setAttribute('aria-pressed', String(params.get('promo') === '1'));
  tabs.forEach((t) => t.addEventListener('click', () => {
    type = t.dataset.type;
    brand.value = effet.value = peau.value = '';
    fillAll();
    apply();
  }));
  search.addEventListener('input', apply);
  [brand, effet, peau].forEach((el) => el.addEventListener('change', apply));
  promo.addEventListener('click', () => { promo.setAttribute('aria-pressed', String(promo.getAttribute('aria-pressed') !== 'true')); apply(); });
  document.getElementById('reset').addEventListener('click', () => {
    search.value = ''; brand.value = effet.value = peau.value = ''; promo.setAttribute('aria-pressed', 'false'); apply(); search.focus();
  });
  fillAll();
  apply();
})();

// Test « Quel est mon type de peau ? » (mêmes questions et calcul que l'app)
(() => {
  const root = document.getElementById('quiz');
  const dataEl = document.getElementById('quiz-data');
  if (!root || !dataEl) return;
  const D = JSON.parse(dataEl.textContent);
  const S = D.str;
  const n = D.questions.length;
  const answers = [];
  let i = 0;
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function focusTitle() {
    const h = root.querySelector('h2');
    if (h) h.focus({ preventScroll: true });
    const top = root.getBoundingClientRect().top + scrollY - 90;
    if (scrollY > top) scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  function question() {
    const q = D.questions[i];
    root.innerHTML = `
      <div class="quiz-top">
        ${i > 0 ? `<button type="button" class="quiz-back">${esc(S.back)}</button>` : '<span></span>'}
        <span class="quiz-count">${esc(S.progress.replace('{i}', i + 1).replace('{n}', n))}</span>
      </div>
      <div class="quiz-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${i}"><span style="width:${(i / n) * 100}%"></span></div>
      <p class="quiz-kicker">${esc(q.t)}</p>
      <h2 tabindex="-1">${esc(q.q)}</h2>
      <div class="quiz-answers">
        ${q.a.map((a, k) => `<button type="button" data-k="${k}"${answers[i] === k ? ' aria-pressed="true"' : ''}>${esc(a.l)}</button>`).join('')}
      </div>`;
    root.querySelector('.quiz-back')?.addEventListener('click', () => { i--; question(); focusTitle(); });
    root.querySelectorAll('.quiz-answers button').forEach((b) => b.addEventListener('click', () => {
      answers[i] = Number(b.dataset.k);
      if (i < n - 1) { i++; question(); } else { result(); }
      focusTitle();
    }));
  }

  function score() {
    const t = [0, 0, 0, 0, 0]; // sèche, normale, mixte, grasse, sensibilité
    answers.forEach((k, qi) => D.questions[qi].a[k].s.forEach((v, j) => { t[j] += v; }));
    const order = [['Mixte', t[2]], ['Sèche', t[0]], ['Grasse', t[3]], ['Normal', t[1]]];
    const best = Math.max(...order.map((o) => o[1]));
    let type = order.find((o) => o[1] === best)[0];
    if (t[0] >= 3 && t[3] >= 3) type = 'Mixte';
    return { type, sensitive: t[4] >= 3 };
  }

  function result() {
    const { type, sensitive } = score();
    const R = D.results[type];
    const picks = D.products.filter((p) => p.s.includes(type)).slice(0, 4);
    root.innerHTML = `
      <div class="quiz-bar"><span style="width:100%"></span></div>
      <div class="quiz-result">
        <p class="quiz-kicker">${esc(S.resultH)}</p>
        <h2 tabindex="-1">${esc(R.label)}</h2>
        <p class="quiz-desc">${esc(R.d)}</p>
        ${sensitive ? `<p class="quiz-sens">${esc(S.sensitive)}</p>` : ''}
      </div>
      <div class="quiz-cta">
        <div><strong>${esc(S.ctaH)}</strong><p>${esc(S.ctaP)}</p></div>
        <a class="btn btn-light btn-lg" href="${esc(D.play)}">${esc(S.ctaBtn)}</a>
      </div>
      ${picks.length ? `<h3 class="quiz-ph">${esc(S.productsH)}</h3>
      <div class="grid quiz-grid">${picks.map((p) => `<a class="card" href="${esc(p.u)}">
        <div class="card-img"><img src="${esc(p.i)}" alt="${esc(p.n)}" loading="lazy" width="300" height="300"></div>
        <div class="card-body"><span class="card-brand" dir="auto">${esc(p.b)}</span><span class="card-name" dir="auto">${esc(p.n)}</span><span class="card-price">${esc(p.p)}</span></div>
      </a>`).join('')}</div>
      <p class="quiz-all"><a class="link" href="${esc(D.catalogue)}?peau=${encodeURIComponent(type)}">${esc(S.seeAll)}</a></p>` : ''}
      <p class="quiz-note">${esc(S.note)}</p>
      <button type="button" class="btn btn-small quiz-restart">${esc(S.restart)}</button>`;
    root.querySelector('.quiz-restart').addEventListener('click', () => { answers.length = 0; i = 0; question(); focusTitle(); });
  }

  question();
})();

// ---------------------------------------------------------------------------
// Panier (gardé dans le navigateur) et commande sans compte
// ---------------------------------------------------------------------------
const BelleaCart = (() => {
  const KEY = 'bellea.cart.v1';
  const read = () => {
    try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
  };
  const save = (items) => {
    try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* navigation privée stricte */ }
    badge();
    return items;
  };
  const count = () => read().reduce((n, x) => n + x.qty, 0);
  function badge() {
    const n = count();
    document.querySelectorAll('.cart-count').forEach((c) => {
      c.textContent = n > 99 ? '99+' : String(n);
      c.hidden = n === 0;
    });
    document.querySelectorAll('.cart-link').forEach((a) => a.setAttribute('aria-label', a.dataset.label.replace('{n}', n)));
  }
  function add(line) {
    const items = read();
    const key = `${line.k}:${line.id}:${line.f || 0}`;
    const found = items.find((x) => x.key === key);
    if (found) { found.qty = Math.min(20, found.qty + line.qty); Object.assign(found, { p: line.p, n: line.n, i: line.i, url: line.url }); }
    else items.push({ ...line, key, qty: Math.min(20, line.qty) });
    return save(items);
  }
  const setQty = (key, qty) => save(read().map((x) => (x.key === key ? { ...x, qty: Math.max(1, Math.min(20, qty)) } : x)));
  const remove = (key) => save(read().filter((x) => x.key !== key));
  const clear = () => save([]);
  return { read, add, setQty, remove, clear, badge };
})();

(() => {
  BelleaCart.badge();
  addEventListener('storage', (e) => { if (e.key === 'bellea.cart.v1') BelleaCart.badge(); });

  // Ajout rapide depuis une carte (bouton panier rond, comme dans l'app).
  const toast = document.getElementById('toast');
  let toastTimer;
  const showToast = () => {
    if (!toast) return;
    toast.hidden = false;
    toast.classList.remove('pop'); void toast.offsetWidth; toast.classList.add('pop');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 3500);
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.card-add');
    if (!b) return;
    e.preventDefault();
    let item;
    try { item = JSON.parse(b.dataset.item); } catch { return; }
    BelleaCart.add({ ...item, fl: '', qty: 1 });
    b.classList.remove('done'); void b.offsetWidth; b.classList.add('done');
    showToast();
  });

  // Fiche produit : choix entier / fraction, quantité, ajout au panier
  const form = document.getElementById('buy');
  if (!form) return;
  const item = JSON.parse(form.dataset.item);
  const qty = form.querySelector('input[name="qty"]');
  const priceMain = document.getElementById('price-main');
  const priceMini = document.querySelector('.sticky-cta .price-mini');
  const added = form.querySelector('.buy-added');
  const current = () => form.querySelector('input[name="opt"]:checked') || form.querySelector('input[name="opt"]');
  const fmtPrice = (n) => {
    const txt = (priceMain && priceMain.firstChild && priceMain.firstChild.textContent) || '';
    const cur = /دج/.test(txt) ? 'دج' : 'DA';
    return `${Math.round(n).toLocaleString('fr-FR').replace(/[   ]/g, ' ')} ${cur}`;
  };
  function syncPrice() {
    const o = current();
    const p = Number(o.dataset.price);
    if (priceMain && priceMain.firstChild) priceMain.firstChild.textContent = fmtPrice(p);
    if (priceMain) priceMain.querySelector('s')?.toggleAttribute('hidden', Number(o.value) > 0);
    if (priceMini) priceMini.textContent = fmtPrice(p * Math.max(1, Number(qty.value) || 1));
  }
  form.addEventListener('change', syncPrice);
  form.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
    qty.value = Math.max(1, Math.min(20, (Number(qty.value) || 1) + Number(b.dataset.step)));
    syncPrice();
  }));
  qty.addEventListener('input', syncPrice);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const o = current();
    const f = Number(o.value) || 0;
    BelleaCart.add({
      k: item.k, id: item.id, n: item.n, b: item.b, i: item.i, url: item.url, u: item.u, v: item.v, free: item.free,
      f, fl: f ? o.dataset.label : '', p: Number(o.dataset.price), qty: Math.max(1, Math.min(20, Number(qty.value) || 1)),
    });
    added.hidden = false;
    added.classList.remove('pop'); void added.offsetWidth; added.classList.add('pop');
    if (innerWidth <= 900) added.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  syncPrice();
})();

(() => {
  const root = document.getElementById('checkout');
  const dataEl = document.getElementById('checkout-data');
  if (!root || !dataEl) return;
  const D = JSON.parse(dataEl.textContent);
  const S = D.str;
  const $ = (id) => document.getElementById(id);
  const form = $('co-form');
  const list = $('co-items');
  const submit = $('co-submit');
  const errBox = $('co-error');
  const esc = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const money = (n) => `${Math.round(n).toLocaleString('fr-FR').replace(/[   ]/g, ' ')} ${D.cur}`;
  const normPhone = (v) => {
    let d = String(v ?? '').replace(/\D/g, '');
    if (d.startsWith('00213')) d = `0${d.slice(5)}`;
    else if (d.startsWith('213') && d.length >= 12) d = `0${d.slice(3)}`;
    return d;
  };
  const validPhone = (v) => /^0[567]\d{8}$/.test(normPhone(v));
  const wilayaOf = (name) => D.wilayas.find((w) => w.nom === name) || null;

  // Coordonnées gardées pour la prochaine commande (dans ce navigateur seulement).
  const PROFILE = 'bellea.guest.v1';
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE) || 'null');
    if (saved) for (const k of ['prenom', 'nom', 'tel', 'wilaya', 'commune']) if (saved[k] && form[k]) form[k].value = saved[k];
  } catch { /* rien */ }

  function totals(items) {
    const sub = items.reduce((n, x) => n + x.p * x.qty, 0);
    const anyFree = items.some((x) => x.free);
    const w = wilayaOf(form.wilaya.value);
    const type = form.dlv.value;
    const freeShip = anyFree || sub >= D.free;
    const fee = freeShip ? 0 : w ? (type === 'À domicile' ? w.domicile : w.bureau) : null;
    return { sub, fee, freeShip, total: sub + (fee || 0), w };
  }

  function render() {
    const items = BelleaCart.read();
    $('co-empty').hidden = items.length > 0;
    $('co-grid').hidden = items.length === 0;
    root.syncBar?.();
    list.innerHTML = items.map((x) => `<li class="co-item">
        <a class="co-img" href="${esc(x.url)}"><img src="${esc(x.i)}" alt="" width="72" height="72" loading="lazy"></a>
        <div class="co-info">
          <a href="${esc(x.url)}" class="co-name" dir="auto">${esc(x.n)}</a>
          <span class="co-opt" dir="auto">${esc(x.f ? `${/pi[eè]ce/i.test(x.u) ? S.piece : S.fraction} : ${x.fl}` : '')}</span>
          <div class="co-row">
            <div class="stepper stepper-sm" role="group">
              <button type="button" data-key="${esc(x.key)}" data-d="-1" aria-label="−">−</button>
              <span aria-live="polite">${x.qty}</span>
              <button type="button" data-key="${esc(x.key)}" data-d="1" aria-label="+">+</button>
            </div>
            <button type="button" class="co-remove" data-key="${esc(x.key)}">${S.remove}</button>
          </div>
        </div>
        <span class="co-price">${money(x.p * x.qty)}</span>
      </li>`).join('');
    const t = totals(items);
    $('sum-sub').textContent = money(t.sub);
    $('sum-fee').textContent = t.freeShip ? S.feesFree : t.fee === null ? S.feesPending : money(t.fee);
    $('sum-total').textContent = money(t.total);
    const w = t.w;
    root.querySelector('[data-fee="domicile"]').textContent = t.freeShip ? S.feesFree : w ? money(w.domicile) : '';
    root.querySelector('[data-fee="bureau"]').textContent = t.freeShip ? S.feesFree : w ? money(w.bureau) : '';
    const left = Math.max(0, D.free - t.sub);
    $('co-free-bar').style.width = `${Math.min(100, (t.sub / D.free) * 100)}%`;
    $('co-free-txt').textContent = t.freeShip ? S.freeOk : S.freeLeft.replace('{x}', money(left));
    $('bar-total').textContent = money(t.total);
    upsell(items, t, left);
  }

  // Livraison gratuite : quelques produits pour l'atteindre, sans gêner la commande
  // (en dessous des articles, jamais entre le formulaire et le bouton).
  function upsell(items, t, left) {
    const box = $('co-upsell');
    const inCart = new Set(items.map((x) => `${x.k}:${x.id}`));
    const pool = (D.sugg || []).filter((p) => !inCart.has(`${p.k}:${p.id}`));
    if (!items.length || t.freeShip || !pool.length) { box.hidden = true; return; }
    // Les prix les plus proches de ce qui manque d'abord : un petit complément,
    // pas un produit bien plus cher que la livraison économisée.
    const picks = [...pool].sort((a, b) => Math.abs(a.p - left) - Math.abs(b.p - left)).slice(0, 6);
    $('co-upsell-left').textContent = S.freeLeft.replace('{x}', money(left));
    $('co-sugg').innerHTML = picks.map((p, i) => `<li class="sugg">
        <a href="${esc(p.url)}" class="sugg-img"><img src="${esc(p.i)}" alt="" width="96" height="96" loading="lazy"></a>
        <a href="${esc(p.url)}" class="sugg-name" dir="auto">${esc(p.n)}</a>
        <span class="sugg-price">${money(p.p)}${p.o ? ` <s>${money(p.o)}</s>` : ''}</span>
        <button type="button" class="btn btn-small sugg-add" data-i="${i}" aria-label="${esc(S.quickAdd.replace('{name}', p.n))}">${esc(S.upsellAdd)}</button>
      </li>`).join('');
    box.picks = picks;
    box.hidden = false;
  }
  $('co-sugg').addEventListener('click', (e) => {
    const b = e.target.closest('.sugg-add');
    if (!b) return;
    const p = $('co-upsell').picks[Number(b.dataset.i)];
    if (!p) return;
    const { o, ...item } = p;
    BelleaCart.add({ ...item, fl: '', qty: 1 });
    render();
  });

  // Téléphone : présenté comme dans l'app (0550 12 34 56) une fois saisi.
  const fmtPhone = (v) => {
    const d = normPhone(v);
    return /^0[567]\d{8}$/.test(d) ? `${d.slice(0, 4)} ${d.slice(4, 6)} ${d.slice(6, 8)} ${d.slice(8)}` : v;
  };
  form.tel.addEventListener('blur', () => { form.tel.value = fmtPhone(form.tel.value.trim()); });
  if (form.tel.value) form.tel.value = fmtPhone(form.tel.value);

  // Téléphone : barre fixe « Total · Commander » tant que le vrai bouton n'est pas visible.
  const bar = $('co-bar');
  if (bar && 'IntersectionObserver' in window) {
    let submitVisible = false;
    const sync = () => { bar.hidden = submitVisible || $('co-grid').hidden || !matchMedia('(max-width: 900px)').matches; };
    new IntersectionObserver(([e]) => { submitVisible = e.isIntersecting; sync(); }).observe(submit);
    addEventListener('resize', sync);
    root.syncBar = sync;
  }

  list.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-key]');
    if (!b) return;
    const items = BelleaCart.read();
    const it = items.find((x) => x.key === b.dataset.key);
    if (!it) return;
    if (b.classList.contains('co-remove')) BelleaCart.remove(it.key);
    else BelleaCart.setQty(it.key, it.qty + Number(b.dataset.d));
    render();
  });
  form.addEventListener('change', render);
  addEventListener('storage', (e) => { if (e.key === 'bellea.cart.v1') render(); });

  function fieldError(id, msg) {
    const box = root.querySelector(`[data-fld="${id}"]`);
    const el = $(`${id}-err`);
    if (!box || !el) return;
    box.classList.toggle('bad', Boolean(msg));
    el.hidden = !msg;
    el.textContent = msg || '';
    $(id).setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (msg) $(id).setAttribute('aria-describedby', `${id}-err`); else $(id).removeAttribute('aria-describedby');
  }
  const FIELDS = ['prenom', 'nom', 'tel', 'wilaya', 'commune'];
  function checkField(id) {
    const v = form[id].value.trim();
    let msg = v ? '' : S.required;
    if (!msg && id === 'tel' && !validPhone(v)) msg = S.badPhone;
    if (!msg && id === 'wilaya' && !wilayaOf(v)) msg = S.required;
    fieldError(id, msg);
    return !msg;
  }
  /** Au clic sur « Valider » : tous les champs, puis le premier en erreur reçoit le focus. */
  function validate() {
    const first = FIELDS.filter((id) => !checkField(id))[0];
    if (first) $(first).focus();
    return !first;
  }
  // Un champ déjà signalé est revérifié quand on le quitte ou le corrige,
  // sans jamais déplacer le focus (on peut toujours passer au champ suivant).
  FIELDS.forEach((id) => ['blur', 'input', 'change'].forEach((ev) => $(id).addEventListener(ev, () => {
    if (root.querySelector(`[data-fld="${id}"].bad`)) checkField(id);
  })));

  function showError(code, details = {}) {
    const msg = (D.err[code] || D.err.internal).replace('{name}', details.name || '').replace('{available}', details.available ?? '');
    errBox.textContent = msg;
    errBox.hidden = false;
    errBox.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  // Firebase chargé seulement au moment de commander (rien pour les autres visiteurs).
  const V = '10.14.1';
  const CDN = `https://www.gstatic.com/firebasejs/${V}/`;
  let fb = null;
  async function firebase() {
    if (fb) return fb;
    const [appM, authM, fsM, fnM] = await Promise.all(['app', 'auth', 'firestore', 'functions'].map((m) => import(`${CDN}firebase-${m}.js`)));
    const app = appM.initializeApp(D.firebase);
    fb = { app, authM, fsM, fnM, auth: authM.getAuth(app), db: fsM.getFirestore(app), fns: fnM.getFunctions(app) };
    return fb;
  }

  /** Même circuit que l'app pour un invité : compte anonyme, profil, panier, createOrder. */
  async function placeOrder(p, items) {
    const { authM, fsM, fnM, auth, db, fns } = await firebase();
    if (auth.authStateReady) await auth.authStateReady();
    const user = auth.currentUser || (await authM.signInAnonymously(auth)).user;
    const { doc, getDoc, setDoc, collection, query, where, getDocs, writeBatch, serverTimestamp } = fsM;
    const userRef = doc(db, 'user', user.uid);
    const snap = await getDoc(userRef);
    const profile = {
      uid: user.uid, isGuest: true, origine: 'site',
      nom: p.nom, prenom: p.prenom, display_name: `${p.prenom} ${p.nom}`.trim(),
      phone_number: normPhone(p.tel), willaya: p.wilaya, commune: p.commune,
    };
    if (!snap.exists()) Object.assign(profile, { email: '', created_time: serverTimestamp() });
    await setDoc(userRef, profile, { merge: true });

    // Panier : on remplace les lignes laissées par une tentative précédente.
    const old = await getDocs(query(collection(db, 'panierP'), where('userId', '==', userRef)));
    const batch = writeBatch(db);
    old.forEach((d) => batch.delete(d.ref));
    for (const x of items) {
      const parfum = x.k === 'parfum';
      batch.set(doc(collection(db, 'panierP')), {
        userId: userRef,
        [parfum ? 'parfumId' : 'productId']: doc(db, parfum ? 'Parfum' : 'produit', x.id),
        quantity: x.qty,
        typeDeVente: x.f ? 'Par fraction' : 'Produit entier',
        volumePoid: x.f || x.v || 0,
        unite: x.u || '',
        nomP: x.n, marque: x.b || '', photoP: /^https?:/.test(x.i) ? x.i : '',
        pprice: x.p,
        origine: 'site',
      });
    }
    batch.update(userRef, { panier: true });
    await batch.commit();

    const call = fnM.httpsCallable(fns, 'createOrder', { timeout: 30000 });
    const res = await call({
      deliveryType: p.dlv,
      paymentMode: 'À la livraison',
      deliveryNote: p.note,
      ...(p.promo ? { promoCode: p.promo } : {}),
    });
    return res.data;
  }

  let busy = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    errBox.hidden = true;
    const items = BelleaCart.read();
    if (!items.length) { render(); return; }
    if (!validate()) return;
    const p = {
      prenom: form.prenom.value.trim(), nom: form.nom.value.trim(), tel: form.tel.value.trim(),
      wilaya: form.wilaya.value, commune: form.commune.value.trim(), dlv: form.dlv.value,
      note: form.note.value.trim(), promo: form.promo.value.trim().toUpperCase(),
    };
    try { localStorage.setItem(PROFILE, JSON.stringify({ prenom: p.prenom, nom: p.nom, tel: p.tel, wilaya: p.wilaya, commune: p.commune })); } catch { /* rien */ }
    busy = true;
    submit.disabled = true;
    submit.textContent = S.sending;
    try {
      const r = await placeOrder(p, items);
      BelleaCart.clear();
      $('co-grid').hidden = true;
      root.syncBar?.();
      $('co-empty').hidden = true;
      const tel = normPhone(p.tel).replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4');
      $('done-p').textContent = S.okP.replace('{n}', r.orderNumber || '').replace('{tel}', tel);
      $('done-total').textContent = S.okTotal.replace('{t}', money(Number(r.total) || 0));
      const done = $('co-done');
      done.hidden = false;
      document.querySelector('.co-head')?.setAttribute('hidden', '');
      scrollTo({ top: 0 });
      done.focus();
    } catch (err) {
      const reason = err?.details?.reason || err?.customData?.reason
        || (/network|unavailable|offline|failed to fetch|import/i.test(`${err?.code} ${err?.message}`) ? 'network' : 'internal');
      showError(reason, err?.details || {});
      if (reason === 'invalid-phone') fieldError('tel', S.badPhone);
      console.error('Commande refusée :', err);
    } finally {
      busy = false;
      submit.disabled = false;
      submit.textContent = S.submit;
    }
  });

  render();
})();
