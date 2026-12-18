// Cuentas de demostración para las capturas de la Play Store (Lucía y su amigo Marcos).
// - No tienen perfil público: no salen en el buscador de usuarios.
// - La contraseña se genera en cada ejecución y solo se pasa al paso siguiente del
//   workflow (enmascarada); no se guarda en ningún sitio.
// - El contenido sale de las listas públicas ya resueltas (publicData/lists).
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { randomBytes } from 'node:crypto';
import { appendFileSync } from 'node:fs';

initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const auth = getAuth();
const db = getFirestore();

const PEOPLE = {
  lucia: { email: 'lucia.demo@trackly-demo.invalid', name: 'Lucía' },
  marcos: { email: 'marcos.demo@trackly-demo.invalid', name: 'Marcos' },
};

const ensureUser = async ({ email, name }) => {
  const password = randomBytes(18).toString('base64url');
  let u;
  try {
    u = await auth.getUserByEmail(email);
    await auth.updateUser(u.uid, { password, displayName: name, emailVerified: true, disabled: false });
  } catch (e) {
    if (e.code !== 'auth/user-not-found') throw e;
    u = await auth.createUser({ email, password, displayName: name, emailVerified: true });
  }
  return { uid: u.uid, password };
};

// Al terminar el workflow: contraseña nueva que nadie conoce
if (process.env.ROTATE_ONLY) {
  for (const p of Object.values(PEOPLE)) {
    const u = await auth.getUserByEmail(p.email).catch(() => null);
    if (u) {
      const d = (await db.doc(`users/${u.uid}`).get()).data() || {};
      const n = (k) => (Array.isArray(d[k]) ? d[k].length : 'no');
      console.log(`${p.name}: pelis ${n('watchedMovies')} · series ${n('watchedTVShows')} · juegos ${n('playedGames')} · libros ${n('readBooks')} · amigos ${n('friends')}`);
    }
    if (u) await auth.updateUser(u.uid, { password: randomBytes(24).toString('base64url') });
  }
  console.log('Contraseñas demo cambiadas');
  process.exit(0);
}

// ---------- Contenido de las listas públicas ----------
const lists = (await db.doc('publicData/lists').get()).data()?.lists || {};
const byType = { movie: [], tv: [], game: [], book: [] };
const seen = new Set();
for (const l of Object.values(lists)) {
  const t = l?.type;
  if (!byType[t]) continue;
  for (const it of l.items || []) {
    const k = `${t}:${it.id}`;
    if (!it?.id || !it.image || seen.has(k)) continue;
    seen.add(k);
    byType[t].push(it);
  }
}
for (const t of Object.keys(byType)) console.log(`${t}: ${byType[t].length} disponibles`);

// Elementos con nombre conocido primero (si están en las listas), luego el resto
const pick = (type, wanted, n) => {
  const pool = byType[type];
  const out = [];
  for (const w of wanted) {
    const hit = pool.find((x) => String(x.title).toLowerCase() === w.toLowerCase());
    if (hit && !out.includes(hit)) out.push(hit);
  }
  for (const x of pool) { if (out.length >= n) break; if (!out.includes(x)) out.push(x); }
  return out.slice(0, n);
};

const DAY = 86400000;
const now = Date.now();
const savedItem = (type, it, status, { rating = null, daysAgo = 3, comment = '' } = {}) => {
  const t = now - daysAgo * DAY - Math.floor(Math.random() * 6) * 3600000;
  const year = String(it.year || '');
  const img = it.image || '';
  const tmdbPath = img.startsWith('/') ? img : '';
  const done = { movie: 'Watched', tv: 'Watched', game: 'Played', book: 'Read' }[type] === status;
  return {
    id: it.id,
    title: it.title,
    name: it.title,
    type,
    media_type: type,
    poster_path: tmdbPath,
    background_image: tmdbPath || img,
    ...(type === 'book' ? { image: img, thumbnail: img } : {}),
    release_date: year ? `${year}-01-01` : '',
    released: year ? `${year}-01-01` : '',
    first_air_date: type === 'tv' && year ? `${year}-01-01` : '',
    userRating: rating,
    status,
    watchedAt: done ? new Date(t).toISOString() : null,
    comment,
    tvProgress: null,
    addedAt: t - 2 * DAY,
    timestamp: t,
    updatedAt: t,
  };
};

// Biblioteca de Lucía (la cuenta de las capturas)
const L = {
  movie: pick('movie', ['Dune: Part Two', 'Oppenheimer', 'Interstellar', 'Sinners', 'Parasite', 'La La Land', 'Everything Everywhere All at Once', 'Spider-Man: Across the Spider-Verse', 'The Batman', 'Past Lives', 'Whiplash', 'Inception', 'Arrival', 'Barbie'], 24),
  tv: pick('tv', ['The Bear', 'Severance', 'Breaking Bad', 'The Last of Us', 'Succession', 'Arcane', 'Stranger Things', 'Shōgun', 'Dark', 'The Office'], 14),
  game: pick('game', ['The Legend of Zelda: Tears of the Kingdom', 'Elden Ring', 'Baldur\'s Gate 3', 'Hades', 'Hollow Knight', 'Red Dead Redemption 2', 'It Takes Two', 'Celeste', 'Clair Obscur: Expedition 33', 'Astro Bot'], 14),
  book: pick('book', [], 12),
};
const M = {
  movie: pick('movie', ['Sinners', 'One Battle After Another', 'Dune: Part Two', 'Oppenheimer', 'The Batman', 'Interstellar', 'Alien: Romulus', 'Gladiator II'], 16).reverse(),
  tv: pick('tv', ['Severance', 'The Bear', 'Arcane', 'The Last of Us', 'Andor'], 10).reverse(),
  game: pick('game', ['Elden Ring', 'Hades', 'Clair Obscur: Expedition 33', 'Hollow Knight'], 10).reverse(),
  book: pick('book', [], 8).reverse(),
};

const COMMENTS_L = ['Obra maestra, la banda sonora es brutal', 'Me ha encantado de principio a fin', 'Mejor de lo que esperaba', 'La volvería a ver mañana'];
const COMMENTS_M = ['Qué final, no me lo esperaba', 'Imprescindible', 'Un 10 en dirección y fotografía', 'Engancha desde el primer capítulo'];

const libraryFor = (src, comments) => {
  const out = { movie: [], tv: [], game: [], book: [] };
  const plan = {
    movie: [['Watched', 14], ['Watchlist', 10]],
    tv: [['Watching', 4], ['Watched', 5], ['Watchlist', 5]],
    game: [['Playing', 3], ['Played', 6], ['Watchlist', 5]],
    book: [['Reading', 2], ['Read', 6], ['Watchlist', 4]],
  };
  let ci = 0;
  for (const type of Object.keys(plan)) {
    let i = 0;
    for (const [status, n] of plan[type]) {
      for (let k = 0; k < n && i < src[type].length; k++, i++) {
        const done = ['Watched', 'Played', 'Read'].includes(status);
        const rating = done ? [5, 4.5, 4, 5, 3.5, 4.5, 4][i % 7] : null;
        const comment = done && i % 3 === 0 ? comments[ci++ % comments.length] : '';
        // Lo más reciente: lo primero de cada lista, repartido en los últimos días
        out[type].push(savedItem(type, src[type][i], status, { rating, comment, daysAgo: 1 + i * 3 + Object.keys(plan).indexOf(type) }));
      }
    }
  }
  return out;
};

// ---------- Cuentas ----------
const lucia = await ensureUser(PEOPLE.lucia);
const marcos = await ensureUser(PEOPLE.marcos);
const libL = libraryFor(L, COMMENTS_L);
const libM = libraryFor(M, COMMENTS_M);

const userDoc = (p, uid, other, lib) => ({
  username: p.name,
  displayName: p.name,
  name: p.name,
  email: p.email,
  demo: true,
  friends: [other],
  watchedMovies: lib.movie,
  watchedTVShows: lib.tv,
  playedGames: lib.game,
  readBooks: lib.book,
  listenedMusic: [],
  preferences: { favoriteCategories: ['movie', 'tv', 'game', 'book'], mainCategory: 'movie', theme: 'dark' },
  appVersion: 'demo',
  lastUpdated: FieldValue.serverTimestamp(),
});
await db.doc(`users/${lucia.uid}`).set(userDoc(PEOPLE.lucia, lucia.uid, marcos.uid, libL), { merge: false });
await db.doc(`users/${marcos.uid}`).set(userDoc(PEOPLE.marcos, marcos.uid, lucia.uid, libM), { merge: false });
// Sin perfil público: no salen en búsquedas
await db.doc(`publicProfiles/${lucia.uid}`).delete().catch(() => {});
await db.doc(`publicProfiles/${marcos.uid}`).delete().catch(() => {});

// Amistad aceptada entre los dos
const reqId = `demo_${marcos.uid}_${lucia.uid}`;
await db.doc(`friendRequests/${reqId}`).set({ senderId: marcos.uid, receiverId: lucia.uid, status: 'aceptada', createdAt: Timestamp.fromMillis(now - 30 * DAY) });
const pair = [lucia.uid, marcos.uid].sort();
await db.doc(`friendships/${pair.join('_')}`).set({ members: pair, requestId: reqId, createdAt: Timestamp.fromMillis(now - 30 * DAY) });

// ---------- Me gusta y comentarios ----------
const safeId = (v) => String(v ?? '').replace(/[\/\s]/g, '-').slice(0, 120);
const aid = (owner, type, id) => `${owner}_${type}_${safeId(id)}`;
const react = async (ownerId, type, item, likers, comments) => {
  const id = aid(ownerId, type, item.id);
  const ref = db.doc(`reactions/${id}`);
  const old = await ref.collection('comments').get();
  for (const d of old.docs) await d.ref.delete();
  let last = null;
  let first = null;
  for (const [i, c] of comments.entries()) {
    const at = Timestamp.fromMillis(now - (comments.length - i) * 3600000);
    await ref.collection('comments').add({ authorId: c.by.uid, authorName: c.by.name, authorPhoto: null, text: c.text, createdAt: at });
    last = { authorId: c.by.uid, authorName: c.by.name, text: c.text.slice(0, 120) };
    if (!first) first = { authorName: c.by.name, text: c.text.slice(0, 120) };
  }
  await ref.set({
    ownerId,
    likes: likers,
    commentCount: comments.length,
    lastComment: last ? { ...last, first } : null,
    updatedAt: Timestamp.fromMillis(now - 1800000),
  });
};
const L_ = { uid: lucia.uid, name: 'Lucía' };
const M_ = { uid: marcos.uid, name: 'Marcos' };
const firstDone = (lib, type) => lib[type].find((x) => x.watchedAt) || lib[type][0];
// En lo de Marcos (lo que ve Lucía en Social)
await react(marcos.uid, 'movie', firstDone(libM, 'movie'), [lucia.uid], [
  { by: L_, text: '¡Por fin la viste! ¿A que es una pasada?' },
  { by: M_, text: 'Tenías toda la razón, la quiero volver a ver en cine' },
]);
await react(marcos.uid, 'tv', libM.tv[0], [lucia.uid], [{ by: L_, text: 'Sin spoilers que voy por la mitad 😅' }]);
await react(marcos.uid, 'game', firstDone(libM, 'game'), [lucia.uid], []);
// En lo de Lucía (sus avisos)
await react(lucia.uid, 'movie', firstDone(libL, 'movie'), [marcos.uid], [{ by: M_, text: 'Totalmente de acuerdo, de lo mejor del año' }]);
await react(lucia.uid, 'game', firstDone(libL, 'game'), [marcos.uid], [{ by: M_, text: '¿Cuántas horas llevas ya?' }]);

// ---------- Recomendación de Marcos a Lucía ----------
const recs = await db.collection('recommendations').where('toId', '==', lucia.uid).get();
for (const d of recs.docs) await d.ref.delete();
const recItem = libM.tv.find((x) => !libL.tv.some((y) => String(y.id) === String(x.id))) || libM.movie[1];
await db.collection('recommendations').add({
  fromId: marcos.uid,
  fromName: 'Marcos',
  fromPhoto: null,
  toId: lucia.uid,
  item: { type: recItem.type, id: recItem.id, title: recItem.title, image: recItem.poster_path || recItem.background_image || null, year: String(recItem.release_date || '').slice(0, 4) || null },
  message: 'Te va a encantar, hazme caso',
  status: 'new',
  createdAt: Timestamp.fromMillis(now - 5 * 3600000),
});

console.log(`Lucía: ${Object.values(libL).flat().length} elementos · Marcos: ${Object.values(libM).flat().length}`);
if (process.env.GITHUB_ENV) {
  // Enmascarada antes de pasarla al siguiente paso
  console.log(`::add-mask::${lucia.password}`);
  appendFileSync(process.env.GITHUB_ENV, `DEMO_EMAIL=${PEOPLE.lucia.email}\nDEMO_PASSWORD=${lucia.password}\n`);
}
