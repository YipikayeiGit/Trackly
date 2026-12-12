// Tarea programada (GitHub Actions, cada hora):
//  1) Calcula los contadores globales y los guarda en publicData/globalCounts.
//  2) Mantiene publicProfiles/{uid} (nombre, foto, totales; sin correo) para
//     todas las cuentas registradas, también las que usan versiones antiguas.
// No imprime nombres, correos ni IDs: los registros del repo son públicos.
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { readFileSync } from 'node:fs';
import { compactUserData } from './compact-lib.mjs';

// El mismo motor de misiones que usa la app (src/shared/missionsEngine.js)
const engineSrc = readFileSync(new URL('../../src/shared/missionsEngine.js', import.meta.url), 'utf8');
const { computeGamification } = await import(`data:text/javascript;base64,${Buffer.from(engineSrc).toString('base64')}`);

initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = getFirestore();

const CATEGORIES = {
  movie: { field: 'watchedMovies', keys: { Watchlist: 'watchlist', Watched: 'completed' } },
  tv: { field: 'watchedTVShows', keys: { Watchlist: 'watchlist', Watching: 'playing', Watched: 'completed' } },
  game: { field: 'playedGames', keys: { Watchlist: 'watchlist', Playing: 'playing', Played: 'completed' } },
  book: { field: 'readBooks', keys: { Watchlist: 'watchlist', Reading: 'playing', Read: 'completed' } },
};
const LIST_STATS = {
  movies: ['watchedMovies', 'watchingMovies'],
  tvShows: ['watchedTVShows', 'watchingTVShows'],
  games: ['playedGames', 'playingGames'],
  books: ['readBooks', 'readingBooks'],
};

const normalize = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9ñ\s._-]/g, ' ').trim();
const buildKeywords = (name) => {
  const set = new Set();
  for (const w of normalize(name).split(/[\s._-]+/).filter(Boolean).slice(0, 6)) {
    for (let i = 1; i <= Math.min(w.length, 20); i++) set.add(w.slice(0, i));
  }
  return [...set].slice(0, 100);
};

// Cuentas anónimas (invitados): no tienen perfil público
const anonymous = new Set();
let pageToken;
do {
  const r = await getAuth().listUsers(1000, pageToken);
  r.users.forEach((u) => { if (u.providerData.length === 0) anonymous.add(u.uid); });
  pageToken = r.pageToken;
} while (pageToken);

const generatedAt = Timestamp.now();
const counts = {};
// Puntuaciones de la gente: por elemento, cuántas notas hay de cada valor (1..10)
const ratings = {};
const missionsSnap = await db.doc('publicData/missions').get();
const listsSnap = await db.doc('publicData/lists').get();
const missionsCfg = missionsSnap.exists ? missionsSnap.data() : null;
const listsCfg = listsSnap.exists ? listsSnap.data().lists || {} : {};
let gamified = 0;
// Lo más añadido (con título e imagen para enseñarlo en Inicio) y seguidores de listas públicas
const added = {};
const listFollowers = {};
const users = await db.collection('users').get();
let batch = db.batch();
let ops = 0, profiles = 0;

for (const docSnap of users.docs) {
  const d = docSnap.data();

  for (const [type, cfg] of Object.entries(CATEGORIES)) {
    const seen = new Set();
    for (const it of Array.isArray(d[cfg.field]) ? d[cfg.field] : []) {
      if (!it || it.id === undefined || it.id === null) continue;
      const countKey = cfg.keys[it.status];
      if (!countKey) continue;
      const key = `${type}-${it.id}`;
      if (seen.has(`${key}:${countKey}`)) continue;
      seen.add(`${key}:${countKey}`);
      counts[key] ??= { watchlist: 0, playing: 0, listening: 0, completed: 0 };
      counts[key][countKey] += 1;
      if (!seen.has(`${key}:added`)) {
        seen.add(`${key}:added`);
        added[key] ??= { type, id: it.id, title: String(it.name || it.title || '').slice(0, 200), image: it.poster_path || it.background_image || it.image || null, count: 0 };
        added[key].count += 1;
        if (!added[key].title && (it.name || it.title)) added[key].title = String(it.name || it.title).slice(0, 200);
      }
      const r = Math.round(Number(it.userRating));
      if (r >= 1 && r <= 10 && !seen.has(`${key}:rated`)) {
        seen.add(`${key}:rated`);
        ratings[key] ??= [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        ratings[key][r - 1] += 1;
      }
    }
  }

  for (const lid of Array.isArray(d.followedLists) ? d.followedLists : []) {
    if (typeof lid === 'string') listFollowers[lid] = (listFollowers[lid] || 0) + 1;
  }

  if (!anonymous.has(docSnap.id)) {
    const name = String(d.displayName || d.username || d.name || 'Usuario').slice(0, 60);
    const stats = {};
    for (const [k, fields] of Object.entries(LIST_STATS)) {
      stats[k] = fields.reduce((n, f) => n + (Array.isArray(d[f]) ? d[f].length : 0), 0);
    }
    batch.set(db.collection('publicProfiles').doc(docSnap.id), {
      displayName: name,
      keywords: buildKeywords(name),
      photoURL: typeof d.photoURL === 'string' ? d.photoURL.slice(0, 500) : null,
      stats,
      updatedAt: FieldValue.serverTimestamp(),
    });
    profiles++;
    if (++ops >= 400) { await batch.commit(); batch = db.batch(); ops = 0; }

    // Puntos, nivel e insignias (oficiales; la app solo los muestra)
    if (missionsCfg) {
      const g = computeGamification(d, missionsCfg, listsCfg, Date.now());
      batch.set(db.collection('gamification').doc(docSnap.id), {
        points: g.points,
        level: g.level,
        badges: g.badges.map((b) => ({ id: b.id, name: b.name, icon: b.icon || 'emoji-events', color: b.color || '#F2C14E' })),
        completed: g.missions.filter((m) => m.completed).map((m) => m.id),
        updatedAt: FieldValue.serverTimestamp(),
      });
      gamified++;
      if (++ops >= 400) { await batch.commit(); batch = db.batch(); ops = 0; }
    }
  }
}
if (ops) await batch.commit();

// Mantenimiento: compactar elementos que se hayan guardado con la sinopsis
// repetida (p. ej. desde versiones antiguas de la app). En transacción.
let compacted = 0;
for (const docSnap of users.docs) {
  if (Object.keys(compactUserData(docSnap.data()).changes).length === 0) continue;
  try {
    await db.runTransaction(async (tx) => {
      const fresh = await tx.get(docSnap.ref);
      const { changes } = compactUserData(fresh.data());
      if (Object.keys(changes).length) tx.update(docSnap.ref, changes);
    });
    compacted++;
  } catch (e) {
    console.error('No se pudo compactar un documento:', e.message);
  }
}

const payload = { counts, generatedAt, users: users.size };
const size = Buffer.byteLength(JSON.stringify(counts));
if (size > 900_000) throw new Error(`Los contadores ocupan demasiado (${size} bytes)`);
await db.doc('publicData/globalCounts').set(payload);
const topAdded = Object.values(added)
  .filter((x) => x.title && typeof x.image === 'string' && x.image)
  .sort((a, b) => b.count - a.count)
  .slice(0, 40);
await db.doc('publicData/community').set({ topAdded, listFollowers, generatedAt });
const ratingsSize = Buffer.byteLength(JSON.stringify(ratings));
if (ratingsSize < 900_000) await db.doc('publicData/ratings').set({ r: ratings, generatedAt });

console.log(`Contadores: ${Object.keys(counts).length} elementos (${Math.round(size / 1024)} KB). Perfiles públicos: ${profiles}. Documentos compactados: ${compacted}. Elementos puntuados: ${Object.keys(ratings).length}. Puntos calculados: ${gamified}.`);
