// Comprueba que Vercel acepta una sesión real de Trackly (solo imprime códigos HTTP).
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { fuzzySearch } from '../../src/shared/searchRank.js';

initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const KEY = process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
// ¿Responde Firestore? (cuota, caídas…)
try {
  const t0 = Date.now();
  const snap = await getFirestore().doc('publicData/lists').get();
  console.log(`FIRESTORE lectura: ok (${snap.exists ? 'existe' : 'no existe'}) en ${Date.now() - t0} ms`);
  await getFirestore().doc('publicData/healthcheck').set({ at: Date.now() });
  console.log('FIRESTORE escritura: ok');
} catch (e) {
  console.log(`FIRESTORE error: ${e.code} ${String(e.message).slice(0, 200)}`);
}
const u = await getAuth().getUserByEmail('lucia.demo@trackly-demo.invalid');
const custom = await getAuth().createCustomToken(u.uid);
const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${KEY}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: custom, returnSecureToken: true }),
});
const { idToken } = await r.json();
console.log('Sesión obtenida:', !!idToken, '| proyecto del servidor:', process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ? 'definido' : 'no');
const call = async (label, headers) => {
  const res = await fetch('https://track-all-verce.vercel.app/api/tmdb', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ endpoint: '/trending/movie/week', params: {} }),
  });
  const body = await res.text();
  console.log(`${label}: HTTP ${res.status} ${res.ok ? `(${body.length} bytes)` : body.slice(0, 120)}`);
};
await call('Sin sesión', {});
await call('Con sesión real', { Authorization: `Bearer ${idToken}` });

// Búsquedas de prueba (SEARCHES="consulta1|consulta2"): solo títulos públicos
for (const q of (process.env.SEARCHES || '').split('|').filter(Boolean)) {
  for (const ep of ['/search/movie', '/search/tv']) {
    const res = await fetch('https://track-all-verce.vercel.app/api/tmdb', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ endpoint: ep, params: { query: q, language: 'es-ES' } }),
    });
    const d = await res.json().catch(() => ({}));
    console.log(`${ep} «${q}»: ${(d.results || []).slice(0, 4).map((x) => `${x.title || x.name} (${(x.release_date || x.first_air_date || '').slice(0, 4)})`).join(' · ') || 'nada'}`);
  }
}

// Motor nuevo (tolerante a faltas) con TMDB real
const tmdbCards = (type) => async (q) => {
  const res = await fetch('https://track-all-verce.vercel.app/api/tmdb', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ endpoint: `/search/${type}`, params: { query: q, language: 'es-ES' } }),
  });
  const d = await res.json().catch(() => ({}));
  return (d.results || []).map((x) => ({ type, id: x.id, title: x.title || x.name, raw: x }));
};
for (const q of (process.env.FUZZY || '').split('|').filter(Boolean)) {
  for (const type of ['movie', 'tv']) {
    const r = await fuzzySearch(tmdbCards(type), q);
    console.log(`MOTOR ${type} «${q}»: ${r.slice(0, 3).map((c) => `${c.title} (${String(c.raw.release_date || c.raw.first_air_date || '').slice(0, 4)})`).join(' · ') || 'nada'}`);
  }
}

// Google Books, igual que la app (sin clave): título, autor, año, idioma y si tiene portada
for (const q of (process.env.BOOKS || '').split('|').filter(Boolean)) {
  const u = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=40&orderBy=relevance&printType=books`;
  const raw = await fetch(u);
  const d = await raw.json().catch(() => ({}));
  console.log(`LIBROS directo «${q}»: HTTP ${raw.status} ${d.error ? '· ' + d.error.message : ''} · ${(d.items || []).length} resultados`);
  // Por nuestro proxy de Vercel (con la clave del servidor)
  const pr = await fetch(`https://track-all-verce.vercel.app/api/googlebooks?endpoint=/volumes&params=${encodeURIComponent(JSON.stringify({ q, maxResults: 40, orderBy: "relevance", printType: "books" }))}`, { headers: { Authorization: `Bearer ${idToken}` } });
  const pd = await pr.json().catch(() => ({}));
  const items = pd.items || [];
  console.log(`LIBROS proxy «${q}»: HTTP ${pr.status} ${pd.error ? '· ' + JSON.stringify(pd.error).slice(0, 100) : ''} · ${items.length} resultados`);
  items.slice(0, 40).forEach((it, i) => {
    const v = it.volumeInfo || {};
    if (i < 8 || /rulo|ruiz/i.test((v.authors || []).join(' '))) console.log(`  ${i + 1}. ${v.title}${v.subtitle ? ': ' + v.subtitle : ''} — ${(v.authors || ['?']).join(', ')} (${String(v.publishedDate || '').slice(0, 4)}, ${v.language}, ${v.imageLinks ? 'portada' : 'sin portada'})`);
  });
}

// Variantes de parámetros para un título (BOOKVAR)
const bv = process.env.BOOKVAR;
if (bv) {
  const variants = [
    { q: `intitle:"${bv}"`, orderBy: 'newest' },
    { q: `intitle:"${bv}"`, langRestrict: 'es' },
    { q: `"${bv}"`, langRestrict: 'es' },
    { q: bv, langRestrict: 'es', orderBy: 'newest' },
  ];
  for (const v of variants) {
    const pr = await fetch(`https://track-all-verce.vercel.app/api/googlebooks?endpoint=/volumes&params=${encodeURIComponent(JSON.stringify({ maxResults: 40, printType: 'books', ...v }))}`, { headers: { Authorization: `Bearer ${idToken}` } });
    const items = (await pr.json().catch(() => ({}))).items || [];
    const pos = items.findIndex((it) => /rulo/i.test((it.volumeInfo?.authors || []).join(' ')));
    console.log(`VARIANTE ${JSON.stringify(v)}: ${items.length} resultados · Rulo en posición ${pos < 0 ? 'no sale' : pos + 1}`);
  }
}
