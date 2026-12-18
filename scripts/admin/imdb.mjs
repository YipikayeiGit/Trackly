// Tarea diaria con los datos públicos de IMDb (datasets.imdbws.com):
//  1) Notas de IMDb repartidas en 64 documentos publicData/imdb_XX
//     ({ r: { "<número del tt>": [nota, votos] } }) para enseñarlas en las fichas.
//  2) Lista "Top 100 de IMDb" calculada con la fórmula de su ranking
//     (media ponderada con un mínimo de 25.000 votos), enlazada con TMDB.
import { createGunzip } from 'node:zlib';
import { Readable } from 'node:stream';
import { createInterface } from 'node:readline';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { authFetch } from './vercel-auth.mjs';

const SHARDS = 64;
const MIN_VOTES = 500;
const TOP_MIN_VOTES = 25000;
const API = 'https://track-all-verce.vercel.app/api/tmdb';

const lines = async function* (url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const rl = createInterface({ input: Readable.fromWeb(r.body).pipe(createGunzip()), crlfDelay: Infinity });
  let first = true;
  for await (const line of rl) {
    if (first) { first = false; continue; }
    yield line.split('\t');
  }
};

const shards = Array.from({ length: SHARDS }, () => ({}));
const candidates = new Map();
let kept = 0;
for await (const [tconst, avg, votes] of lines('https://datasets.imdbws.com/title.ratings.tsv.gz')) {
  const v = Number(votes);
  if (v < MIN_VOTES) continue;
  const n = Number(tconst.slice(2));
  shards[n % SHARDS][String(n)] = [Number(avg), v];
  kept++;
  if (v >= TOP_MIN_VOTES) candidates.set(tconst, { rating: Number(avg), votes: v });
}
console.log(`Notas de IMDb: ${kept} títulos con ${MIN_VOTES}+ votos`);

const movies = [];
for await (const [tconst, type, title, , , year] of lines('https://datasets.imdbws.com/title.basics.tsv.gz')) {
  if (type !== 'movie') continue;
  const c = candidates.get(tconst);
  if (c) movies.push({ tconst, title, year, ...c });
}
const C = movies.reduce((s, m) => s + m.rating, 0) / movies.length;
const wr = (m) => (m.votes / (m.votes + TOP_MIN_VOTES)) * m.rating + (TOP_MIN_VOTES / (m.votes + TOP_MIN_VOTES)) * C;
const top = movies.sort((a, b) => wr(b) - wr(a)).slice(0, 100);
console.log(`Top 100: ${top.slice(0, 10).map((m) => `${m.title} (${m.year})`).join(' · ')}`);

// Enlazar con TMDB (por el id de IMDb) a través del proxy de Trackly
const items = [];
for (const m of top) {
  try {
    const url = `${API}?endpoint=${encodeURIComponent(`/find/${m.tconst}`)}&params=${encodeURIComponent(JSON.stringify({ external_source: 'imdb_id', language: 'es-ES' }))}`;
    const d = await (await authFetch(url)).json();
    const x = d?.movie_results?.[0];
    if (x) items.push({ id: x.id, title: String(x.title || m.title).slice(0, 200), year: String(x.release_date || m.year).slice(0, 4), image: x.poster_path || null, imdb: m.rating });
    else console.warn(`  Sin TMDB: ${m.title}`);
  } catch (e) {
    console.warn(`  Error con ${m.title}`);
  }
}

const sizes = shards.map((s) => Buffer.byteLength(JSON.stringify(s)));
if (Math.max(...sizes) > 900_000) throw new Error(`Un documento de notas es demasiado grande (${Math.max(...sizes)} bytes)`);

if (process.env.DRY_RUN) {
  console.log(`Simulación: ${items.length} títulos en el top, documento de notas más grande ${Math.round(Math.max(...sizes) / 1024)} KB`);
  process.exit(0);
}

initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = getFirestore();
for (let i = 0; i < SHARDS; i += 16) {
  const batch = db.batch();
  for (let j = i; j < Math.min(i + 16, SHARDS); j++) {
    batch.set(db.doc(`publicData/imdb_${String(j).padStart(2, '0')}`), { r: shards[j], updatedAt: FieldValue.serverTimestamp() });
  }
  await batch.commit();
}
if (items.length >= 90) {
  await db.doc('publicData/lists').set({
    lists: {
      'imdb-top100': {
        id: 'imdb-top100',
        title: 'Top 100 de IMDb',
        description: 'Las 100 películas mejor valoradas por los usuarios de IMDb.',
        type: 'movie',
        icon: 'emoji-events',
        color: '#F5C518',
        category: 'Rankings',
        featured: true,
        items,
      },
    },
  }, { merge: true });
}
console.log(`Publicado: ${SHARDS} documentos de notas y el Top 100 de IMDb (${items.length} títulos).`);
