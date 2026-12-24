#!/usr/bin/env node
// Génère le site Bellea dans « dist/ ».
//
//   npm run build           → lit le catalogue dans Firebase (lecture publique)
//   npm run build:exemple   → utilise data/exemple-produits.json (sans réseau)
//
// Toutes les pages partagent la même mise en page (layout) : en-tête, pied de
// page et liens Google Play sont définis une seule fois, ici.

import { mkdir, rm, cp, writeFile, readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { LANGS, textes } from './textes.mjs';
import { quizData, skinLabel } from './quiz.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const SAMPLE = process.argv.includes('--exemple');
// Préfixe des adresses quand le site n'est pas à la racine du domaine
// (ex. « /home » sur belleaapp.github.io/home avant le branchement de bellea.store).
// Fourni par GitHub Actions (configure-pages) ; vide avec un domaine personnalisé.
const BASE = (process.env.BASE_PATH || '').replace(/\/$/, '');

// ---------------------------------------------------------------------------
// Réglages
// ---------------------------------------------------------------------------
const SITE = {
  url: 'https://bellea.store',
  name: 'Bellea',
  package: 'com.pharmalium.bellea',
  firebaseProject: 'dercomia-c300b',
  freeShipping: 15000, // = OrderRules.freeShippingThreshold dans l'app
  cgu: 'https://belleaapp.github.io/CGU-et-la-Politique-de-Confidentialit-/',
  deleteAccount: 'https://belleaapp.github.io/Suppression-de-compte/',
  year: new Date().getFullYear(),
  // Configuration web publique de Firebase (la même que l'app, lib/backend/firebase/firebase_config.dart).
  // Ce n'est pas un secret : l'accès est protégé par les règles Firestore et la fonction createOrder.
  firebase: {
    apiKey: 'AIzaSyC2iMh411XqKJA5waFFUz9yNy7nxjCw-dc',
    authDomain: 'dercomia-c300b.firebaseapp.com',
    projectId: 'dercomia-c300b',
    storageBucket: 'dercomia-c300b.firebasestorage.app',
    messagingSenderId: '843006938493',
    appId: '1:843006938493:web:ee7fcf12b1e0fd67d85014',
  },
};

/** Lien Google Play avec la source (visible dans la Play Console > Acquisition). */
const play = (medium) =>
  `https://play.google.com/store/apps/details?id=${SITE.package}&referrer=${encodeURIComponent(`utm_source=bellea.store&utm_medium=${medium}`)}`;

// ---------------------------------------------------------------------------
// Outils
// ---------------------------------------------------------------------------
const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtNum = (n) => Math.round(n).toLocaleString('fr-FR').replace(/[\u202f\u00a0 ]/g, '\u202f');
const daFor = (lang) => (n) => `${fmtNum(n)}\u00a0${lang === 'ar' ? 'دج' : 'DA'}`;
const norm = (s = '') => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const clip = (s = '', n = 155) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s);
const fullName = (p) => (norm(p.nom).startsWith(norm(p.marque)) ? p.nom : `${p.marque} ${p.nom}`.trim());
const FALLBACK_IMG = '/assets/img/bellea_pipette_b.svg';
const productPath = (p) => `/${p.type === 'parfum' ? 'parfum' : 'produit'}/${encodeURIComponent(p.id)}/`;

const icon = {
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.4"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  cartPlus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h2l2.2 10.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L20.5 9"/><circle cx="9.5" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/><path d="M14 3.5v5M11.5 6h5"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11 12 4l8 7v8.5a1 1 0 0 1-1 1h-4.5V15h-5v5.5H5a1 1 0 0 1-1-1Z"/></svg>',
  store: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5 5.5 4h13L20 9.5M4 9.5h16M4 9.5c0 1.4 1.1 2.5 2.7 2.5s2.6-1.1 2.6-2.5c0 1.4 1.1 2.5 2.7 2.5s2.7-1.1 2.7-2.5c0 1.4 1 2.5 2.6 2.5S20 10.9 20 9.5M5.5 12v8h13v-8"/></svg>',
  flower: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="9" r="2.2"/><path d="M12 6.8c0-2 1-3.3 2.4-3.3s2.3 1.6 1.4 3.2c1.8-.6 3.2.4 3 1.9-.2 1.5-1.8 2.2-3.6 1.6 1.2 1.4.9 3.2-.6 3.6S12 13.2 12 11.2c0 2-1.2 2.9-2.6 2.6s-1.8-2.2-.6-3.6c-1.8.6-3.4-.1-3.6-1.6s1.2-2.5 3-1.9c-.9-1.6 0-3.2 1.4-3.2S12 4.8 12 6.8Z"/><path d="M12 14v6.5M12 18c-1.5-1.8-3.5-2.3-5-2 .4 2 2.4 3.2 5 3M12 18c1.5-1.8 3.5-2.3 5-2-.4 2-2.4 3.2-5 3"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2H4.5Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c.7-3.8 3.4-6 7-6s6.3 2.2 7 6"/><path d="m15.5 4.5 4 4M19.5 4.5l-4 4"/></svg>',
  bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 8Z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/></svg>',
  pharmacist: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="7.5" r="3.5"/><path d="M5 20.5c.6-3.6 3.4-6 7-6s6.4 2.4 7 6"/><path d="M12 15.5v3M10.5 17h3"/></svg>',
  globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5S9.6 5.9 12 3.5Z"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 4.5 6v5.5c0 4.6 3.1 8 7.5 9.5 4.4-1.5 7.5-4.9 7.5-9.5V6L12 3Z"/><path d="m8.8 12 2.2 2.2 4.3-4.4"/></svg>',
  refund: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/><path d="M12 8v8M14.2 9.6c-.4-.7-1.2-1.1-2.2-1.1-1.3 0-2.2.7-2.2 1.7 0 2.3 4.6 1.2 4.6 3.6 0 1-1 1.8-2.4 1.8-1.1 0-2-.5-2.4-1.3"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12.5a7.5 7.5 0 0 1-11.2 6.5L4 20l1.1-4.3A7.5 7.5 0 1 1 20 12.5Z"/><path d="M9 11h6M9 14h4"/></svg>',
  truck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h11v10H3zM14 9h4l3 3.5V16h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/></svg>',
  cash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3.5 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>',
  gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8S10.5 3.5 8 4.5 9 8 12 8Zm0 0s1.5-4.5 4-3.5S15 8 12 8Z"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  cart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h2l2.2 10.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L21 8H6.2"/><circle cx="9.5" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>',
  close: '<svg class="i-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  menu: '<svg class="i-menu" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  filter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>',
  flask: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 3h5M10 3v6.5L5 18.5A1.7 1.7 0 0 0 6.5 21h11a1.7 1.7 0 0 0 1.5-2.5L14 9.5V3"/><path d="M7.5 15h9"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  drop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3s6 6.4 6 11a6 6 0 0 1-12 0c0-4.6 6-11 6-11Z"/></svg>',
};

// ---------------------------------------------------------------------------
// Catalogue
// ---------------------------------------------------------------------------
async function loadProducts() {
  const list = SAMPLE
    ? JSON.parse(await readFile(path.join(ROOT, 'data/exemple-produits.json'), 'utf8')).produits
    : await loadFirestoreProducts();
  return normalize(list);
}

async function loadFirestoreProducts() {
  const [soins, parfums] = await Promise.all([
    firestoreQuery('produit', [eq('disponible', true), eq('loyaltyProd', false)]),
    firestoreQuery('Parfum', [eq('disponible', true)]),
  ]);
  const list = [
    ...soins.map((d) => ({
      id: d.id, type: 'soin',
      nom: d.nomP, marque: d.marque, image: d.photoP, mini: d.photoMini, ...avisFields(d),
      prix: d.price, ancienPrix: d.oldPrice,
      effet: d.effetPrincipal, forme: d.forme, volume: d.VolumePoid, unite: d.unite,
      typeDePeau: d.TypeDePeau || [], points: d.fPoints,
      description: d.description, utilisation: d.utilisation, ingredient: d.ingredient,
      ...saleFields(d),
    })),
    ...parfums.map((d) => ({
      id: d.id, type: 'parfum',
      nom: d.nomP, marque: d.marque, image: d.photoP, mini: d.photoMini, ...avisFields(d),
      prix: d.price, ancienPrix: d.oldPrice,
      version: d.VersionParfum, pourQui: d.pourQui, volume: d.VolumePoid, unite: d.unite,
      auMl: Array.isArray(d.FractValu) && d.FractValu.length > 0, points: d.fPoints,
      description: d.description, utilisation: d.utilisation, ingredient: d.ingredient,
      ...saleFields(d),
    })),
  ];
  return list;
}

/**
 * Nom de produit avec une majuscule au début de chaque mot (comme l'app) :
 * « gel moussant anti-imperfections » → « Gel Moussant Anti-Imperfections ».
 * Le reste du mot n'est pas touché (MYSLF, B5, SPF restent tels quels) ;
 * les unités restent en minuscules (50 ml, 30 g).
 */
const UNITES = new Set(['ml', 'cl', 'l', 'g', 'mg', 'kg', 'oz', 'x']);
function titreProduit(s) {
  return String(s ?? '').trim().replace(/\s+/g, ' ').split(' ').map((w) => {
    const low = w.toLowerCase();
    if (UNITES.has(low)) return low;
    if (low === 'spf') return 'SPF';
    return w.replace(/(^|[-/(«"])(\p{Ll})/gu, (_, a, c) => a + c.toUpperCase());
  }).join(' ');
}

/**
 * Avis vérifiés publiés par l'équipe (logiciel PC), déjà sur la fiche
 * produit : aucune lecture en plus. Voir firebase/functions/avis_rules.js.
 */
function avisFields(d) {
  const nb = Number(d.avisNb) || 0;
  const apercu = (Array.isArray(d.avisApercu) ? d.avisApercu : [])
    .filter((a) => a && Number(a.note) >= 1 && Number(a.note) <= 5)
    .map((a) => ({ nom: String(a.n || '').trim(), wilaya: String(a.w || '').trim(), note: Math.round(Number(a.note)), texte: String(a.t || '').trim(), photo: String(a.ph || ''), date: a.d || '' }));
  return { avisNb: nb, avisMoy: nb > 0 ? Math.round(((Number(d.avisSomme) || 0) / nb) * 10) / 10 : 0, avis: apercu };
}

function normalize(list) {
  return list
    .filter((p) => p.nom && Number(p.prix) > 0)
    .map((p) => ({
      ...p,
      nom: titreProduit(p.nom),
      marque: String(p.marque || '').trim(),
      image: p.image && /^(https?:\/\/|\/assets\/)/.test(p.image) ? p.image : FALLBACK_IMG,
      // Miniature des listes (≈ 480 px, créée par le logiciel PC) : pages plus légères.
      mini: p.mini && /^https:\/\//.test(p.mini) ? p.mini : '',
      avisNb: Number(p.avisNb) || 0,
      avisMoy: Number(p.avisMoy) || 0,
      avis: Array.isArray(p.avis) ? p.avis : [],
      prix: Number(p.prix),
      ancienPrix: Number(p.ancienPrix) || 0,
      points: Number(p.points) || 0,
      volume: Number(p.volume) || 0,
      vente: p.vente || 'entier',
      fractions: p.fractions || [],
      marge: Number(p.marge) || 1,
    }))
    // Un produit « fraction seulement » sans fraction utilisable ne peut pas être commandé ici.
    .map((p) => (p.vente === 'fraction' && !p.fractions.length ? { ...p, vente: 'aucune' } : p));
}

// ---------------------------------------------------------------------------
// Vente (mêmes règles que firebase/functions/order_rules.js)
// ---------------------------------------------------------------------------
/** « Par Fraction », « Les deux »… → entier | fraction | les-deux. Vide = entier. */
function saleTypeOf(raw) {
  const t = String(raw || '').trim().toLowerCase();
  if (!t) return 'entier';
  if (t.includes('deux')) return 'les-deux';
  if (t.includes('fraction')) return 'fraction';
  if (t.includes('entier')) return 'entier';
  return 'les-deux';
}
const parseFraction = (label) => {
  const n = parseFloat(String(label ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};
function saleFields(d) {
  const labels = d.FracValu || d.FractValu || [];
  const fractions = (Array.isArray(labels) ? labels : [])
    .map((label) => ({ label: String(label).trim(), value: parseFraction(label) }))
    .filter((f) => f.value !== null && f.value < (Number(d.VolumePoid) || Infinity));
  return {
    vente: saleTypeOf(d.TypeDeVente),
    fractions,
    marge: d.marge,
    livraisonOfferte: d.livraisonOfferte === true,
    surCommande: d.surCommande === true,
  };
}

/** Wilayas et tarifs de livraison (collection `wilaya`), triées par numéro. */
async function loadWilayas() {
  const rows = SAMPLE
    ? JSON.parse(await readFile(path.join(ROOT, 'data/exemple-wilayas.json'), 'utf8')).wilayas
    : await firestoreQuery('wilaya', []);
  return rows
    .filter((w) => String(w.wilaya || '').trim())
    .map((w) => ({
      code: String(w.code ?? '').trim(),
      nom: String(w.wilaya).trim(),
      domicile: Number(w.fraisDomicile) || 0,
      bureau: Number(w.fraisLiv) || 0,
    }))
    .sort((a, b) => (parseInt(a.code, 10) || 99) - (parseInt(b.code, 10) || 99) || a.nom.localeCompare(b.nom, 'fr'));
}

/**
 * Prestations de l'institut (rdvPublic/catalogue, publié par les fonctions rdv*).
 * Lu une fois à la construction : les visiteurs n'en font aucune lecture.
 * Ce document n'est lisible que par un compte connecté : on ouvre un compte
 * anonyme le temps de la lecture, puis on le supprime.
 * En cas d'échec, la page de rendez-vous renvoie vers l'app (le site se construit quand même).
 */
const DEFAULT_INSTITUT = { nom: 'Institut Bellea', adresse: '', ville: 'Sig', wilaya: 'Mascara', lat: 35.5283, lng: -0.1906, tel: '', precis: false };
function cleanInstitut(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const t = (v, max) => String(v ?? '').trim().slice(0, max);
  const lat = Number(r.lat);
  const lng = Number(r.lng);
  const pos = Number.isFinite(lat) && Number.isFinite(lng) && lat && lng && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  return {
    nom: t(r.nom, 60) || DEFAULT_INSTITUT.nom,
    adresse: t(r.adresse, 120),
    ville: t(r.ville, 40) || DEFAULT_INSTITUT.ville,
    wilaya: t(r.wilaya, 40) || DEFAULT_INSTITUT.wilaya,
    lat: pos ? lat : DEFAULT_INSTITUT.lat,
    lng: pos ? lng : DEFAULT_INSTITUT.lng,
    tel: t(r.tel, 20).replace(/[^\d+]/g, ''),
    precis: !!pos && r.precis !== false,
  };
}
const villeWilaya = (i) => (i.wilaya && i.wilaya !== i.ville ? `${i.ville} (${i.wilaya})` : i.ville);
const institutLigne = (i) => [i.adresse, villeWilaya(i)].filter(Boolean).join(', ');

/**
 * Petite carte sans script ni clé : tuiles OpenStreetMap posées en grille,
 * le point au centre du cadre. 8 tuiles (4 × 2), chargées seulement à l'affichage.
 */
function miniMap(i, lang, cls = '') {
  const z = 15;
  const n = 2 ** z;
  const px = ((i.lng + 180) / 360) * n * 256;
  const r = (i.lat * Math.PI) / 180;
  const py = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n * 256;
  const fx = px / 256 - Math.floor(px / 256);
  const fy = py / 256 - Math.floor(py / 256);
  const tx0 = Math.floor(px / 256) - (fx < 0.5 ? 2 : 1);
  const ty0 = Math.floor(py / 256) - (fy < 0.5 ? 1 : 0);
  const ox = Math.round(px - tx0 * 256);
  const oy = Math.round(py - ty0 * 256);
  const tiles = [];
  for (let y = 0; y < 2; y++) for (let x = 0; x < 4; x++) {
    tiles.push(`<img src="https://tile.openstreetmap.org/${z}/${tx0 + x}/${ty0 + y}.png" alt="" width="256" height="256" loading="lazy" decoding="async" style="left:${x * 256}px;top:${y * 256}px">`);
  }
  const R = T[lang].rdv;
  return `<a class="minimap ${cls}" href="https://www.google.com/maps/search/?api=1&amp;query=${i.lat},${i.lng}" target="_blank" rel="noopener" aria-label="${esc(R.seeMap)} : ${esc(institutLigne(i))}">
  <span class="mm-tiles" style="left:calc(50% - ${ox}px);top:calc(50% - ${oy}px)">${tiles.join('')}</span>
  <span class="mm-pin">${icon.pin}</span>
  <span class="mm-credit">© OpenStreetMap</span>
</a>`;
}

/** Carte « Où se trouve l'institut » (nom, adresse, petite carte, itinéraire). */
function institutCard(lang, i, { map = true, cls = '' } = {}) {
  const R = T[lang].rdv;
  return `<div class="inst-card ${cls}">
  <div class="inst-head">${icon.pin}<div><strong dir="auto">${esc(i.nom)}</strong><span dir="auto">${esc(institutLigne(i))}</span>${i.precis ? '' : `<em>${R.approx}</em>`}</div></div>
  ${map ? miniMap(i, lang) : ''}
  <a class="link inst-itin" href="https://www.google.com/maps/dir/?api=1&amp;destination=${i.lat},${i.lng}" target="_blank" rel="noopener">${R.itin}</a>
</div>`;
}

async function loadRdv() {
  const clean = (c) => {
    const modes = ['fixe', 'apartir', 'appel'];
    const prestations = (Array.isArray(c && c.prestations) ? c.prestations : [])
      .map((p) => {
        const prix = Math.max(0, Math.round(Number(p.prix) || 0));
        let prixMode = modes.includes(p.prixMode) ? p.prixMode : 'appel';
        if (prixMode !== 'appel' && !prix) prixMode = 'appel';
        return { nom: String(p.nom || '').trim(), duree: Number(p.duree) || 30, description: String(p.description || '').trim(), prixMode, prix: prixMode === 'appel' ? 0 : prix };
      })
      .filter((p) => p.nom);
    return { actif: !(c && c.actif === false), ouvert: c && c.ouvert !== false, prestations, preavisMin: Number(c && c.preavisMin) || 60, horizonJours: Number(c && c.horizonJours) || 45, institut: cleanInstitut(c && c.institut) };
  };
  if (SAMPLE) return clean(JSON.parse(await readFile(path.join(ROOT, 'data/exemple-rdv.json'), 'utf8')));
  const key = SITE.firebase.apiKey;
  let token = null;
  try {
    const su = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${key}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }),
    });
    if (!su.ok) throw new Error(`connexion anonyme ${su.status}`);
    token = (await su.json()).idToken;
    const res = await fetch(`https://firestore.googleapis.com/v1/projects/${SITE.firebaseProject}/databases/(default)/documents/rdvPublic/catalogue`, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (res.status === 404) { console.warn('Rendez-vous : rdvPublic/catalogue absent (enregistrer une fois les prestations dans le logiciel).'); return null; }
    if (!res.ok) throw new Error(`rdvPublic/catalogue ${res.status}`);
    return clean(decode((await res.json()).fields || {}));
  } catch (e) {
    console.warn(`Rendez-vous : prestations non lues (${e.message}). La page renverra vers l'app.`);
    return null;
  } finally {
    if (token) {
      fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${key}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: token }),
      }).catch(() => {});
    }
  }
}
/** Réservation en ligne ouverte avec au moins une prestation (fixé à la construction). */
let RDV = null;

/**
 * Institut de beauté masqué sur le site.
 * true  : tout ce qui concerne l'institut est retiré (menu, pied de page,
 *         encart de l'accueil, plan du site, fiche « BeautySalon ») ; l'adresse
 *         /rendez-vous/ affiche seulement « page indisponible » (non indexée).
 * false : le site suit le réglage de l'équipe (logiciel PC › Réglages ›
 *         Institut), publié dans rdvPublic/catalogue.actif, à chaque
 *         construction du site (envoi sur main, chaque lundi, ou à la demande).
 */
const INSTITUT_MASQUE = true;
const institutVisible = () => !INSTITUT_MASQUE && !(RDV && RDV.actif === false);
const rdvOn = () => institutVisible() && !!(RDV && RDV.ouvert && RDV.prestations.length);

const eq = (field, value) => ({ fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { booleanValue: value } } });

async function firestoreQuery(collection, filters) {
  const url = `https://firestore.googleapis.com/v1/projects/${SITE.firebaseProject}/databases/(default)/documents:runQuery`;
  const where = filters.length > 1 ? { compositeFilter: { op: 'AND', filters } } : filters[0];
  const body = { structuredQuery: { from: [{ collectionId: collection }], ...(where ? { where } : {}) } };
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`Firestore ${collection} : ${res.status} ${await res.text()}`);
  const rows = await res.json();
  return rows.filter((r) => r.document).map((r) => ({ id: r.document.name.split('/').pop(), ...decode(r.document.fields || {}) }));
}

function decode(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) out[k] = value(v);
  return out;
}
function value(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(value);
  if ('mapValue' in v) return decode(v.mapValue.fields || {});
  if ('timestampValue' in v) return v.timestampValue;
  return null;
}


// ---------------------------------------------------------------------------
// Langues et adresses
// ---------------------------------------------------------------------------
// Français à la racine, arabe sous /ar/ : /produits/ ↔ /ar/produits/
const loc = (lang, p) => (lang === 'ar' ? `/ar${p}` : p);
const T = Object.fromEntries(LANGS.map((l) => [l, textes(l, { da: daFor(l), freeShipping: SITE.freeShipping })]));

/** Lien Google Play avec la langue et la position du bouton (Play Console > Acquisition). */
const playL = (lang, medium) => play(`${lang}-${medium}`);

// ---------------------------------------------------------------------------
// Mise en page commune
// ---------------------------------------------------------------------------
function layout({ lang, title, description, path: pagePath, body, current, image = '/assets/img/og.png', jsonld = '', bodyClass = '', bar = 'tabs', alt = true, noindex = false }) {
  const t = T[lang];
  const other = t.otherLangCode;
  const canonical = SITE.url + loc(lang, pagePath);
  const ogImage = image.startsWith('http') ? image : SITE.url + image;
  const classes = [bodyClass, bar === 'tabs' ? 'has-tabbar' : ''].filter(Boolean).join(' ');
  const tabIcons = { conseil: icon.chat, boutique: icon.store, parfum: icon.flower, panier: icon.bag };
  const tabCurrent = { '/test-peau/': 'conseil', '/produits/': 'boutique', '/panier/': 'panier' }[current] || '';
  const nav = rdvOn() ? [...t.nav.slice(0, 2), ['/rendez-vous/', t.rdv.nav], ...t.nav.slice(2)] : t.nav;
  const navLinks = nav.map(([href, label]) => `<a href="${loc(lang, href)}"${current === href ? ' aria-current="page"' : ''}>${label}</a>`).join('\n      ');
  const langLink = alt ? `<a class="lang-switch" href="${loc(other, pagePath)}" hreflang="${other}" lang="${other}">${t.otherLang}</a>` : '';
  return `<!doctype html>
<html lang="${lang}" dir="${t.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">
${alt ? LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${SITE.url + loc(l, pagePath)}">`).join('\n') + `\n<link rel="alternate" hreflang="x-default" href="${SITE.url + pagePath}">` : ''}
<meta name="theme-color" content="#ffffff">${noindex ? '\n<meta name="robots" content="noindex">' : ''}
<meta property="og:type" content="website">
<meta property="og:site_name" content="Bellea">
<meta property="og:locale" content="${t.ogLocale}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${esc(ogImage)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/assets/img/favicon.png" type="image/png">
<link rel="apple-touch-icon" href="/assets/img/favicon.png">
${lang === 'ar'
    ? '<link rel="preload" href="/assets/fonts/ibm-plex-sans-arabic-arabic-700-normal.woff2" as="font" type="font/woff2" crossorigin>\n<link rel="preload" href="/assets/fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2" as="font" type="font/woff2" crossorigin>'
    : '<link rel="preload" href="/assets/fonts/pt-serif-latin-700-normal.woff2" as="font" type="font/woff2" crossorigin>\n<link rel="preload" href="/assets/fonts/inter-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>'}
<link rel="stylesheet" href="/assets/site.css">
${jsonld}
</head>
<body${classes ? ` class="${classes}"` : ''}>
<a class="skip" href="#contenu">${t.skip}</a>
${['/panier/', '/rendez-vous/'].includes(current) ? '' : `<div class="smartbanner" id="smartbanner" hidden>
  <button class="sb-close" type="button" aria-label="${esc(t.banner.close)}">${icon.close}</button>
  <img src="/assets/img/app-icon.png" alt="" width="44" height="44">
  <div class="sb-text"><strong>${t.banner.t}</strong><span>${t.banner.d}</span></div>
  <a class="btn btn-primary btn-small" href="${playL(lang, 'bandeau')}">${t.banner.btn}</a>
</div>`}
<header class="site-header">
  <div class="wrap">
    <a class="brand" href="${loc(lang, '/')}" aria-label="${esc(t.home)}">
      <img class="pipette" src="/assets/img/bellea_pipette_b.svg" alt="" width="16" height="34">
      <img class="wordmark" src="/assets/img/wordmark.png" alt="Bellea" width="99" height="17">
    </a>
    <nav class="nav" id="nav" aria-label="${lang === 'ar' ? 'القائمة الرئيسية' : 'Navigation principale'}">
      ${navLinks}
      ${langLink ? langLink.replace('class="lang-switch"', 'class="lang-switch nav-lang"') : ''}
      <a class="btn btn-primary nav-cta" href="${playL(lang, 'menu')}">${icon.download}${t.ctaHeader}</a>
    </nav>
    ${langLink}
    <a class="cart-link" href="${loc(lang, '/panier/')}" aria-label="${esc(t.shop.cart)}" data-label="${esc(t.shop.cartLabel)}">${icon.bag}<span class="cart-count" hidden>0</span></a>
    <a class="btn btn-primary btn-small header-cta" href="${playL(lang, 'entete')}">${t.ctaHeader}</a>
    <button class="menu-btn" type="button" aria-expanded="false" aria-controls="nav" aria-label="${t.menuOpen}" data-open="${t.menuOpen}" data-close="${t.menuClose}">${icon.menu}${icon.close}</button>
  </div>
</header>
<main id="contenu">
${body}
</main>
<footer class="site-footer">
  <div class="wrap">
    <div class="footer-grid">
      <div>
        <a class="brand" href="${loc(lang, '/')}" aria-label="${esc(t.home)}">
          <img class="pipette" src="/assets/img/bellea_pipette_b.svg" alt="" width="16" height="34">
          <img class="wordmark" src="/assets/img/wordmark.png" alt="Bellea" width="99" height="17">
        </a>
        <p>${t.footer.tagline}</p>
      </div>
      <div>
        <h2>${t.footer.site}</h2>
        <ul>
          ${(rdvOn() ? [...t.footer.links.slice(0, 3), ['/rendez-vous/', t.rdv.footer], ...t.footer.links.slice(3)] : t.footer.links).map(([href, label]) => `<li><a href="${loc(lang, href)}">${label}</a></li>`).join('\n          ')}
        </ul>
      </div>
      <div>
        <h2>${t.footer.app}</h2>
        <ul>
          <li><a href="${playL(lang, 'pied-de-page')}">${t.footer.play}</a></li>
          <li><a href="${SITE.cgu}" rel="noopener">${t.footer.cgu}</a></li>
          <li><a href="${SITE.deleteAccount}" rel="noopener">${t.footer.del}</a></li>
          <!-- Contacts : ajouter ici WhatsApp, Instagram, Facebook, TikTok et l'e-mail quand ils seront prêts. -->
        </ul>
      </div>
    </div>
    <div class="footer-bottom">
      <span>© ${SITE.year} Bellea</span>
      <span>${t.footer.bottom}</span>
    </div>
  </div>
</footer>
${bar === 'tabs' ? `<nav class="tabbar" aria-label="${esc(t.tabbarLabel)}">
  ${t.tabbar.map(([href, label, key]) => `<a href="${loc(lang, href)}" data-tab="${key}"${tabCurrent === key ? ' aria-current="page"' : ''}>${tabIcons[key]}<span>${label}</span>${key === 'panier' ? '<b class="cart-count" hidden>0</b>' : ''}</a>`).join('\n  ')}
</nav>` : ''}
<div class="toast" id="toast" role="status" aria-live="polite" hidden>${icon.check}<span>${t.toast.added}</span><a href="${loc(lang, '/panier/')}">${t.toast.link}</a></div>
<script src="/assets/site.js" defer></script>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// Composants
// ---------------------------------------------------------------------------
// Captures de l'app. Le haut de l'accueil en montre deux (ordinateur et
// tablette) ; la section « Tout se passe dans l'app » ne les répète pas sur
// ces écrans (classe `in-hero`, masquée par le CSS dès 701 px). Sur téléphone
// le haut n'a pas de capture : la section les montre toutes.
const HERO_SHOTS = ['ecran-parfums', 'ecran-fiche-soin'];

/** Arrête la construction si une capture est en double ou absente. */
function checkShots() {
  const problems = [];
  for (const lang of LANGS) {
    const names = T[lang].home.app.shots.map(([img]) => img);
    const dup = names.filter((n, i) => names.indexOf(n) !== i);
    if (dup.length) problems.push(`[${lang}] capture en double dans la section de l'app : ${[...new Set(dup)].join(', ')}`);
    if (new Set(HERO_SHOTS).size !== HERO_SHOTS.length) problems.push('capture en double en haut de l\'accueil');
    const shown = names.filter((n) => !HERO_SHOTS.includes(n));
    if (shown.length < 2) problems.push(`[${lang}] moins de 2 captures restent visibles sur ordinateur sous le haut de page`);
    for (const n of [...names, ...HERO_SHOTS]) {
      for (const size of [360, 720]) {
        if (!existsSync(path.join(ROOT, 'src/img', `${n}-${size}.webp`))) problems.push(`image manquante : src/img/${n}-${size}.webp`);
      }
    }
  }
  if (problems.length) throw new Error(`Captures de l'app :\n- ${[...new Set(problems)].join('\n- ')}`);
}

const phone = (name, alt, cls = '', eager = false) => `<div class="phone ${cls}">
  <img src="/assets/img/${name}-360.webp" srcset="/assets/img/${name}-360.webp 360w, /assets/img/${name}-720.webp 720w" sizes="(max-width: 600px) 50vw, 300px" alt="${esc(alt)}" width="360" height="702"${eager ? ' fetchpriority="high"' : ' loading="lazy"'}>
</div>`;

const playButton = (lang, medium, label, cls = 'btn-primary', extra = '') =>
  `<a class="btn ${cls}" href="${playL(lang, medium)}"${extra}>${icon.download}${label}</a>`;

function subtitle(p) {
  if (p.type === 'parfum') return [p.version, p.pourQui].filter(Boolean).join(', ');
  return p.effet || '';
}

function cardItem(p, lang) {
  return {
    k: p.type, id: p.id, n: fullName(p), b: p.marque, u: p.unite || '', v: p.volume || 0,
    i: p.mini || (p.image.startsWith('/') ? BASE + p.image : p.image),
    url: BASE + loc(lang, productPath(p)), free: p.livraisonOfferte === true,
  };
}
/** Nom sans la marque quand il la répète (la marque est déjà écrite au-dessus). */
const shortName = (p) => {
  const n = p.nom.trim();
  const m = p.marque.trim();
  return m && norm(n).startsWith(norm(m) + ' ') ? n.slice(m.length).trim() : n;
};
const sellsWhole = (p) => p.vente === 'entier' || p.vente === 'les-deux';

const noteText = (v, lang) => (lang === 'ar' ? v.toFixed(1) : v.toFixed(1).replace('.', ','));
const ratingLabel = (p, lang) => (lang === 'ar' ? `${noteText(p.avisMoy, lang)} من 5، ${p.avisNb} تقييم` : `${noteText(p.avisMoy, lang)} sur 5, ${p.avisNb} avis`);
const starsHtml = (n) => `<span class="stars" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<i class="${n >= i - 0.25 ? 'on' : n >= i - 0.75 ? 'half' : ''}">★</i>`).join('')}</span>`;

/** Section « Avis clients » de la fiche (rien sans avis publié). */
function reviewsHtml(p, lang) {
  if (!p.avisNb) return '';
  const ar = lang === 'ar';
  const fmt = (d) => {
    const t = Date.parse(d);
    return Number.isFinite(t) ? new Date(t).toLocaleDateString(ar ? 'ar-DZ' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  };
  const items = p.avis.map((a) => `<li class="review">
      <div class="review-head">${starsHtml(a.note)}${a.date ? `<span class="review-date">${esc(fmt(a.date))}</span>` : ''}</div>
      ${a.texte ? `<p dir="auto">${esc(a.texte)}</p>` : ''}
      ${a.photo && /^https:\/\//.test(a.photo) ? `<img class="review-photo" src="${esc(a.photo)}" alt="" loading="lazy" width="96" height="96">` : ''}
      <p class="review-who">${esc([a.nom, a.wilaya].filter(Boolean).join(' · '))} · ${ar ? 'شراء موثّق' : 'achat vérifié'}</p>
    </li>`).join('\n');
  return `<section class="reviews" id="avis" aria-labelledby="avis-h">
    <h2 id="avis-h">${ar ? 'آراء الزبائن' : 'Avis clients'}</h2>
    <p class="reviews-sum">${starsHtml(p.avisMoy)} <strong>${noteText(p.avisMoy, lang)}</strong> / 5 · ${ar ? `${p.avisNb} تقييم موثّق` : `${p.avisNb} avis vérifié${p.avisNb > 1 ? 's' : ''}`}</p>
    ${items ? `<ul class="review-list" role="list">${items}</ul>` : ''}
    <p class="reviews-note">${ar ? 'لا يمكن التقييم إلا بعد استلام الطلب من تطبيق Bellea.' : 'Seules les clientes livrées peuvent noter un produit, depuis l’application Bellea.'}</p>
  </section>`;
}

function card(p, lang, eager = false) {
  const da = daFor(lang);
  const S = T[lang].shop;
  const search = norm([p.nom, p.marque, p.effet, p.version, p.pourQui, p.gamme].filter(Boolean).join(' '));
  const promo = p.ancienPrix > p.prix;
  const add = sellsWhole(p)
    ? `<button class="card-add" type="button" aria-label="${esc(S.quickAdd.replace('{name}', fullName(p)))}" data-item="${esc(JSON.stringify({ ...cardItem(p, lang), f: 0, p: p.prix }))}">${icon.cartPlus}</button>`
    : '';
  return `<article class="card" data-type="${p.type}" data-brand="${esc(p.marque)}" data-search="${esc(search)}" data-effet="${esc(p.effet || '')}" data-peau="${esc((p.typeDePeau || []).join('|'))}" data-promo="${promo ? 1 : 0}">
  <a class="card-link" href="${loc(lang, productPath(p))}">
    <div class="card-img">${promo ? `<span class="card-flag">−${Math.round((1 - p.prix / p.ancienPrix) * 100)}%</span>` : ''}${p.livraisonOfferte ? `<span class="card-free">${S.freeBadge}</span>` : ''}<img src="${esc(p.mini || p.image)}" alt="${esc(fullName(p))}"${eager ? '' : ' loading="lazy"'} width="300" height="300"></div>
    <div class="card-body">
      <span class="card-brand" dir="auto">${esc(p.marque)}${p.avisNb > 0 ? ` <span class="card-rating" aria-label="${esc(ratingLabel(p, lang))}">★ ${noteText(p.avisMoy, lang)} <small>(${p.avisNb})</small></span>` : ''}</span>
      <span class="card-name" dir="auto">${esc(shortName(p))}</span>
      ${subtitle(p) ? `<span class="card-sub" dir="auto">${esc(subtitle(p))}</span>` : ''}
      <span class="card-price">${da(p.prix)}${promo ? ` <s>${da(p.ancienPrix)}</s>` : ''}</span>
    </div>
  </a>
  ${add}
</article>`;
}

/** Sélection variée pour les carrousels : promos d'abord, puis une marque après l'autre. */
function pickRail(list, n = 12) {
  const byBrand = new Map();
  for (const p of [...list].sort((a, b) => (b.ancienPrix > b.prix) - (a.ancienPrix > a.prix))) {
    if (!byBrand.has(p.marque)) byBrand.set(p.marque, []);
    byBrand.get(p.marque).push(p);
  }
  const out = [];
  const queues = [...byBrand.values()];
  while (out.length < n && queues.some((q) => q.length)) for (const q of queues) if (q.length && out.length < n) out.push(q.shift());
  return out;
}

function rail({ lang, id, h, sub = '', link, items, eager = false }) {
  const t = T[lang].home;
  if (!items.length) return '';
  return `<div class="rail-block" id="${id}">
  <div class="rail-head">
    <div><h2>${h}</h2>${sub ? `<p>${sub}</p>` : ''}</div>
    <a class="link-more" href="${link}">${T[lang].home.soins.link}${icon.chevron}</a>
  </div>
  <div class="rail-wrap">
    <button class="rail-btn prev" type="button" aria-label="${t.prev}" data-dir="-1">${icon.chevron}</button>
    <ul class="rail" role="list">
      ${items.map((p, i) => `<li>${card(p, lang, eager && i < 3)}</li>`).join('\n      ')}
    </ul>
    <button class="rail-btn next" type="button" aria-label="${t.next}" data-dir="1">${icon.chevron}</button>
  </div>
</div>`;
}

const faqHtml = (items) => `<div class="faq">
${items.map(([q, a]) => `  <details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n')}
</div>`;

const faqJsonLd = (items) => `<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org', '@type': 'FAQPage',
  mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
})}</script>`;

function portrait(m) {
  return `<div class="portrait"><!-- Photo : remplacer par <img src="/assets/img/dr-….webp" alt="${esc(m.name)}"> --><span aria-hidden="true">${m.initial}</span></div>`;
}

function teamFull(lang) {
  return `<div class="team">
    ${T[lang].team.map((m) => `<article class="member">
      ${portrait(m)}
      <div>
        <h3>${m.name}</h3>
        <p class="role">${m.role}</p>
        <p class="bio">${m.bio}</p>
      </div>
    </article>`).join('\n    ')}
  </div>`;
}

const trustIcons = [icon.pharmacist, icon.globe, icon.cash, icon.truck, icon.refund, icon.user];
const benefitIcons = [icon.star, icon.truck, icon.camera, icon.bell];
const SKINS = ['Sèche', 'Grasse', 'Mixte', 'Normal'];

/** Valeurs les plus fréquentes d'un champ, pour les raccourcis de l'accueil. */
function topValues(list, get, n) {
  const count = new Map();
  for (const p of list) for (const v of [].concat(get(p) || [])) {
    const k = String(v || '').trim();
    if (k) count.set(k, (count.get(k) || 0) + 1);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fr')).slice(0, n).map(([k, c]) => [k, c]);
}

const searchForm = (lang, cls = '') => {
  const S = T[lang].search;
  return `<form class="search ${cls}" action="${loc(lang, '/produits/')}" method="get" role="search">
  <label><span class="visually-hidden">${S.label}</span>${icon.search}<input name="q" type="search" placeholder="${esc(S.ph)}" autocomplete="off" enterkeyhint="search"></label>
  <button class="btn btn-primary" type="submit">${S.btn}</button>
</form>`;
};

function home(lang, products, qrSvg) {
  const t = T[lang];
  const H = t.home;
  const cat = loc(lang, '/produits/');
  const soinsAll = products.filter((p) => p.type === 'soin');
  const promos = products.filter((p) => p.ancienPrix > p.prix);
  const soins = pickRail(soinsAll);
  const parfums = pickRail(products.filter((p) => p.type === 'parfum'));
  const effets = topValues(soinsAll, (p) => p.effet, 8);
  const skins = SKINS.filter((k) => soinsAll.some((p) => (p.typeDePeau || []).includes(k)));
  const brands = topValues(products, (p) => p.marque, 14);
  const appJsonLd = `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org', '@type': 'MobileApplication', name: 'Bellea',
    operatingSystem: 'Android', applicationCategory: 'ShoppingApplication',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'DZD' },
    downloadUrl: `https://play.google.com/store/apps/details?id=${SITE.package}`,
  })}</script>`;
  const faqItems = t.faqHome.map((i) => t.faq[i]);
  const c = H.conseil.card;
  const steps = (arr) => `<ol>${arr.map(([s, note], i) => `<li><b>${i + 1}</b>${s}${note ? `<em>${note}</em>` : ''}</li>`).join('')}</ol>`;
  const q = (k, v) => `${cat}?${k}=${encodeURIComponent(v)}`;

  const body = `
<section class="hero">
  <div class="wrap hero-grid">
    <div class="enter">
      <h1>${H.h1}</h1>
      <p class="hero-lead">${H.lead}</p>
      ${searchForm(lang, 'hero-search')}
      <div class="hero-actions">
        ${playButton(lang, 'hero', H.cta, 'btn-ghost', ' data-hero-cta')}
        <span class="hero-note">${H.note}</span>
      </div>
      <ul class="chips" role="list">
        ${H.chips.map((ch) => `<li>${icon.check}${ch}</li>`).join('\n        ')}
      </ul>
    </div>
    <div class="hero-visual">
      <div class="arch"></div>
      ${phone(HERO_SHOTS[0], H.phonesAlt[0], 'phone-back', true)}
      ${phone(HERO_SHOTS[1], H.phonesAlt[1], 'phone-front', true)}
    </div>
  </div>
</section>

${effets.length || skins.length ? `<section class="needs" id="besoins" aria-labelledby="besoins-h">
  <div class="wrap">
    <h2 id="besoins-h" class="needs-h">${H.needs.h}</h2>
    ${effets.length ? `<ul class="need-chips" role="list">
      ${promos.length ? `<li><a class="need-promo" href="${cat}?promo=1">${t.catalogue.promo}</a></li>` : ''}
      ${effets.map(([e]) => `<li><a href="${q('effet', e)}" dir="auto">${esc(e)}</a></li>`).join('\n      ')}
    </ul>` : ''}
    ${skins.length ? `<div class="skins">
      <p class="skins-h">${H.needs.skin}</p>
      <ul role="list">
        ${skins.map((k) => `<li><a href="${q('peau', k)}">${icon.drop}<span>${esc(skinLabel(k, lang))}</span></a></li>`).join('\n        ')}
        <li><a class="skin-quiz" href="${loc(lang, '/test-peau/')}">${icon.flask}<span>${H.needs.quiz}</span></a></li>
      </ul>
    </div>` : ''}
  </div>
</section>` : ''}

<section class="rails" id="produits">
  <div class="wrap">
    ${promos.length >= 2 ? rail({ lang, id: 'promos', h: H.promo.h, sub: H.promo.sub, link: `${cat}?promo=1`, items: pickRail(promos), eager: true }) : ''}
    ${rail({ lang, id: 'soins', h: H.soins.h, link: cat, items: soins, eager: promos.length < 2 })}
    ${rail({ lang, id: 'parfums', h: H.parfums.h, sub: H.parfums.sub, link: `${cat}?type=parfum`, items: parfums })}
  </div>
</section>

${rdvHome(lang)}
${brands.length > 2 ? `<section class="brands" aria-labelledby="marques-h">
  <div class="wrap">
    <div class="rail-head"><h2 id="marques-h">${H.brands.h}</h2><a class="link-more" href="${cat}">${H.brands.all}${icon.chevron}</a></div>
    <ul class="brand-list" role="list">
      ${brands.map(([b]) => `<li><a href="${q('marque', b)}" dir="auto">${esc(b)}</a></li>`).join('\n      ')}
    </ul>
  </div>
</section>` : ''}

<section class="section trust" id="confiance">
  <div class="wrap">
    <h2>${H.trust.h}</h2>
    <ul class="g-grid" role="list">
      ${H.trust.items.map(([ti, d], i) => `<li>${trustIcons[i]}<strong>${ti}</strong><span>${d}</span></li>`).join('\n      ')}
    </ul>
  </div>
</section>

<section class="section" id="app">
  <div class="wrap">
    <div class="app-head">
      <div>
        <h2>${H.appPlus.h}</h2>
        <p class="section-lead">${H.appPlus.sub}</p>
      </div>
      <ul class="benefits" role="list">
        ${H.appPlus.benefits.map(([ti, d], i) => `<li>${benefitIcons[i]}<div><strong>${ti}</strong><span>${d}</span></div></li>`).join('\n        ')}
      </ul>
    </div>
    <ul class="shots" role="list">
      ${H.app.shots.map(([img, cap, alt]) => `<li${HERO_SHOTS.includes(img) ? ' class="in-hero"' : ''}><figure>${phone(img, alt)}<figcaption>${cap}</figcaption></figure></li>`).join('\n      ')}
    </ul>
    <div class="shots-cta">${playButton(lang, 'captures', H.cta, 'btn-primary btn-lg')}<span class="hero-note">${H.note}</span></div>
  </div>
</section>

<section class="section section-cream" id="conseil">
  <div class="wrap split">
    <div>
      <h2>${H.conseil.h}</h2>
      <ol class="steps steps-compact">
        ${H.conseil.steps.map((s) => `<li><strong>${s}</strong></li>`).join('\n        ')}
      </ol>
      <div class="conseil-actions">
        ${playButton(lang, 'conseil', H.conseil.cta, 'btn-primary', '')}
        <a class="link" href="${loc(lang, '/test-peau/')}">${H.conseil.quiz}</a>
      </div>
      <div class="team-mini">
        <p class="team-mini-h">${H.team.h}</p>
        ${t.team.map((m) => `<div class="mini">${portrait(m)}<div><strong>${m.name}</strong><span>${m.role}</span></div></div>`).join('\n        ')}
      </div>
    </div>
    <div class="routine" role="img" aria-label="${esc(c.label)}">
      <div class="routine-head">
        <div class="routine-avatar">${c.initial}</div>
        <div><strong>${c.title}</strong><span>${c.by}</span></div>
      </div>
      <h3>${icon.sun}${c.am}</h3>${steps(c.amSteps)}
      <h3>${icon.moon}${c.pm}</h3>${steps(c.pmSteps)}
      <h3>${icon.calendar}${c.week}</h3>${steps(c.weekSteps)}
      <div class="routine-cta">${icon.cart}${c.cart}</div>
    </div>
  </div>
</section>

<section class="section" id="questions">
  <div class="wrap faq-split">
    <div>
      <h2>${H.faq.h}</h2>
      <p class="section-lead"><a class="link" href="${loc(lang, '/faq/')}">${H.faq.link}</a></p>
    </div>
    ${faqHtml(faqItems)}
  </div>
</section>

<section class="section section-ink" id="telecharger">
  <div class="wrap final">
    <div>
      <img class="pipette-mark" src="/assets/img/bellea_pipette_b_inverse.svg" alt="" width="30" height="64">
      <h2>${H.final.h}</h2>
      <p class="section-lead">${H.final.p}</p>
      ${playButton(lang, 'final', H.final.btn, 'btn-light btn-lg')}
    </div>
    <div class="qr">
      ${qrSvg}
      <p>${H.final.qr}</p>
    </div>
  </div>
</section>`;

  return layout({ lang, title: H.title, description: H.desc, path: '/', current: '/', body, jsonld: appJsonLd + faqJsonLd(faqItems) });
}

/** Prix d'une prestation, comme l'app : « 4 500 DA », « À partir de… », « Prix confirmé à l'appel ». */
const prixLabel = (lang, p) => {
  const R = T[lang].rdv;
  return p.prixMode === 'appel' ? R.appel : R[p.prixMode].replace('{p}', daFor(lang)(p.prix));
};
const dureeLabel = (d) => (d < 60 ? `${d}\u00a0min` : `${Math.floor(d / 60)}\u00a0h${d % 60 ? `\u00a0${d % 60}` : ''}`);

function prestaCard(lang, p, i, tag = 'button') {
  const inner = `<span class="presta-top"><strong dir="auto">${esc(p.nom)}</strong><span class="presta-price">${prixLabel(lang, p)}</span></span>
      ${p.description ? `<span class="presta-desc" dir="auto">${esc(p.description)}</span>` : ''}
      <span class="presta-dur">${icon.clock}${dureeLabel(p.duree)}</span>`;
  return tag === 'button'
    ? `<li><button type="button" class="presta" data-i="${i}">${inner}</button></li>`
    : `<li><a class="presta" href="${loc(lang, '/rendez-vous/')}?p=${encodeURIComponent(p.nom)}">${inner}</a></li>`;
}

/**
 * Prise de rendez-vous à l'institut, en 4 étapes comme l'app (prestation, jour,
 * heure, confirmation), sans compte.
 * Lectures : prestations intégrées à la page (0) ; heures libres rdvPublic/dispo
 * lues une fois quand une prestation est choisie (gardées 60 s) ; envoi par la
 * fonction rdvReserver, qui revérifie tout.
 */
function rdvPage(lang) {
  const t = T[lang];
  const R = t.rdv;
  // Institut masqué : page neutre, sans rien sur l'institut, non indexée.
  if (!institutVisible()) {
    const ar = lang === 'ar';
    const body = `<section class="page-head">
  <div class="wrap">
    <h1>${ar ? 'الصفحة غير متاحة' : 'Page indisponible'}</h1>
    <p>${ar ? 'هذه الصفحة غير متاحة حاليًا.' : 'Cette page n’est pas disponible pour le moment.'}</p>
  </div>
</section>
<section class="section" style="padding-top:0">
  <div class="wrap">
    <a class="btn btn-primary" href="${loc(lang, '/produits/')}">${ar ? 'تصفح المنتجات' : 'Voir les produits'}</a>
    <a class="btn btn-ghost" href="${loc(lang, '/')}">${ar ? 'العودة إلى الرئيسية' : 'Retour à l’accueil'}</a>
  </div>
</section>`;
    return layout({ lang, title: 'Bellea', description: '', path: '/rendez-vous/', current: '/rendez-vous/', body, noindex: true });
  }
  const inst = (RDV && RDV.institut) || cleanInstitut(null);
  const title = R.title.replace('{ville}', inst.ville);
  const desc = R.desc.replace('{lieu}', villeWilaya(inst));
  const head = `<section class="page-head rdv-head">
  <div class="wrap">
    <h1>${R.h1}</h1>
    <p>${R.lead}</p>
  </div>
</section>`;
  if (!rdvOn()) {
    const body = `${head}
<section class="section" style="padding-top:0">
  <div class="wrap">
    <div class="callout rdv-closed">
      <h2>${R.closedH}</h2>
      <p>${R.closedP}</p>
      ${playButton(lang, 'rendez-vous', R.closedBtn)}
    </div>
  </div>
</section>`;
    return layout({ lang, title, description: desc, path: '/rendez-vous/', current: '/rendez-vous/', body });
  }
  const data = {
    lang, firebase: SITE.firebase, presta: RDV.prestations, preavisMin: RDV.preavisMin, horizonJours: RDV.horizonJours,
    institut: { ...inst, ligne: institutLigne(inst), lieu: villeWilaya(inst) },
    cur: lang === 'ar' ? 'دج' : 'DA', str: R, shop: BASE + loc(lang, '/produits/'),
  };
  const body = `${head}
<section class="rdv" id="rdv" style="padding-bottom:clamp(48px,7vw,96px)">
  <div class="wrap rdv-grid">
    <div class="rdv-main">
      <details class="inst-mobile">
        <summary>${icon.pin}<span><strong>${esc(inst.nom)}</strong> · <span dir="auto">${esc(villeWilaya(inst))}</span></span><b>${R.seeMap}</b></summary>
        ${institutCard(lang, inst)}
      </details>
      <p class="rdv-far" id="rdv-far" hidden></p>
      <div class="rdv-mine" id="rdv-mine" hidden></div>
      <div class="rdv-flow" id="rdv-flow">
        <div class="rdv-progress">
          <button type="button" class="rdv-back" id="rdv-back" hidden>${icon.chevron}<span>${R.back}</span></button>
          <p id="rdv-step-label" aria-live="polite">${R.step.replace('{n}', 1).replace('{label}', R.steps[0])}</p>
          <div class="rdv-bar"><i id="rdv-bar" style="width:25%"></i></div>
        </div>
        <p class="rdv-msg" id="rdv-msg" role="alert" hidden></p>

        <div class="rdv-step" data-step="1">
          <h2 tabindex="-1">${R.qPresta}</h2>
          <ul class="presta-list" id="presta-list" role="list">
            ${RDV.prestations.map((p, i) => prestaCard(lang, p, i)).join('\n            ')}
          </ul>
        </div>

        <div class="rdv-step" data-step="2" hidden>
          <h2 tabindex="-1">${R.qDay}</h2>
          <div id="rdv-days" aria-busy="true"></div>
        </div>

        <div class="rdv-step" data-step="3" hidden>
          <h2 tabindex="-1">${R.qHour}</h2>
          <div id="rdv-hours"></div>
        </div>

        <form class="rdv-step" data-step="4" id="rdv-form" novalidate hidden>
          <h2 tabindex="-1">${R.qCheck}</h2>
          <dl class="rdv-recap" id="rdv-recap"></dl>
          <p class="rdv-price-note" id="rdv-price-note" hidden></p>
          <fieldset class="rdv-you">
            <legend>${R.you}</legend>
            <div class="fld-grid">
              <div class="fld"><label for="r-prenom">${t.shop.page.prenom}</label><input id="r-prenom" name="prenom" autocomplete="given-name" required maxlength="40"><p class="fld-err" hidden></p></div>
              <div class="fld"><label for="r-nom">${t.shop.page.nom}</label><input id="r-nom" name="nom" autocomplete="family-name" required maxlength="40"><p class="fld-err" hidden></p></div>
              <div class="fld fld-wide"><label for="r-tel">${t.shop.page.tel}</label><input id="r-tel" name="tel" type="tel" inputmode="tel" autocomplete="tel" required placeholder="0550 12 34 56" maxlength="20" aria-describedby="r-tel-hint"><p class="fld-hint" id="r-tel-hint">${R.telHint}</p><p class="fld-err" hidden></p></div>
              <div class="fld fld-wide"><label for="r-note">${R.note}</label><textarea id="r-note" name="note" rows="2" maxlength="300" placeholder="${esc(R.notePh)}"></textarea></div>
            </div>
          </fieldset>
          <label class="rdv-cango"><input type="checkbox" name="cango" id="r-cango"><span>${R.canGo.replace('{lieu}', esc(villeWilaya(inst)))}</span></label>
          <p class="fld-err" id="r-cango-err" hidden>${R.canGoErr}</p>
          <p class="rdv-notice">${icon.shield}<span>${R.notice} ${R.policy}</span></p>
          <button class="btn btn-primary btn-lg rdv-submit" id="rdv-submit" type="submit">${R.submit}</button>
        </form>

        <div class="rdv-done" id="rdv-done" hidden tabindex="-1"></div>
      </div>
    </div>
    <aside class="rdv-side" aria-label="${esc(R.side)}">
      ${institutCard(lang, inst, { cls: 'inst-side' })}
      <div class="rdv-sum">
        <h2>${R.side}</h2>
        <div id="rdv-sum"><p class="muted">${R.sideEmpty}</p></div>
        <ul class="rdv-trust" role="list">${R.trust.map((x) => `<li>${icon.check}${x}</li>`).join('')}</ul>
      </div>
      <div class="rdv-app">
        <img src="/assets/img/app-icon.png" alt="" width="44" height="44">
        <div><strong>${R.okAppH}</strong><span>${R.okAppP}</span></div>
        ${playButton(lang, 'rendez-vous', t.ctaHeader, 'btn-ghost btn-small')}
      </div>
    </aside>
  </div>
  <script type="application/json" id="rdv-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
  <noscript><div class="wrap"><p>${R.closedP}</p></div></noscript>
</section>`;
  // Fiche locale pour les moteurs de recherche (institut, adresse, position).
  const jsonld = `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org', '@type': 'BeautySalon', name: inst.nom, url: `${SITE.url}${loc(lang, '/rendez-vous/')}`,
    address: { '@type': 'PostalAddress', ...(inst.adresse ? { streetAddress: inst.adresse } : {}), addressLocality: inst.ville, addressRegion: inst.wilaya, addressCountry: 'DZ' },
    geo: { '@type': 'GeoCoordinates', latitude: inst.lat, longitude: inst.lng },
    ...(inst.tel ? { telephone: inst.tel } : {}),
    makesOffer: RDV.prestations.map((p) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: p.nom }, ...(p.prixMode === 'fixe' ? { price: p.prix, priceCurrency: 'DZD' } : {}) })),
  }).replace(/</g, '\\u003c')}</script>`;
  return layout({ lang, title, description: desc, path: '/rendez-vous/', current: '/rendez-vous/', body, bar: 'none', jsonld });
}

/** Encart « Un soin à l'institut ? » de l'accueil (seulement si la réservation est ouverte). */
function rdvHome(lang) {
  if (!rdvOn()) return '';
  const R = T[lang].rdv;
  const list = RDV.prestations.slice(0, 4);
  return `<section class="section rdv-home" id="institut">
  <div class="wrap rdv-home-grid">
    <div>
      <h2>${R.home.h}</h2>
      <p class="section-lead">${R.home.p.replace('{lieu}', `<strong dir="auto">${esc(villeWilaya(RDV.institut))}</strong>`)}</p>
      <a class="btn btn-primary" href="${loc(lang, '/rendez-vous/')}">${icon.calendar}${R.home.btn}</a>
    </div>
    <ul class="presta-list presta-mini" role="list">
      ${list.map((p, i) => prestaCard(lang, p, i, 'a')).join('\n      ')}
    </ul>
  </div>
</section>
`;
}

function quizPage(lang, products) {
  const t = T[lang];
  const Q = t.pages.quiz;
  const da = daFor(lang);
  const data = {
    ...quizData(lang),
    play: playL(lang, 'test-peau'),
    catalogue: BASE + loc(lang, '/produits/'),
    products: products
      .filter((p) => p.type === 'soin' && (p.typeDePeau || []).length)
      .map((p) => ({
        n: fullName(p), b: p.marque, p: da(p.prix), s: p.typeDePeau,
        i: p.image.startsWith('/') ? BASE + p.image : p.image,
        u: BASE + loc(lang, productPath(p)),
      })),
    str: { progress: Q.progress, back: Q.back, restart: Q.restart, resultH: Q.resultH, sensitive: Q.sensitive, productsH: Q.productsH, ctaH: Q.ctaH, ctaP: Q.ctaP, ctaBtn: Q.ctaBtn, note: Q.note },
  };
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const body = `
<section class="page-head" style="padding-bottom:24px">
  <div class="wrap">
    <h1>${Q.h1}</h1>
    <p>${Q.sub}</p>
  </div>
</section>
<section class="wrap" style="padding-bottom:var(--section)">
  <div class="quiz" id="quiz" aria-live="polite">
    <noscript><p>${Q.noscript}</p>${playButton(lang, 'test-peau', t.ctaHeader)}</noscript>
  </div>
</section>
<script type="application/json" id="quiz-data">${json}</script>`;
  return layout({ lang, title: Q.title, description: Q.desc, path: '/test-peau/', current: '/test-peau/', body });
}

function checkoutPage(lang, wilayas, products) {
  const t = T[lang];
  const S = t.shop;
  const C = S.page;
  const da = daFor(lang);
  const data = {
    lang, firebase: SITE.firebase, free: SITE.freeShipping,
    cur: lang === 'ar' ? 'دج' : 'DA',
    wilayas, play: playL(lang, 'commande-envoyee'),
    str: { ...C, fraction: S.fraction, piece: S.piece, quickAdd: S.quickAdd }, err: S.errors,
    // Suggestions pour atteindre la livraison gratuite : produits vendus entiers,
    // promotions d'abord, une marque après l'autre (comme les carrousels).
    sugg: pickRail(products.filter(sellsWhole), 40).map((p) => ({ ...cardItem(p, lang), f: 0, p: p.prix, o: p.ancienPrix > p.prix ? p.ancienPrix : 0 })),
  };
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const field = (id, label, input, hint = '') => `<div class="fld" data-fld="${id}">
          <label for="${id}">${label}</label>
          ${input}
          ${hint ? `<small class="fld-hint">${hint}</small>` : ''}
          <small class="fld-err" id="${id}-err" hidden></small>
        </div>`;
  const body = `
<section class="page-head co-head">
  <div class="wrap">
    <h1>${C.h1}</h1>
    <p>${C.sub}</p>
  </div>
</section>
<section class="wrap co" id="checkout">
  <div class="co-empty" id="co-empty" hidden>
    ${icon.bag}
    <p>${C.empty}</p>
    <a class="btn btn-primary" href="${loc(lang, '/produits/')}">${C.browse}</a>
  </div>

  <div class="co-grid" id="co-grid">
    <div class="co-main">
      <h2>${C.itemsH}</h2>
      <ul class="co-items" id="co-items" role="list"></ul>
      <div class="co-upsell" id="co-upsell" hidden>
        <h2>${C.upsellH}</h2>
        <p class="co-upsell-left" id="co-upsell-left"></p>
        <ul class="co-sugg" id="co-sugg" role="list"></ul>
      </div>

      <form id="co-form" novalidate>
        <h2>${C.formH}</h2>
        <div class="fld-grid">
        ${field('prenom', C.prenom, '<input id="prenom" name="prenom" autocomplete="given-name" maxlength="60" required>')}
        ${field('nom', C.nom, '<input id="nom" name="nom" autocomplete="family-name" maxlength="60" required>')}
        ${field('tel', C.tel, '<input id="tel" name="tel" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="0550 12 34 56" dir="ltr" required>', C.telHint)}
        ${field('wilaya', C.wilaya, `<select id="wilaya" name="wilaya" class="select" required><option value="">${C.wilayaPh}</option>${wilayas.map((w) => `<option value="${esc(w.nom)}">${w.code ? `${esc(w.code.padStart(2, '0'))} · ` : ''}${esc(w.nom)}</option>`).join('')}</select>`)}
        ${field('commune', C.commune, '<input id="commune" name="commune" autocomplete="address-level2" maxlength="80" required>')}
        </div>

        <h2>${C.deliveryH}</h2>
        <div class="dlv" role="radiogroup">
          <label class="dlv-opt"><input type="radio" name="dlv" value="À domicile" checked><span><b>${C.home}</b><em data-fee="domicile"></em></span></label>
          <label class="dlv-opt"><input type="radio" name="dlv" value="Au bureau"><span><b>${C.office}</b><small>${C.officeHint}</small><em data-fee="bureau"></em></span></label>
        </div>
        ${field('note', C.note, `<input id="note" name="note" maxlength="200" placeholder="${esc(C.notePh)}">`)}
        <details class="promo">
          <summary>${C.promo}</summary>
          ${field('promo', C.promo, '<input id="promo" name="promo" maxlength="30" autocomplete="off" dir="ltr" style="text-transform:uppercase">')}
        </details>
        <p class="co-pay">${icon.cash}${C.payment}</p>
      </form>
    </div>

    <aside class="co-side">
      <div class="co-sum">
        <h2>${C.summaryH}</h2>
        <dl>
          <div><dt>${C.subtotal}</dt><dd id="sum-sub">—</dd></div>
          <div><dt>${C.fees}</dt><dd id="sum-fee">${C.feesPending}</dd></div>
          <div class="co-total"><dt>${C.total}</dt><dd id="sum-total">—</dd></div>
        </dl>
        <div class="co-free" id="co-free"><span class="bar"><span id="co-free-bar"></span></span><small id="co-free-txt"></small></div>
        <div class="co-error" id="co-error" role="alert" hidden></div>
        <button class="btn btn-primary btn-lg co-submit" type="submit" form="co-form" id="co-submit">${C.submit}</button>
        <p class="co-note">${C.priceNote}</p>
        <ul class="co-trust" role="list">${C.trust.map((x) => `<li>${icon.check}${x}</li>`).join('')}</ul>
        <p class="co-note">${C.privacy}</p>
      </div>
    </aside>
  </div>

  <div class="co-done" id="co-done" hidden tabindex="-1">
    <div class="co-done-mark">${icon.check}</div>
    <h2 id="done-h">${C.okH}</h2>
    <p id="done-p"></p>
    <p id="done-total" class="co-done-total"></p>
    <div class="co-done-app">
      <div><strong>${C.okAppH}</strong><p>${C.okAppP}</p></div>
      ${playButton(lang, 'commande-envoyee', t.ctaHeader, 'btn-light')}
    </div>
    <a class="link" href="${loc(lang, '/produits/')}">${C.okNew}</a>
  </div>
  <noscript><p>${S.unavailable}</p></noscript>
</section>
<div class="co-bar" id="co-bar" hidden>
  <div><small>${C.stickyTotal}</small><strong id="bar-total">—</strong></div>
  <button class="btn btn-primary" type="submit" form="co-form">${C.submit}</button>
</div>
<script type="application/json" id="checkout-data">${json}</script>`;
  return layout({ lang, title: C.title, description: C.desc, path: '/panier/', current: '/panier/', body, bar: 'none', noindex: true });
}

function pharmaciens(lang) {
  const P = T[lang].pages.pharmaciens;
  const body = `
<section class="page-head">
  <div class="wrap">
    <h1>${P.h1}</h1>
    <p>${P.sub}</p>
  </div>
</section>
<section class="section" style="padding-top:0">
  <div class="wrap">
    ${teamFull(lang)}
  </div>
</section>
<section class="section section-cream">
  <div class="wrap prose">
    <h2>${P.doH}</h2>
    <ul>${P.doList.map((li) => `<li>${li}</li>`).join('')}</ul>
    <div class="callout">
      <p>${P.callout}</p>
      ${playButton(lang, 'pharmaciens', T[lang].ctaHeader)}
    </div>
  </div>
</section>`;
  return layout({ lang, title: P.title, description: P.desc, path: '/pharmaciens/', current: '/pharmaciens/', body });
}

function livraison(lang) {
  const P = T[lang].pages.livraison;
  const block = ([h2, parts]) => `<h2>${h2}</h2>\n${parts.map((x) => (Array.isArray(x) ? `<ul>${x.map((li) => `<li>${li}</li>`).join('')}</ul>` : `<p>${x}</p>`)).join('\n')}`;
  const body = `
<section class="page-head">
  <div class="wrap">
    <h1>${P.h1}</h1>
    <p>${P.sub}</p>
  </div>
</section>
<section class="section" style="padding-top:0">
  <div class="wrap prose">
    ${P.blocks.map(block).join('\n    ')}
    <div class="callout">
      <p>${P.callout}</p>
      ${playButton(lang, 'livraison', T[lang].ctaHeader)}
    </div>
  </div>
</section>`;
  return layout({ lang, title: P.title, description: P.desc, path: '/livraison/', current: '/livraison/', body });
}

function faqPage(lang) {
  const t = T[lang];
  const P = t.pages.faq;
  const body = `
<section class="page-head">
  <div class="wrap">
    <h1>${P.h1}</h1>
    <p>${P.sub}</p>
  </div>
</section>
<section class="section" style="padding-top:0">
  <div class="wrap">
    ${faqHtml(t.faq)}
    <div class="callout" style="max-width:820px">
      <p>${P.callout}</p>
      ${playButton(lang, 'faq', t.ctaHeader)}
    </div>
  </div>
</section>`;
  return layout({ lang, title: P.title, description: P.desc, path: '/faq/', current: '/faq/', body, jsonld: faqJsonLd(t.faq) });
}

function catalogue(lang, products) {
  const C = T[lang].catalogue;
  const body = `
<section class="page-head" style="padding-bottom:24px">
  <div class="wrap">
    <h1>${C.h1}</h1>
    <p>${C.sub}</p>
  </div>
</section>
<section class="wrap" style="padding-bottom:var(--section)">
  <div class="toolbar">
    <div class="tabs" role="group" aria-label="${C.tabsLabel}">
      <button type="button" data-type="soin" aria-pressed="true">${C.soins}</button>
      <button type="button" data-type="parfum" aria-pressed="false">${C.parfums}</button>
    </div>
    <label class="field"><span class="visually-hidden">${C.searchLabel}</span>${icon.search}<input id="q" type="search" placeholder="${esc(C.search)}" autocomplete="off"></label>
    <div class="filters">
      <button type="button" class="chip-toggle" id="promo" aria-pressed="false">${C.promo}</button>
      <label><span class="visually-hidden">${C.brand}</span><select id="marque" class="select"><option value="">${C.allBrands}</option></select></label>
      <label><span class="visually-hidden">${C.objectif}</span><select id="effet" class="select" data-all="${esc(C.allObjectifs)}"><option value="">${C.allObjectifs}</option></select></label>
      <label><span class="visually-hidden">${C.peau}</span><select id="peau" class="select" data-all="${esc(C.allPeaux)}"><option value="">${C.allPeaux}</option></select></label>
    </div>
  </div>
  <p class="count" id="count" aria-live="polite">${C.many.replace('{n}', products.length)}</p>
  <div class="grid" id="catalogue" style="margin-top:20px" data-one="${esc(C.one)}" data-many="${esc(C.many)}" data-all="${esc(C.allBrands)}">
    ${products.map((p) => card(p, lang)).join('\n    ')}
  </div>
  <div class="empty" id="empty">
    <strong>${C.emptyT}</strong>
    ${C.emptyD}
    <div><button class="btn btn-primary btn-small" type="button" id="reset">${C.reset}</button></div>
  </div>
</section>`;
  return layout({ lang, title: C.title, description: C.desc, path: '/produits/', current: '/produits/', body });
}

/** Prix d'une fraction (même formule que createOrder) : arrondi 50 DA, 10 DA à la pièce. */
const isPiece = (u) => /^(pi[eè]ce|pieces?|pc|pcs|unit[eé]s?)$/i.test(String(u || '').trim());
function fractionPrice(p, fraction) {
  const price = Number(p.prix); const vol = Number(p.volume); const m = Number(p.marge) || 1;
  if (!(price > 0 && vol > 0 && fraction > 0)) return null;
  const x = (price / vol) * fraction * m;
  const step = isPiece(p.unite) ? 10 : 50;
  return Math.max(step, Math.floor(x / step) * step);
}

/** Options de vente d'un produit : [{ f: fraction ou 0 pour entier, label, price }]. */
function saleOptions(p, lang) {
  const S = T[lang].shop;
  const opts = [];
  if (p.vente === 'entier' || p.vente === 'les-deux') {
    opts.push({ f: 0, label: p.type === 'parfum' ? S.wholeParfum : S.whole, price: p.prix });
  }
  if (p.vente === 'fraction' || p.vente === 'les-deux') {
    for (const fr of p.fractions) {
      const price = fractionPrice(p, fr.value);
      if (price) opts.push({ f: fr.value, label: fr.label, price });
    }
  }
  return opts;
}

function buyBox(lang, p, appLink) {
  const t = T[lang];
  const S = t.shop;
  const P = t.product;
  const da = daFor(lang);
  const opts = saleOptions(p, lang);
  const buyIcons = [icon.shield, icon.refund, icon.truck, icon.cash];
  const trust = `<ul>
          ${P.buy.map((b, i) => `<li>${buyIcons[i]}${b}</li>`).join('\n          ')}
        </ul>`;
  if (!opts.length) {
    return `<div class="buy">
        <p class="buy-note">${S.unavailable}</p>
        <a class="btn btn-primary btn-lg" ${appLink}>${icon.download}${P.cta}</a>
        ${trust}
      </div>`;
  }
  const data = {
    k: p.type, id: p.id, n: fullName(p), b: p.marque, u: p.unite || '', v: p.volume || 0,
    i: p.image.startsWith('/') ? BASE + p.image : p.image,
    url: BASE + loc(lang, productPath(p)), free: p.livraisonOfferte === true,
  };
  const wholeOpt = opts.find((o) => o.f === 0);
  const fracOpts = opts.filter((o) => o.f > 0);
  const fracTitle = isPiece(p.unite) ? S.piece : S.fraction;
  const chip = (o, i) => `<label class="opt"><input type="radio" name="opt" value="${o.f}" data-price="${o.price}" data-label="${esc(o.label)}"${i === 0 ? ' checked' : ''}><span><b dir="auto">${esc(o.label)}</b><em>${da(o.price)}</em></span></label>`;
  return `<form class="buy" id="buy" data-item="${esc(JSON.stringify(data))}" data-added="${esc(S.added)}">
        ${opts.length > 1 ? `<fieldset class="opts">
          <legend class="visually-hidden">${S.chooseFraction}</legend>
          ${wholeOpt ? chip(wholeOpt, 0) : ''}
          ${fracOpts.length ? `<p class="opts-h">${fracTitle}</p><div class="opts-row">${fracOpts.map((o, i) => chip(o, wholeOpt ? i + 1 : i)).join('')}</div>` : ''}
        </fieldset>` : `<input type="hidden" name="opt" value="${opts[0].f}" data-price="${opts[0].price}" data-label="${esc(opts[0].label)}">`}
        <div class="buy-row">
          <div class="stepper" role="group" aria-label="${S.qty}">
            <button type="button" data-step="-1" aria-label="${S.minus}">−</button>
            <input type="number" name="qty" value="1" min="1" max="20" inputmode="numeric" aria-label="${S.qty}">
            <button type="button" data-step="1" aria-label="${S.plus}">+</button>
          </div>
          <button class="btn btn-primary btn-lg" type="submit">${icon.bag}${S.add}</button>
        </div>
        <p class="buy-added" role="status" hidden>${icon.check}<span>${S.added}</span><a class="link" href="${loc(lang, '/panier/')}">${S.viewCart}</a></p>
        <a class="buy-app" ${appLink}>${S.orApp}</a>
        ${trust}
      </form>`;
}

function productPage(lang, p, all) {
  const t = T[lang];
  const P = t.product;
  const da = daFor(lang);
  const url = productPath(p);
  const kind = p.type === 'parfum' ? P.parfums : P.soins;
  const tags = p.type === 'parfum'
    ? [p.version, p.pourQui, p.volume ? `${p.volume} ${P.unit(p.unite)}` : '', p.auMl ? P.auMl : '']
    : [p.effet, p.forme, p.volume ? `${p.volume} ${P.unit(p.unite)}` : '', ...(p.typeDePeau || []).map((v) => skinLabel(v, lang))];
  const related = all.filter((o) => o.id !== p.id && o.type === p.type && o.marque === p.marque).slice(0, 4);
  const more = related.length ? related : all.filter((o) => o.id !== p.id && o.type === p.type).slice(0, 4);
  const appLink = `href="${playL(lang, 'fiche-produit')}" data-app-path="${url}"`;
  const desc = clip(`${fullName(p)}${subtitle(p) ? `, ${subtitle(p).toLowerCase()}` : ''} : ${da(p.prix)}. ${p.description || P.metaFallback}`);
  const promo = p.ancienPrix > p.prix;
  const jsonld = `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org', '@type': 'Product',
    name: fullName(p), brand: { '@type': 'Brand', name: p.marque },
    image: p.image.startsWith('http') ? p.image : SITE.url + p.image,
    description: p.description || undefined,
    offers: { '@type': 'Offer', price: String(p.prix), priceCurrency: 'DZD', availability: 'https://schema.org/InStock', url: SITE.url + loc(lang, url) },
    // Avis vérifiés : étoiles possibles dans les résultats Google.
    ...(p.avisNb > 0 ? {
      aggregateRating: { '@type': 'AggregateRating', ratingValue: String(p.avisMoy), reviewCount: String(p.avisNb), bestRating: '5', worstRating: '1' },
      review: p.avis.filter((a) => a.texte).slice(0, 5).map((a) => ({
        '@type': 'Review',
        author: { '@type': 'Person', name: a.nom || 'Cliente Bellea' },
        reviewRating: { '@type': 'Rating', ratingValue: String(a.note), bestRating: '5', worstRating: '1' },
        reviewBody: a.texte,
        ...(Date.parse(a.date) ? { datePublished: new Date(Date.parse(a.date)).toISOString().slice(0, 10) } : {}),
      })),
    } : {}),
  })}</script>`;
  const text = [[P.sections[0], p.description], [P.sections[1], p.utilisation], [P.sections[2], p.ingredient]]
    .filter(([, x]) => x && x.trim())
    .map(([h2, x]) => `<h2>${h2}</h2><p dir="auto">${esc(x.trim())}</p>`).join('\n');
  const buyIcons = [icon.shield, icon.refund, icon.truck, icon.cash];

  const body = `
<div class="wrap">
  <nav class="crumbs" aria-label="${P.crumbs}">
    <a href="${loc(lang, `/produits/${p.type === 'parfum' ? '?type=parfum' : ''}`)}">${kind}</a><span aria-hidden="true">/</span><span dir="auto">${esc(p.marque)}</span>
  </nav>
  <article class="product">
    <div class="product-media">${promo ? `<span class="card-flag">−${Math.round((1 - p.prix / p.ancienPrix) * 100)}%</span>` : ''}<img src="${esc(p.image)}" alt="${esc(fullName(p))}" width="600" height="600" fetchpriority="high"></div>
    <div>
      <p class="product-brand" dir="auto">${esc(p.marque)}</p>
      <h1 dir="auto">${esc(p.nom)}</h1>
      ${p.avisNb > 0 ? `<a class="rating-line" href="#avis">${starsHtml(p.avisMoy)} <strong>${noteText(p.avisMoy, lang)}</strong> · ${lang === 'ar' ? `${p.avisNb} تقييم` : `${p.avisNb} avis`}</a>` : ''}
      ${tags.filter(Boolean).length ? `<div class="tags">${tags.filter(Boolean).map((x) => `<span class="tag" dir="auto">${esc(x)}</span>`).join('')}</div>` : ''}
      <p class="price" id="price-main">${da(p.prix)}${promo ? ` <s>${da(p.ancienPrix)}</s>` : ''}</p>
      ${p.points > 0 ? `<p class="points">${icon.star}${P.points(Math.round(p.points))}</p>` : ''}
      ${buyBox(lang, p, appLink)}
      ${text ? `<div class="product-text">${text}</div>` : ''}
      ${reviewsHtml(p, lang)}
      <div class="ask">${icon.chat}<div><strong>${P.askT}</strong><p>${P.askD}</p></div></div>
    </div>
  </article>
</div>
${more.length ? `<section class="section section-cream">
  <div class="wrap">
    <h2 dir="auto">${related.length ? esc(P.related(p.marque)) : P.others(kind)}</h2>
    <div class="grid">${more.map((o) => card(o, lang)).join('\n')}</div>
  </div>
</section>` : ''}
<div class="sticky-cta">
  <span class="price-mini">${da(saleOptions(p, lang)[0]?.price ?? p.prix)}</span>
  ${saleOptions(p, lang).length
    ? `<button class="btn btn-primary" type="submit" form="buy">${icon.bag}${t.shop.add}</button>`
    : `<a class="btn btn-primary" ${appLink}>${P.ctaShort}</a>`}
</div>`;

  return layout({
    lang, title: `${fullName(p)} : ${da(p.prix)} | Bellea`,
    description: desc, path: url, current: '/produits/', body, image: p.image, jsonld, bodyClass: 'has-sticky', bar: 'none',
  });
}

function notFound(lang) {
  const P = T[lang].pages.notFound;
  const body = `
<section class="notfound">
  <div class="wrap">
    <img src="/assets/img/bellea_pipette_b.svg" alt="" width="44" height="96">
    <h1>${P.h1}</h1>
    <p>${P.p}</p>
    <a class="btn btn-primary" href="${loc(lang, '/produits/')}">${P.btn}</a>
  </div>
</section>`;
  return layout({ lang, title: P.title, description: P.h1, path: '/404.html', body, alt: false });
}

// ---------------------------------------------------------------------------
// Fichiers techniques
// ---------------------------------------------------------------------------
const assetlinks = JSON.stringify([{
  relation: ['delegate_permission/common.handle_all_urls'],
  target: {
    namespace: 'android_app',
    package_name: SITE.package,
    // Play Console > Test et publication > Intégrité de l'application > Signature d'application :
    // copier l'empreinte SHA-256 de la « clé de signature d'application » (et celle de la clé d'importation).
    sha256_cert_fingerprints: ['REMPLACER_PAR_EMPREINTE_SHA256_PLAY_CONSOLE'],
  },
}], null, 2);

function sitemap(products) {
  const today = new Date().toISOString().slice(0, 10);
  const paths = ['/', '/produits/', '/test-peau/', ...(rdvOn() ? ['/rendez-vous/'] : []), '/pharmaciens/', '/livraison/', '/faq/', ...products.map(productPath)];
  const urls = LANGS.flatMap((l) => paths.map((p) => loc(l, p)));
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE.url}${u}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`;
}

// ---------------------------------------------------------------------------
// Génération
// ---------------------------------------------------------------------------
// Typographie française : espace insécable avant ? ! : ; % » et après «
const frenchSpaces = (html) => html.replace(/ ([?!:;%»])/g, ' $1').replace(/« /g, '« ');

const withBase = (html) => !BASE ? html : html
  .replace(/(href|src|action)="\/(?!\/)/g, `$1="${BASE}/`)
  .replace(/(srcset="|, )\/assets\//g, `$1${BASE}/assets/`);

// Empreinte du contenu dans l'adresse des fichiers (…/ecran.webp?v=3f2a9c1b) :
// quand une image, le CSS ou le JS change, les navigateurs chargent la
// nouvelle version au lieu de garder l'ancienne en cache.
const ASSET_SRC = { 'assets/img/': 'src/img/', 'assets/fonts/': 'src/fonts/', 'assets/site.css': 'src/site.css', 'assets/site.js': 'src/site.js' };
const hashCache = new Map();
function assetHash(assetPath) {
  if (hashCache.has(assetPath)) return hashCache.get(assetPath);
  const prefix = Object.keys(ASSET_SRC).find((k) => assetPath.startsWith(k));
  const file = prefix && path.join(ROOT, ASSET_SRC[prefix] + assetPath.slice(prefix.length));
  const h = file && existsSync(file) ? createHash('md5').update(readFileSync(file)).digest('hex').slice(0, 8) : '';
  hashCache.set(assetPath, h);
  return h;
}
// Les polices ne sont pas versionnées : le CSS les appelle sans empreinte, et le
// préchargement doit utiliser exactement la même adresse (sinon double téléchargement).
const withVersions = (html) => html.replace(/\/(assets\/[\w./-]+\.(?:webp|png|svg|jpg|css|js))(?![\w?])/g,
  (m, asset) => { const h = assetHash(asset); return h ? `${m}?v=${h}` : m; });

async function write(rel, content) {
  if (rel.endsWith('.html')) {
    if (!rel.startsWith('ar/')) content = frenchSpaces(content);
    content = withVersions(withBase(content));
  }
  const file = path.join(DIST, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
}

async function main() {
  const wilayas = await loadWilayas();
  RDV = await loadRdv();
  console.log(
    !institutVisible()
      ? `Institut masqué sur le site (${INSTITUT_MASQUE ? 'INSTITUT_MASQUE = true dans scripts/build.mjs' : 'désactivé par l’équipe'}).`
      : rdvOn()
        ? `Rendez-vous : ${RDV.prestations.length} prestation(s) proposée(s).`
        : 'Rendez-vous : réservation en ligne fermée ou non publiée (la page renvoie vers l’app).',
  );
  const products = (await loadProducts())
    .map((p) => ({ ...p, nom: p.nom.replace(/ %/g, '\u00a0%') })) // « 7 % » ne se coupe jamais en fin de ligne
    .sort((a, b) => a.marque.localeCompare(b.marque, 'fr') || a.nom.localeCompare(b.nom, 'fr'));
  checkShots();
  if (existsSync(DIST)) await rm(DIST, { recursive: true });
  await mkdir(DIST, { recursive: true });
  await cp(path.join(ROOT, 'src/img'), path.join(DIST, 'assets/img'), { recursive: true });
  await cp(path.join(ROOT, 'src/fonts'), path.join(DIST, 'assets/fonts'), { recursive: true });
  const css = await readFile(path.join(ROOT, 'src/site.css'), 'utf8');
  await write('assets/site.css', css.replaceAll('url("/assets/', `url("${BASE}/assets/`));
  await cp(path.join(ROOT, 'src/site.js'), path.join(DIST, 'assets/site.js'));

  const qr = await QRCode.toString(play('qr-code'), { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#141414', light: '#ffffff' } });
  const qrSvg = qr.replace('<svg ', '<svg role="img" aria-label="QR code Google Play" ');

  for (const lang of LANGS) {
    const dir = lang === 'ar' ? 'ar/' : '';
    await write(`${dir}index.html`, home(lang, products, qrSvg));
    await write(`${dir}produits/index.html`, catalogue(lang, products));
    await write(`${dir}pharmaciens/index.html`, pharmaciens(lang));
    await write(`${dir}test-peau/index.html`, quizPage(lang, products));
    await write(`${dir}panier/index.html`, checkoutPage(lang, wilayas, products));
    await write(`${dir}livraison/index.html`, livraison(lang));
    await write(`${dir}faq/index.html`, faqPage(lang));
    await write(`${dir}rendez-vous/index.html`, rdvPage(lang));
    for (const p of products) await write(`${dir}${productPath(p).slice(1)}index.html`, productPage(lang, p, products));
  }
  await write('404.html', notFound('fr'));
  await write('ar/404.html', notFound('ar'));
  await write('.well-known/assetlinks.json', assetlinks);
  await write('sitemap.xml', sitemap(products));
  await write('CNAME', 'bellea.store\n');   // domaine pour GitHub Pages
  await write('.nojekyll', '');              // GitHub Pages : publier aussi /.well-known/
  await write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE.url}/sitemap.xml\n`);

  console.log(`Site généré dans dist/ : ${products.length} fiches produit × ${LANGS.length} langues${SAMPLE ? ' (exemple)' : ''}${BASE ? `, adresses sous ${BASE}/` : ''}.`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
