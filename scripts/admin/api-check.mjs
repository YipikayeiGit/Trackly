// Comprueba que Vercel acepta una sesión real de Trackly (solo imprime códigos HTTP).
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { fuzzySearch } from '../../src/shared/searchRank.js';

initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const KEY = process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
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
