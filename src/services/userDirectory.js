// Directorio de usuarios seguro.
//
// - publicProfiles/{uid}: lo único que ven los demás usuarios (nombre, foto,
//   número de elementos por categoría). Sin correo ni listas.
// - users/{uid}: datos completos; solo lo leen su dueño y sus amigos
//   (amistad confirmada por ambas partes).
import {
  doc, getDoc, setDoc, updateDoc, collection, query, where, limit, getDocs, serverTimestamp,
} from 'firebase/firestore';
import { db, auth } from '../config/firebase';
import { APP_VERSION } from '../config/appVersion';

const normalize = (text) =>
  String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ\s._-]/g, ' ')
    .trim();

// Prefijos de cada palabra del nombre: "Álvaro González" -> a, al, alv, ... g, go, gon...
export const buildKeywords = (name) => {
  const words = normalize(name).split(/[\s._-]+/).filter(Boolean);
  const set = new Set();
  for (const word of words.slice(0, 6)) {
    for (let i = 1; i <= Math.min(word.length, 20); i++) set.add(word.slice(0, i));
  }
  return [...set].slice(0, 100);
};

const LIST_STATS = {
  movies: ['watchedMovies', 'watchingMovies'],
  tvShows: ['watchedTVShows', 'watchingTVShows'],
  games: ['playedGames', 'playingGames'],
  books: ['readBooks', 'readingBooks'],
  music: ['listenedMusic', 'listeningMusic'],
};

const statsFrom = (data) => {
  const stats = {};
  for (const [key, fields] of Object.entries(LIST_STATS)) {
    stats[key] = fields.reduce((n, f) => n + (Array.isArray(data?.[f]) ? data[f].length : 0), 0);
  }
  return stats;
};

// Mantiene al día el perfil público del usuario actual y registra la
// versión de la app que usa. Se llama al iniciar sesión / abrir la app.
export const syncMyPublicProfile = async () => {
  const user = auth.currentUser;
  if (!user) return;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const data = snap.data();

    await updateDoc(ref, { appVersion: APP_VERSION, lastActiveAt: serverTimestamp() }).catch(() => {});

    if (user.isAnonymous) return; // los invitados no aparecen en el buscador
    const displayName = data.displayName || data.username || data.name || user.displayName || 'Usuario';
    await setDoc(
      doc(db, 'publicProfiles', user.uid),
      {
        displayName: String(displayName).slice(0, 60),
        keywords: buildKeywords(displayName),
        photoURL: typeof data.photoURL === 'string' ? data.photoURL.slice(0, 500) : null,
        stats: statsFrom(data),
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    );
  } catch (e) {
    console.error('No se pudo actualizar el perfil público:', e?.code || e?.message);
  }
};

const fakeSnap = (id, data) => ({ id, exists: () => !!data, data: () => data });

// Lee el documento de otro usuario. Si no es amigo (o la amistad aún no está
// confirmada por los dos), devuelve su perfil público con la misma forma que
// un DocumentSnapshot: { exists(), data() }.
export const getUserSnap = async (uid) => {
  if (!uid) return fakeSnap(uid, null);
  const me = auth.currentUser?.uid;
  if (uid !== me) {
    try {
      const full = await getDoc(doc(db, 'users', uid));
      if (full.exists()) return full;
    } catch (e) {
      if (e?.code !== 'permission-denied') throw e;
    }
    return getPublicProfileSnap(uid);
  }
  return getDoc(doc(db, 'users', uid));
};

export const getPublicProfileSnap = async (uid) => {
  try {
    const p = await getDoc(doc(db, 'publicProfiles', uid));
    if (!p.exists()) return fakeSnap(uid, null);
    const d = p.data();
    return fakeSnap(uid, {
      displayName: d.displayName,
      username: d.displayName,
      name: d.displayName,
      photoURL: d.photoURL || null,
      publicStats: d.stats || null,
      isPublicProfile: true,
    });
  } catch (e) {
    return fakeSnap(uid, null);
  }
};

// Busca usuarios por el principio de cualquier palabra de su nombre.
export const searchUsers = async (text) => {
  const terms = normalize(text).split(/[\s._-]+/).filter(Boolean);
  if (terms.length === 0) return [];
  const first = terms.sort((a, b) => b.length - a.length)[0].slice(0, 20);
  const snap = await getDocs(
    query(collection(db, 'publicProfiles'), where('keywords', 'array-contains', first), limit(25))
  );
  const me = auth.currentUser?.uid;
  return snap.docs
    .filter((d) => d.id !== me)
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((u) => terms.every((t) => (u.keywords || []).includes(t.slice(0, 20))))
    .map((u) => ({
      id: u.id,
      displayName: u.displayName || 'Usuario',
      username: u.displayName,
      photoURL: u.photoURL || null,
    }));
};
