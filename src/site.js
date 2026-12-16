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
    if (!standalone && matchMedia('(max-width: 700px)').matches && Date.now() - closedAt > 7 * 864e5) {
      banner.hidden = false;
      // Le bandeau propose déjà l'app : le bouton du haut de l'accueil laisse la place aux produits.
      document.body.classList.add('sb-on');
    }
    banner.querySelector('.sb-close').addEventListener('click', () => {
      banner.hidden = true;
      document.body.classList.remove('sb-on');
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
  const sticky = document.querySelector('.sticky-cta');
  if (sticky && 'IntersectionObserver' in window) {
    // « Visible » = au-dessus de la barre fixe (environ 90 px en bas de l'écran).
    new IntersectionObserver(([e]) => sticky.classList.toggle('off', e.isIntersecting), { rootMargin: '0px 0px -90px 0px' })
      .observe(form.querySelector('.buy-row'));
  }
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

// ---------------------------------------------------------------------------
// Commun à la commande et au rendez-vous : téléphone, coordonnées gardées dans
// ce navigateur, Firebase chargé seulement au moment d'envoyer.
// ---------------------------------------------------------------------------
const BelleaGuest = (() => {
  const normPhone = (v) => {
    let d = String(v ?? '').replace(/\D/g, '');
    if (d.startsWith('00213')) d = `0${d.slice(5)}`;
    else if (d.startsWith('213') && d.length >= 12) d = `0${d.slice(3)}`;
    return d;
  };
  const validPhone = (v) => /^0[567]\d{8}$/.test(normPhone(v));
  /** Présenté comme dans l'app : 0550 12 34 56. */
  const fmtPhone = (v) => {
    const d = normPhone(v);
    return validPhone(d) ? `${d.slice(0, 4)} ${d.slice(4, 6)} ${d.slice(6, 8)} ${d.slice(8)}` : v;
  };

  const KEY = 'bellea.guest.v1';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch { return {}; } };
  const remember = (patch) => { try { localStorage.setItem(KEY, JSON.stringify({ ...read(), ...patch })); } catch { /* rien */ } };

  const V = '10.14.1';
  const CDN = `https://www.gstatic.com/firebasejs/${V}/`;
  let fb = null; // promesse partagée : un seul initializeApp même avec des appels simultanés
  function firebase(config) {
    fb = fb || (async () => {
      const [appM, authM, fsM, fnM] = await Promise.all(['app', 'auth', 'firestore', 'functions'].map((m) => import(`${CDN}firebase-${m}.js`)));
      const app = appM.initializeApp(config);
      return { app, authM, fsM, fnM, auth: authM.getAuth(app), db: fsM.getFirestore(app), fns: fnM.getFunctions(app) };
    })();
    fb.catch(() => { fb = null; }); // réseau coupé : on pourra réessayer
    return fb;
  }
  /** Compte anonyme (le même pour la commande et le rendez-vous), sans lecture Firestore. */
  async function signIn(config) {
    const f = await firebase(config);
    if (f.auth.authStateReady) await f.auth.authStateReady();
    const user = f.auth.currentUser || (await f.authM.signInAnonymously(f.auth)).user;
    return { ...f, user };
  }
  /**
   * Profil invité comme dans l'app (user/{uid}, isGuest). Écrit sans être relu :
   * la date de création n'est ajoutée qu'à la première écriture de ce navigateur.
   */
  async function saveProfile(config, p) {
    const f = await signIn(config);
    const { doc, setDoc, serverTimestamp } = f.fsM;
    const userRef = doc(f.db, 'user', f.user.uid);
    const profile = {
      uid: f.user.uid, isGuest: true, origine: 'site',
      nom: p.nom, prenom: p.prenom, display_name: `${p.prenom} ${p.nom}`.trim(),
      phone_number: normPhone(p.tel),
      ...(p.wilaya ? { willaya: p.wilaya } : {}),
      ...(p.commune ? { commune: p.commune } : {}),
    };
    const first = read().uid !== f.user.uid;
    if (first) Object.assign(profile, { email: '', created_time: serverTimestamp() });
    await setDoc(userRef, profile, { merge: true });
    if (first) remember({ uid: f.user.uid });
    return { ...f, userRef };
  }
  return { normPhone, validPhone, fmtPhone, read, remember, firebase, signIn, saveProfile };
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
  const { normPhone, validPhone, fmtPhone } = BelleaGuest;
  const wilayaOf = (name) => D.wilayas.find((w) => w.nom === name) || null;

  // Coordonnées gardées pour la prochaine commande (dans ce navigateur seulement).
  {
    const saved = BelleaGuest.read();
    for (const k of ['prenom', 'nom', 'tel', 'wilaya', 'commune']) if (saved[k] && form[k]) form[k].value = saved[k];
  }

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

  /** Même circuit que l'app pour un invité : compte anonyme, profil, panier, createOrder. */
  async function placeOrder(p, items) {
    const { fsM, fnM, db, fns, userRef } = await BelleaGuest.saveProfile(D.firebase, p);
    const { doc, collection, query, where, getDocs, writeBatch } = fsM;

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
    BelleaGuest.remember({ prenom: p.prenom, nom: p.nom, tel: p.tel, wilaya: p.wilaya, commune: p.commune });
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

// ---------------------------------------------------------------------------
// Rendez-vous à l'institut (mêmes 4 étapes que l'app, sans compte)
// Lectures : prestations dans la page (0). Heures libres rdvPublic/dispo :
// 1 lecture quand une prestation est choisie, gardée 60 s. Rien d'autre,
// sauf si le serveur signale un changement (créneau pris, prestation retirée).
// ---------------------------------------------------------------------------
(() => {
  const dataEl = document.getElementById('rdv-data');
  if (!dataEl) return;
  const D = JSON.parse(dataEl.textContent);
  const S = D.str;
  const $ = (id) => document.getElementById(id);
  const esc = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const { normPhone, validPhone, fmtPhone } = BelleaGuest;
  const flow = $('rdv-flow');
  const form = $('rdv-form');
  const steps = [...flow.querySelectorAll('.rdv-step')];
  const msg = $('rdv-msg');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const locale = D.lang === 'ar' ? 'ar-DZ-u-nu-latn' : 'fr-FR';

  // ---- Heures de l'institut (Algérie, UTC+1 toute l'année), comme l'app.
  const p2 = (n) => String(n).padStart(2, '0');
  const toMin = (h) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(h || '')); return m ? +m[1] * 60 + +m[2] : null; };
  const localNow = () => {
    const d = new Date(Date.now() + 60 * 60000);
    return { key: `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`, min: d.getUTCHours() * 60 + d.getUTCMinutes() };
  };
  const plusDays = (k, n) => {
    const [y, m, d] = k.split('-').map(Number);
    const x = new Date(Date.UTC(y, m - 1, d + n));
    return `${x.getUTCFullYear()}-${p2(x.getUTCMonth() + 1)}-${p2(x.getUTCDate())}`;
  };
  const dateOf = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d, 12)); };
  const fmt = (k, o) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...o }).format(dateOf(k));
  const longDate = (k) => fmt(k, { weekday: 'long', day: 'numeric', month: 'long' });
  const money = (n) => `${Math.round(n).toLocaleString('fr-FR').replace(/[   ]/g, ' ')} ${D.cur}`;
  const prix = (p) => (p.prixMode === 'appel' ? S.appel : S[p.prixMode].replace('{p}', money(p.prix)));
  const duree = (d) => (d < 60 ? `${d} min` : `${Math.floor(d / 60)} h${d % 60 ? ` ${d % 60}` : ''}`);
  const hhmm = (h) => (D.lang === 'ar' ? h : h.replace(/^0(?=\d)/, '').replace(':', '\u00a0h\u00a0').replace(/\u00a0h\u00a000$/, '\u00a0h'));
  const clockSvg = (document.querySelector('.presta-dur svg') || {}).outerHTML || '';

  /** Heures de début possibles (créneaux libres consécutifs fusionnés), comme rdv_rules.js. */
  function startTimes(dayK, free, dur) {
    const now = localNow();
    const list = [...free].sort((a, b) => toMin(a.h) - toMin(b.h));
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const start = toMin(list[i].h);
      if (dayK < now.key || (dayK === now.key && start < now.min + D.preavisMin)) continue;
      let total = list[i].d;
      let end = start + list[i].d;
      for (let j = i + 1; total < dur && j < list.length && toMin(list[j].h) === end; j++) { total += list[j].d; end += list[j].d; }
      if (total >= dur) out.push(list[i]);
    }
    return out;
  }

  // ---- Institut : adresse (réglée dans l'APK admin), carte, itinéraire, agenda.
  const INST = D.institut;
  const normW = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
  {
    // Wilaya saisie au panier différente de celle de l'institut : on le signale tout de suite.
    const w = (BelleaGuest.read().wilaya || '').trim();
    if (w && INST.wilaya && !normW(w).includes(normW(INST.wilaya))) {
      const far = $('rdv-far');
      far.textContent = S.farWarn.replace('{w}', w).replace('{lieu}', INST.lieu);
      far.hidden = false;
    }
  }
  const agendaUrl = (titre, jour, heure, dur) => {
    const s0 = toMin(heure) || 0;
    const hm = (m) => `${p2(Math.floor(m / 60))}${p2(m % 60)}00`;
    const d = jour.replace(/-/g, '');
    const q = new URLSearchParams({
      action: 'TEMPLATE', text: titre, dates: `${d}T${hm(s0)}/${d}T${hm(s0 + (dur || 30))}`, ctz: 'Africa/Algiers',
      location: `${INST.nom}, ${INST.ligne}`, details: S.policy,
    });
    return `https://calendar.google.com/calendar/render?${q}`;
  };
  const instCardHtml = () => (document.querySelector('.inst-card') || {}).outerHTML || '';

  // ---- Firebase : chargé au premier contact avec la liste (téléchargement seul, aucune lecture).
  const warm = () => { BelleaGuest.firebase(D.firebase).catch(() => {}); };
  $('presta-list').addEventListener('pointerdown', warm, { once: true });
  $('presta-list').addEventListener('focusin', warm, { once: true });

  // ---- Heures libres : 1 lecture, gardée 60 s (même dans un autre onglet).
  const DISPO = 'bellea.rdvDispo.v1';
  let dispo = null;
  async function loadDispo(force = false) {
    if (!force) {
      try {
        const c = JSON.parse(sessionStorage.getItem(DISPO) || 'null');
        if (c && Date.now() - c.at < 60000) return (dispo = c.days);
      } catch { /* rien */ }
    }
    const f = await BelleaGuest.signIn(D.firebase);
    const snap = await f.fsM.getDoc(f.fsM.doc(f.db, 'rdvPublic', 'dispo'));
    const raw = (snap.exists() && snap.data().days) || {};
    const days = {};
    for (const [k, v] of Object.entries(raw)) {
      if (Array.isArray(v)) days[k] = v.filter((x) => x && x.id && toMin(x.h) != null).map((x) => ({ id: String(x.id), h: x.h, d: Number(x.d) || 0 }));
    }
    try { sessionStorage.setItem(DISPO, JSON.stringify({ at: Date.now(), days })); } catch { /* rien */ }
    return (dispo = days);
  }
  const dropDispo = () => { dispo = null; try { sessionStorage.removeItem(DISPO); } catch { /* rien */ } };

  // ---- État et navigation entre étapes (le bouton retour du téléphone revient d'une étape).
  const st = { step: 1, presta: null, day: null, slot: null };
  function show(n, { push = true, focus = true } = {}) {
    st.step = n;
    steps.forEach((el) => { el.hidden = Number(el.dataset.step) !== n; });
    $('rdv-done').hidden = true;
    $('rdv-back').hidden = n === 1;
    $('rdv-step-label').textContent = S.step.replace('{n}', n).replace('{label}', S.steps[n - 1]);
    $('rdv-bar').style.width = `${n * 25}%`;
    flow.querySelector('.rdv-progress').hidden = false;
    summary();
    if (push) history.pushState({ rdv: n }, '');
    if (focus) {
      const h = steps[n - 1].querySelector('h2');
      const top = flow.getBoundingClientRect().top + scrollY - 90;
      if (scrollY > top) scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
      h.focus({ preventScroll: true });
    }
  }
  history.replaceState({ rdv: 1 }, '');
  addEventListener('popstate', (e) => {
    const n = e.state && e.state.rdv;
    if (!n) return;
    hideMsg();
    show(Math.min(n, st.slot ? 4 : st.day ? 3 : st.presta ? 2 : 1), { push: false });
  });
  $('rdv-back').addEventListener('click', () => history.back());

  const say = (text) => { msg.textContent = text; msg.hidden = false; };
  const hideMsg = () => { msg.hidden = true; };

  // ---- Récapitulatif (colonne de droite sur ordinateur, étape 4 partout).
  function summary() {
    const rows = [];
    if (st.presta) rows.push([S.lPresta, esc(st.presta.nom), 1], [S.lPrice, prix(st.presta), 0]);
    if (st.day) rows.push([S.lDate, longDate(st.day), 2]);
    if (st.slot) rows.push([S.lHour, `${hhmm(st.slot.h)} · ${duree(st.presta.duree)}`, 3]);
    if (st.slot) rows.push([S.lPlace, `${esc(INST.nom)}, ${esc(INST.ligne)}`, 0]);
    const side = rows.filter((r) => r[0] !== S.lPlace);
    $('rdv-sum').innerHTML = side.length
      ? `<dl>${side.map(([k, v]) => `<div><dt>${k}</dt><dd dir="auto">${v}</dd></div>`).join('')}</dl>`
      : `<p class="muted">${S.sideEmpty}</p>`;
    $('rdv-recap').innerHTML = rows.filter((r) => r[0] !== S.lPrice || st.presta).map(([k, v, step]) =>
      `<div><dt>${k}</dt><dd dir="auto">${v}</dd>${!step ? '<span></span>' : `<button type="button" class="link rdv-edit" data-go="${step}">${S.edit}</button>`}</div>`).join('');
    const note = $('rdv-price-note');
    note.hidden = !st.presta || st.presta.prixMode === 'fixe';
    if (st.presta) note.textContent = st.presta.prixMode === 'appel' ? S.priceCall : S.priceFrom;
  }
  $('rdv-recap').addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]');
    if (b) { hideMsg(); show(Number(b.dataset.go)); }
  });

  // ---- Étape 1 : prestation
  function renderPrestas() {
    $('presta-list').innerHTML = D.presta.map((p, i) => `<li><button type="button" class="presta" data-i="${i}">
      <span class="presta-top"><strong dir="auto">${esc(p.nom)}</strong><span class="presta-price">${prix(p)}</span></span>
      ${p.description ? `<span class="presta-desc" dir="auto">${esc(p.description)}</span>` : ''}
      <span class="presta-dur">${clockSvg}${duree(p.duree)}</span></button></li>`).join('');
  }
  function pickPresta(p) {
    st.presta = p; st.day = null; st.slot = null;
    flow.querySelectorAll('.presta').forEach((b) => b.setAttribute('aria-pressed', String(D.presta[b.dataset.i] === p)));
    hideMsg();
    show(2);
    renderDays();
  }
  $('presta-list').addEventListener('click', (e) => {
    const b = e.target.closest('.presta');
    if (b) pickPresta(D.presta[Number(b.dataset.i)]);
  });

  // ---- Étape 2 : jour (seulement les jours avec au moins une heure possible)
  async function renderDays(force = false) {
    const box = $('rdv-days');
    box.setAttribute('aria-busy', 'true');
    box.innerHTML = `<div class="rdv-loading"><span></span><span></span><span></span><p>${S.loading}</p></div>`;
    try { await loadDispo(force); } catch (e) {
      console.error(e);
      box.removeAttribute('aria-busy');
      box.innerHTML = `<div class="rdv-empty"><p>${S.errors.dispo}</p><button type="button" class="btn btn-primary" data-retry>${S.retry}</button></div>`;
      return;
    }
    box.removeAttribute('aria-busy');
    const now = localNow();
    const last = plusDays(now.key, D.horizonJours);
    const days = Object.keys(dispo).filter((k) => k >= now.key && k <= last).sort()
      .map((k) => [k, startTimes(k, dispo[k], st.presta.duree).length]).filter(([, n]) => n > 0);
    if (!days.length) {
      box.innerHTML = `<div class="rdv-empty"><p>${S.noSlot}</p>${D.presta.length > 1 ? `<button type="button" class="btn btn-ghost" data-go="1">${S.otherPresta}</button>` : ''}</div>`;
      return;
    }
    const tomorrow = plusDays(now.key, 1);
    const first = startTimes(days[0][0], dispo[days[0][0]], st.presta.duree)[0];
    const firstDay = days[0][0] === now.key ? S.today : days[0][0] === tomorrow ? S.tomorrow : longDate(days[0][0]);
    const quick = `<button type="button" class="rdv-first" data-first-day="${days[0][0]}" data-first-id="${esc(first.id)}">
        <span>${S.first}</span><strong>${firstDay} · ${hhmm(first.h)}</strong></button>`;
    const months = new Map();
    for (const d of days) {
      const m = d[0].slice(0, 7);
      if (!months.has(m)) months.set(m, []);
      months.get(m).push(d);
    }
    box.innerHTML = quick + [...months].map(([m, list]) => `<h3 class="rdv-month">${fmt(`${m}-01`, { month: 'long', year: 'numeric' })}</h3>
      <ul class="rdv-days" role="list">${list.map(([k, n]) => `<li><button type="button" class="rdv-day" data-day="${k}" aria-pressed="${k === st.day}">
        <span class="d-wd">${k === now.key ? S.today : k === tomorrow ? S.tomorrow : fmt(k, { weekday: 'short' })}</span>
        <span class="d-num">${fmt(k, { day: 'numeric' })}</span>
        <span class="d-mon">${fmt(k, { month: 'short' })}</span>
        <span class="d-n">${n === 1 ? S.oneHour : S.hours.replace('{n}', n)}</span>
      </button></li>`).join('')}</ul>`).join('');
  }
  $('rdv-days').addEventListener('click', (e) => {
    if (e.target.closest('[data-retry]')) return renderDays(true);
    if (e.target.closest('[data-go="1"]')) return show(1);
    const q = e.target.closest('.rdv-first');
    if (q) {
      st.day = q.dataset.firstDay;
      st.slot = (dispo[st.day] || []).find((x) => x.id === q.dataset.firstId);
      hideMsg();
      show(4);
      if (!form.prenom.value) form.prenom.focus({ preventScroll: true });
      return;
    }
    const b = e.target.closest('.rdv-day');
    if (!b) return;
    st.day = b.dataset.day; st.slot = null;
    hideMsg();
    show(3);
    renderHours();
  });

  // ---- Étape 3 : heure (Matin / Après-midi / Soir)
  function renderHours() {
    const times = startTimes(st.day, dispo[st.day] || [], st.presta.duree);
    if (!times.length) return false;
    const groups = [[S.morning, (m) => m < 720], [S.afternoon, (m) => m >= 720 && m < 1020], [S.evening, (m) => m >= 1020]];
    $('rdv-hours').innerHTML = `<p class="rdv-hours-day">${longDate(st.day)}</p>` + groups.map(([label, test]) => {
      const list = times.filter((x) => test(toMin(x.h)));
      return list.length ? `<h3 class="rdv-period">${label}</h3><ul class="rdv-times" role="list">${list.map((x) =>
        `<li><button type="button" class="rdv-time" data-id="${esc(x.id)}" aria-pressed="${st.slot && st.slot.id === x.id}">${x.h}</button></li>`).join('')}</ul>` : '';
    }).join('');
    return true;
  }
  $('rdv-hours').addEventListener('click', (e) => {
    const b = e.target.closest('.rdv-time');
    if (!b) return;
    st.slot = (dispo[st.day] || []).find((x) => x.id === b.dataset.id);
    hideMsg();
    show(4);
    if (!form.prenom.value) form.prenom.focus({ preventScroll: true });
  });

  // ---- Étape 4 : coordonnées (gardées avec celles du panier) et envoi
  {
    const saved = BelleaGuest.read();
    for (const k of ['prenom', 'nom', 'tel']) if (saved[k]) form[k].value = k === 'tel' ? fmtPhone(saved[k]) : saved[k];
  }
  function checkField(el) {
    const v = el.value.trim();
    const bad = el.name === 'tel' ? !validPhone(v) : el.required && v.length < 2;
    const box = el.closest('.fld');
    const err = box.querySelector('.fld-err');
    box.classList.toggle('bad', bad);
    el.setAttribute('aria-invalid', String(bad));
    err.hidden = !bad;
    err.textContent = bad ? (el.name === 'tel' ? S.errors['profil-incomplet'] : S.required) : '';
    return !bad;
  }
  form.cango.addEventListener('change', () => { if (form.cango.checked) $('r-cango-err').hidden = true; });
  for (const el of [form.prenom, form.nom, form.tel]) {
    el.addEventListener('blur', () => { if (el.value.trim()) checkField(el); if (el.name === 'tel') el.value = fmtPhone(el.value.trim()); });
    el.addEventListener('input', () => { if (el.closest('.fld').classList.contains('bad')) checkField(el); });
  }

  const REASONS = ['deja-pris', 'trop-tard', 'prestation-indisponible', 'ferme', 'limite', 'profil-incomplet', 'blocked', 'statut-change', 'introuvable', 'jour-meme', 'absences'];
  const reasonOf = (e) => {
    const r = (e && e.details && e.details.reason) || (e && e.message) || '';
    if (REASONS.includes(r)) return r;
    return /network|unavailable|deadline|offline|failed to fetch/i.test(`${e && e.code} ${r}`) ? 'network' : 'internal';
  };

  let busy = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    hideMsg();
    const bad = [form.prenom, form.nom, form.tel].filter((el) => !checkField(el));
    const goOk = form.cango.checked;
    $('r-cango-err').hidden = goOk;
    if (bad.length) { bad[0].focus(); return; }
    if (!goOk) { form.cango.focus(); return; }
    const p = { prenom: form.prenom.value.trim(), nom: form.nom.value.trim(), tel: form.tel.value.trim() };
    BelleaGuest.remember({ prenom: p.prenom, nom: p.nom, tel: p.tel });
    const btn = $('rdv-submit');
    busy = true; btn.disabled = true; btn.textContent = S.sending;
    try {
      const f = await BelleaGuest.saveProfile(D.firebase, p);
      const call = f.fnM.httpsCallable(f.fns, 'rdvReserver', { timeout: 30000 });
      let res;
      try {
        res = (await call({ jour: st.day, slotId: st.slot.id, prestation: st.presta.nom, note: form.note.value.trim() })).data || {};
      } catch (err) {
        // Réponse perdue (réseau) : la demande a peut-être été enregistrée.
        // On vérifie une fois avant d'afficher une erreur (le serveur accepte
        // aussi qu'on renvoie la même demande sans la doubler).
        if (!['network', 'internal'].includes(reasonOf(err))) throw err;
        const snap = await f.fsM.getDoc(f.fsM.doc(f.db, 'rdvClient', f.user.uid)).catch(() => null);
        const e = snap && snap.exists() ? (snap.data().items || {})[`${st.day}_${st.slot.id}`] : null;
        if (!e || !['demande', 'confirme'].includes(e.statut)) throw err;
        res = { slotId: st.slot.id, heure: e.heure, duree: e.duree };
      }
      dropDispo();
      const item = { jour: st.day, slotId: res.slotId || st.slot.id, heure: res.heure || st.slot.h, duree: res.duree || st.presta.duree, prestation: st.presta.nom, prix: prix(st.presta), at: Date.now() };
      saveMine([...readMine().filter((x) => !(x.jour === item.jour && x.slotId === item.slotId)), item]);
      done(item, p.tel);
    } catch (err) {
      console.error(err);
      await handleError(reasonOf(err));
    } finally {
      busy = false; btn.disabled = false; btn.textContent = S.submit;
    }
  });

  async function handleError(r) {
    if (r === 'deja-pris' || r === 'trop-tard') {
      try { await loadDispo(true); } catch { /* affiché plus bas */ }
      st.slot = null;
      if (dispo && renderHours()) { show(3); say(S.errors[r]); }
      else { st.day = null; show(2); await renderDays(); say(S.errors['jour-plein']); }
      return;
    }
    if (r === 'prestation-indisponible') {
      // Seul cas où les prestations sont relues (1 lecture) : la liste a changé côté institut.
      try {
        const f = await BelleaGuest.signIn(D.firebase);
        const snap = await f.fsM.getDoc(f.fsM.doc(f.db, 'rdvPublic', 'catalogue'));
        const c = snap.exists() ? snap.data() : {};
        if (c.ouvert === false) return closed();
        D.presta = (Array.isArray(c.prestations) ? c.prestations : []).filter((x) => x && x.nom).map((x) => ({
          nom: String(x.nom), duree: Number(x.duree) || 30, description: String(x.description || ''),
          prixMode: ['fixe', 'apartir', 'appel'].includes(x.prixMode) && (x.prixMode === 'appel' || x.prix > 0) ? x.prixMode : 'appel', prix: Number(x.prix) || 0,
        }));
        if (!D.presta.length) return closed();
        renderPrestas();
      } catch { /* liste actuelle gardée */ }
      st.presta = st.day = st.slot = null;
      show(1); say(S.errors[r]);
      return;
    }
    if (r === 'ferme') return closed();
    if (r === 'profil-incomplet') { checkField(form.tel); form.tel.focus(); return; }
    say(S.errors[r] || S.errors.internal);
    msg.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
  }

  function closed() {
    steps.forEach((el) => { el.hidden = true; });
    flow.querySelector('.rdv-progress').hidden = true;
    const d = $('rdv-done');
    d.hidden = false;
    d.innerHTML = `<h2>${S.closedH}</h2><p>${S.errors.ferme}</p>${document.querySelector('.rdv-app .btn').outerHTML.replace('btn-ghost btn-small', 'btn-primary')}`;
  }

  function done(item, tel) {
    steps.forEach((el) => { el.hidden = true; });
    flow.querySelector('.rdv-progress').hidden = true;
    const d = $('rdv-done');
    const play = document.querySelector('.rdv-app a.btn');
    d.innerHTML = `<div class="done-mark">${document.querySelector('.rdv-trust svg').outerHTML}</div>
      <h2>${S.okH}</h2>
      <p class="done-call">${S.okCall.replace('{tel}', `<strong dir="ltr">${esc(fmtPhone(tel))}</strong>`)}</p>
      <dl class="rdv-recap done-recap">
        <div><dt>${S.lPresta}</dt><dd dir="auto">${esc(item.prestation)}</dd></div>
        <div><dt>${S.lDate}</dt><dd>${longDate(item.jour)}</dd></div>
        <div><dt>${S.lHour}</dt><dd>${hhmm(item.heure)}</dd></div>
        <div><dt>${S.lPrice}</dt><dd>${item.prix}</dd></div>
      </dl>
      ${instCardHtml()}
      <p class="done-agenda"><a class="btn btn-ghost" href="${esc(agendaUrl(`${item.prestation} · ${INST.nom}`, item.jour, item.heure, item.duree))}" target="_blank" rel="noopener">${S.agenda}</a></p>
      <p class="rdv-notice">${S.notice} ${S.policy}</p>
      <div class="done-app">
        <strong>${S.okAppH}</strong><span>${S.okAppP}</span>
        ${play ? play.outerHTML.replace('btn-ghost btn-small', 'btn-primary') : ''}
      </div>
      <div class="done-actions"><a class="btn btn-ghost" href="${esc(D.shop)}">${S.okShop}</a><button type="button" class="link" data-again>${S.okAgain}</button></div>`;
    d.hidden = false;
    d.focus({ preventScroll: true });
    scrollTo({ top: flow.getBoundingClientRect().top + scrollY - 90, behavior: reduced ? 'auto' : 'smooth' });
    st.presta = st.day = st.slot = null;
    form.cango.checked = false;
    summary();
    $('rdv-mine').hidden = true; // déjà résumée ici ; la liste revient pour un autre rendez-vous
  }
  $('rdv-done').addEventListener('click', (e) => {
    if (e.target.closest('[data-again]')) { flow.querySelectorAll('.presta').forEach((b) => b.removeAttribute('aria-pressed')); renderMine(); show(1); }
  });

  // ---- Demandes envoyées depuis ce navigateur (gardées ici : aucune lecture),
  // annulables comme dans l'app tant que le rendez-vous n'a pas commencé.
  const MINE = 'bellea.rdv.v1';
  const readMine = () => { try { return JSON.parse(localStorage.getItem(MINE) || '[]'); } catch { return []; } };
  const saveMine = (l) => { try { localStorage.setItem(MINE, JSON.stringify(l)); } catch { /* rien */ } };
  const upcomingOf = (l) => {
    const now = localNow();
    return l.filter((x) => x.jour > now.key || (x.jour === now.key && toMin(x.heure) > now.min));
  };
  let statuts = null; // rdvClient/{uid}.items, lu une fois par visite
  async function loadStatuts() {
    if (!upcomingOf(readMine()).length) return;
    try {
      const f = await BelleaGuest.signIn(D.firebase);
      const snap = await f.fsM.getDoc(f.fsM.doc(f.db, 'rdvClient', f.user.uid));
      statuts = snap.exists() ? snap.data().items || {} : {};
      // L'institut a pu déplacer l'heure : on garde la version à jour.
      saveMine(readMine().map((x) => {
        const e = statuts[`${x.jour}_${x.slotId}`];
        return e ? { ...x, heure: e.heure || x.heure, duree: e.duree || x.duree } : x;
      }));
      renderMine();
    } catch (e) { console.error(e); /* affichage sans statut */ }
  }
  /** Même règle que rdvAnnuler : confirmé et le jour même → téléphone seulement. */
  const lockedToday = (x, statut) => statut === 'confirme' && x.jour === localNow().key;

  function renderMine(note = '') {
    const list = upcomingOf(readMine())
      .map((x) => ({ ...x, statut: statuts ? (statuts[`${x.jour}_${x.slotId}`] || {}).statut || null : 'demande' }))
      .filter((x) => x.statut !== 'annuleClient' && !(statuts && !x.statut))
      .sort((a, b) => (a.jour + a.heure).localeCompare(b.jour + b.heure));
    if (statuts) saveMine(readMine().filter((x) => list.some((y) => y.jour === x.jour && y.slotId === x.slotId) || !upcomingOf([x]).length));
    const box = $('rdv-mine');
    box.hidden = !list.length && !note;
    const tel = INST.tel ? `<a class="btn btn-primary btn-small" href="tel:${esc(INST.tel)}">${S.callInst}</a>` : `<span class="muted">${S.callNoTel}</span>`;
    box.innerHTML = (list.length ? `<h2>${S.mineH}</h2><ul role="list">${list.map((x, i) => {
      const locked = lockedToday(x, x.statut);
      const active = ['demande', 'confirme'].includes(x.statut);
      return `<li>
      <div><strong dir="auto">${esc(x.prestation)}</strong><span>${longDate(x.jour)} · ${hhmm(x.heure)}</span>
        <em class="st-${esc(x.statut)}">${statuts ? S.st[x.statut] || '' : S.mineSt}</em>
        ${locked ? `<small>${S.todayLocked}</small>` : ''}</div>
      <div class="mine-act">${locked ? tel : active ? `<button type="button" class="link rdv-cancel" data-i="${i}">${S.cancel}</button>` : ''}</div></li>`;
    }).join('')}</ul>
      <p class="mine-place">${esc(INST.nom)}, <span dir="auto">${esc(INST.ligne)}</span> · <a class="link" href="https://www.google.com/maps/dir/?api=1&amp;destination=${INST.lat},${INST.lng}" target="_blank" rel="noopener">${S.itin}</a></p>` : '')
      + (note ? `<p class="rdv-mine-note" role="status">${note}</p>` : '');
    box.list = list;
  }
  $('rdv-mine').addEventListener('click', async (e) => {
    const b = e.target.closest('.rdv-cancel');
    if (!b || b.disabled) return;
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = S.cancelSure; b.classList.add('danger'); return; }
    const x = $('rdv-mine').list[Number(b.dataset.i)];
    b.disabled = true; b.textContent = S.sending;
    try {
      const f = await BelleaGuest.signIn(D.firebase);
      await f.fnM.httpsCallable(f.fns, 'rdvAnnuler', { timeout: 30000 })({ jour: x.jour, slotId: x.slotId });
      saveMine(readMine().filter((y) => !(y.jour === x.jour && y.slotId === x.slotId)));
      dropDispo();
      renderMine(S.cancelled);
    } catch (err) {
      console.error(err);
      const r = reasonOf(err);
      if (r === 'introuvable' || r === 'statut-change' || r === 'trop-tard') saveMine(readMine().filter((y) => !(y.jour === x.jour && y.slotId === x.slotId)));
      if (r === 'jour-meme' && statuts) statuts[`${x.jour}_${x.slotId}`] = { ...(statuts[`${x.jour}_${x.slotId}`] || {}), statut: 'confirme' };
      renderMine(S.errors[r] || S.errors.internal);
    }
  });

  renderMine();
  loadStatuts();
  // Lien direct depuis l'accueil : /rendez-vous/?p=<prestation>
  const want = new URLSearchParams(location.search).get('p');
  const pre = want && D.presta.find((x) => x.nom === want);
  if (pre) { warm(); pickPresta(pre); }
})();
