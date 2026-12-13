// Noticias, misiones, listas públicas, puntos y puntuaciones de la gente.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { auth, db } from '../config/firebase';
import { doc, getDoc, updateDoc, arrayUnion, arrayRemove } from 'firebase/firestore';
import { apiFetch } from '../config/apiClient';
import { getCachedLocalList } from './storageService';
import { computeGamification } from '../shared/missionsEngine';
import { appLang } from '../i18n/tr';

const LOCAL_KEYS = { movie: 'myMovies', tv: 'myTVShows', game: 'myGames', book: 'myBooks' };
const FIELD = { movie: 'watchedMovies', tv: 'watchedTVShows', game: 'playedGames', book: 'readBooks' };

const memo = {};
const cached = async (key, ttl, fn) => {
  const hit = memo[key];
  if (hit && Date.now() - hit.t < ttl) return hit.v;
  const v = await fn();
  memo[key] = { t: Date.now(), v };
  return v;
};
export const clearDiscoverCache = (key) => { if (key) delete memo[key]; else Object.keys(memo).forEach((k) => delete memo[k]); };

const publicDoc = (name, ttl) => cached(`pd:${name}`, ttl, async () => {
  try {
    const s = await getDoc(doc(db, 'publicData', name));
    return s.exists() ? s.data() : null;
  } catch (e) {
    return null;
  }
});

// ---------- Mis elementos guardados (del móvil, al momento) ----------
export const getMyLocalData = async () => {
  const data = {};
  await Promise.all(Object.entries(LOCAL_KEYS).map(async ([type, key]) => {
    try {
      data[FIELD[type]] = await getCachedLocalList(key);
    } catch (e) {
      data[FIELD[type]] = [];
    }
  }));
  return data;
};

// ---------- Misiones, listas y puntos ----------
// Secciones especiales del Inicio (content/home.json); null si aún no existen
export const getHomeConfig = () => publicDoc('home', 10 * 60 * 1000);
export const getMissionsConfig = () => publicDoc('missions', 10 * 60 * 1000);
export const getPublicLists = async () => (await publicDoc('lists', 10 * 60 * 1000))?.lists || {};

export const getMyGamification = async () => {
  const [cfg, lists, mine] = await Promise.all([getMissionsConfig(), getPublicLists(), getMyLocalData()]);
  if (!cfg) return null;
  return { ...computeGamification(mine, cfg, lists, Date.now()), lists };
};

export const getGamificationOf = (uid) => cached(`gam:${uid}`, 5 * 60 * 1000, async () => {
  try {
    const s = await getDoc(doc(db, 'gamification', uid));
    return s.exists() ? s.data() : null;
  } catch (e) {
    return null;
  }
});

// Listas públicas que sigo (se guardan en mi documento de usuario)
export const getFollowedLists = async () => {
  const u = auth.currentUser;
  if (!u) return [];
  try {
    const s = await getDoc(doc(db, 'users', u.uid));
    return Array.isArray(s.data()?.followedLists) ? s.data().followedLists : [];
  } catch (e) {
    return [];
  }
};

export const setFollowList = async (listId, follow) => {
  const u = auth.currentUser;
  if (!u) throw new Error('Sin sesión');
  await updateDoc(doc(db, 'users', u.uid), { followedLists: follow ? arrayUnion(listId) : arrayRemove(listId) });
};

// ---------- Seguir personas, compañías, estudios y autores ----------
// Se guardan como texto "tipo|id|nombre": person (TMDB), studio (TMDB), company (IGDB), author (libros)
export const followKey = (kind, id, name) => `${kind}|${id}|${String(name || '').replace(/\|/g, ' ')}`;
export const parseFollow = (k) => {
  const [kind, id, ...rest] = String(k).split('|');
  return { kind, id, name: rest.join('|'), key: k };
};
export const getFollowing = async () => {
  const u = auth.currentUser;
  if (!u) return [];
  try {
    const s = await getDoc(doc(db, 'users', u.uid));
    return (Array.isArray(s.data()?.following) ? s.data().following : []).map(parseFollow);
  } catch (e) {
    return [];
  }
};
export const setFollowing = async (kind, id, name, on) => {
  const u = auth.currentUser;
  if (!u) throw new Error('Sin sesión');
  const ref = doc(db, 'users', u.uid);
  if (on) {
    await updateDoc(ref, { following: arrayUnion(followKey(kind, id, name)) });
  } else {
    const cur = (await getDoc(ref)).data()?.following || [];
    const gone = cur.filter((k) => String(k).startsWith(`${kind}|${id}|`));
    if (gone.length) await updateDoc(ref, { following: arrayRemove(...gone) });
  }
  // Que los estrenos se recalculen con lo nuevo
  AsyncStorage.removeItem(`releaseAlerts.v2:${u.uid}`).catch(() => {});
};

// ---------- Puntuaciones de la gente ----------
export const getCommunityRatings = async (type, id) => {
  const d = await publicDoc('ratings', 30 * 60 * 1000);
  const counts = d?.r?.[`${type}-${id}`];
  return Array.isArray(counts) ? counts : null;
};

// ---------- Noticias ----------
const NEWS_KEY = 'newsCache.v1';
const newsKey = () => `${NEWS_KEY}.${appLang()}`;
export const getNews = (force = false) => {
  if (force) clearDiscoverCache(`news-${appLang()}`);
  const lang = appLang();
  return cached(`news-${lang}`, 15 * 60 * 1000, async () => {
    try {
      const r = await apiFetch(`/news?lang=${lang}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      const items = Array.isArray(j.items) ? j.items : [];
      AsyncStorage.setItem(newsKey(), JSON.stringify(items)).catch(() => {});
      return items;
    } catch (e) {
      try {
        const raw = await AsyncStorage.getItem(newsKey());
        return raw ? JSON.parse(raw) : [];
      } catch (e2) {
        return [];
      }
    }
  });
};

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9ñ]+/g, ' ').trim();

// Títulos que me interesan: lo que veo, juego, leo o tengo pendiente
const myTitles = async () => {
  const data = await getMyLocalData();
  const out = [];
  for (const [type, field] of Object.entries(FIELD)) {
    for (const it of data[field] || []) {
      for (const raw of [it?.title, it?.name, it?.original_title]) {
        const t = norm(raw);
        // Evitar títulos demasiado genéricos ("Up", "It", "Her"...)
        if (t.length >= 5 || (t.length >= 3 && t.includes(' '))) out.push({ t, type, title: raw });
      }
    }
  }
  const seen = new Set();
  return out.filter((x) => (seen.has(x.t) ? false : seen.add(x.t)));
};

// Marca las noticias relacionadas con mis elementos (matched) y filtra por categorías
export const getNewsFor = async (enabledTypes, force = false) => {
  const [news, titles] = await Promise.all([getNews(force), myTitles()]);
  const enabled = new Set(enabledTypes);
  return news
    .filter((n) => enabled.has(n.category))
    .map((n) => {
      const h = ` ${norm(n.title)} `;
      const hit = titles.find((x) => h.includes(` ${x.t} `));
      return hit ? { ...n, matched: hit.title, matchedType: hit.type } : n;
    });
};

// Lo más añadido en Trackly y seguidores de cada lista pública (tarea horaria)
export const getCommunity = async () => (await publicDoc('community', 15 * 60 * 1000)) || { topAdded: [], listFollowers: {} };

// Nota de IMDb (la tarea diaria guarda las notas de IMDb repartidas en 64 documentos)
export const getImdbRating = async (imdbId) => {
  const m = /^tt(\d+)$/.exec(String(imdbId || ''));
  if (!m) return null;
  const n = Number(m[1]);
  const shard = await publicDoc(`imdb_${String(n % 64).padStart(2, '0')}`, 6 * 60 * 60 * 1000);
  const r = shard?.r?.[String(n)];
  return Array.isArray(r) ? { rating: r[0], votes: r[1] } : null;
};
