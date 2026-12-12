// Parte social del nuevo Trackly: amigos, actividad, me gusta, comentarios,
// recomendaciones y denuncias. Las reglas de Firestore limitan todo a amigos.
import { auth, db } from '../config/firebase';
import {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where,
  orderBy, limit, serverTimestamp, increment, arrayUnion, arrayRemove,
} from 'firebase/firestore';
import { getUserSnap } from './userDirectory';
import { getUserPreferences } from './storageService';
import { FIELD_BY_TYPE, doneTime, touchTime } from '../shared/missionsEngine';
import { imageOfItem, titleOfItem, yearOfItem } from '../config/theme';

const ACTIVE_STATUS = {
  movie: ['Watched'],
  tv: ['Watching', 'Watched'],
  game: ['Playing', 'Played'],
  book: ['Reading', 'Read'],
};
const DONE = { movie: 'Watched', tv: 'Watched', game: 'Played', book: 'Read' };

const me = () => auth.currentUser;
const safeId = (v) => String(v ?? '').replace(/[\/\s]/g, '-').slice(0, 120);
export const activityId = (ownerId, type, itemId) => `${ownerId}_${type}_${safeId(itemId)}`;

// ---------- Preferencias (categorías activadas) ----------
let prefsCache = null;
export const invalidateEnabledTypes = () => { prefsCache = null; };
export const getEnabledTypes = async (force = false) => {
  if (!force && prefsCache && Date.now() - prefsCache.t < 5 * 60 * 1000) return prefsCache.types;
  let types = ['movie', 'tv', 'game', 'book'];
  try {
    const prefs = await getUserPreferences();
    // Las preferencias se han guardado con dos formatos según la versión:
    // 'movie'/'tv'/'game'/'book' o 'MOVIES'/'TV'/'GAMES'/'BOOKS'
    const MAP = { MOVIES: 'movie', MOVIE: 'movie', TV: 'tv', GAMES: 'game', GAME: 'game', BOOKS: 'book', BOOK: 'book' };
    if (Array.isArray(prefs?.favoriteCategories) && prefs.favoriteCategories.length) {
      const norm = [...new Set(prefs.favoriteCategories
        .map((x) => MAP[String(x).toUpperCase()] || String(x).toLowerCase())
        .filter((x) => FIELD_BY_TYPE[x]))];
      if (norm.length) types = ['movie', 'tv', 'game', 'book'].filter((t) => norm.includes(t));
    }
  } catch (e) { /* por defecto, todas */ }
  prefsCache = { t: Date.now(), types };
  return types;
};

// ---------- Yo ----------
let myDocCache = null;
export const getMyDoc = async (force = false) => {
  const u = me();
  if (!u) return null;
  if (!force && myDocCache && myDocCache.uid === u.uid && Date.now() - myDocCache.t < 60 * 1000) return myDocCache.data;
  const snap = await getDoc(doc(db, 'users', u.uid));
  const data = snap.exists() ? snap.data() : null;
  myDocCache = { uid: u.uid, t: Date.now(), data };
  return data;
};

export const myDisplayName = async () => {
  const d = await getMyDoc().catch(() => null);
  return String(d?.displayName || d?.username || d?.name || me()?.displayName || 'Usuario').slice(0, 60);
};

// ---------- Amigos ----------
let friendsCache = null;
export const getFriends = async (force = false) => {
  const u = me();
  if (!u || u.isAnonymous) return [];
  if (!force && friendsCache && friendsCache.uid === u.uid && Date.now() - friendsCache.t < 3 * 60 * 1000) {
    return friendsCache.list;
  }
  const mine = await getMyDoc(force);
  const ids = Array.isArray(mine?.friends) ? [...new Set(mine.friends.filter((x) => typeof x === 'string' && x))] : [];
  const list = await Promise.all(ids.map(async (id) => {
    try {
      const snap = await getUserSnap(id);
      if (!snap.exists()) return null;
      const d = snap.data();
      return {
        id,
        name: String(d.displayName || d.username || d.name || 'Usuario').split('@')[0],
        photo: typeof d.photoURL === 'string' ? d.photoURL : null,
        // Solo hay datos completos si esa persona también te tiene como amigo
        data: d.isPublicProfile ? null : d,
      };
    } catch (e) {
      return null;
    }
  }));
  const clean = list.filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  friendsCache = { uid: u.uid, t: Date.now(), list: clean };
  return clean;
};

export const invalidateFriends = () => { friendsCache = null; myDocCache = null; };

// Actividad reciente de los amigos, solo de las categorías que tengo activadas
export const buildActivity = (friends, enabledTypes, max = 80) => {
  const out = [];
  for (const f of friends) {
    if (!f.data) continue;
    for (const type of enabledTypes) {
      const arr = Array.isArray(f.data[FIELD_BY_TYPE[type]]) ? f.data[FIELD_BY_TYPE[type]] : [];
      for (const it of arr) {
        if (!it || it.id === undefined || !ACTIVE_STATUS[type].includes(it.status)) continue;
        const t = it.status === DONE[type] ? doneTime(it) : touchTime(it);
        out.push({
          aid: activityId(f.id, type, it.id),
          ownerId: f.id,
          ownerName: f.name,
          ownerPhoto: f.photo,
          type,
          done: it.status === DONE[type],
          rating: Number(it.userRating) > 0 ? Math.round(Number(it.userRating)) : null,
          comment: typeof it.comment === 'string' ? it.comment : '',
          t,
          item: it,
          title: titleOfItem(it),
          image: imageOfItem(it),
          year: yearOfItem(it),
        });
      }
    }
  }
  return out.sort((a, b) => b.t - a.t).slice(0, max);
};

// Notas de mis amigos para un elemento concreto
export const friendsRatingsFor = async (type, itemId) => {
  const friends = await getFriends().catch(() => []);
  const id = String(itemId);
  const out = [];
  for (const f of friends) {
    const arr = Array.isArray(f.data?.[FIELD_BY_TYPE[type]]) ? f.data[FIELD_BY_TYPE[type]] : [];
    const it = arr.find((x) => x && String(x.id) === id);
    if (!it) continue;
    const r = Number(it.userRating) > 0 ? Math.round(Number(it.userRating)) : null;
    out.push({ id: f.id, name: f.name, photo: f.photo, rating: r, status: it.status, comment: typeof it.comment === 'string' ? it.comment : '' });
  }
  return out.sort((a, b) => (b.rating || 0) - (a.rating || 0));
};

// ---------- Me gusta y comentarios ----------
export const loadReactions = async (aids) => {
  const entries = await Promise.all(aids.map(async (aid) => {
    try {
      const s = await getDoc(doc(db, 'reactions', aid));
      return [aid, s.exists() ? s.data() : null];
    } catch (e) {
      return [aid, null];
    }
  }));
  return Object.fromEntries(entries);
};

export const toggleLike = async (aid, ownerId, like) => {
  const u = me();
  if (!u) throw new Error('Sin sesión');
  const ref = doc(db, 'reactions', aid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    await updateDoc(ref, { likes: like ? arrayUnion(u.uid) : arrayRemove(u.uid), updatedAt: serverTimestamp() });
  } else if (like) {
    await setDoc(ref, { ownerId, likes: [u.uid], commentCount: 0, updatedAt: serverTimestamp() });
  }
};

export const getComments = async (aid) => {
  const snap = await getDocs(query(collection(db, 'reactions', aid, 'comments'), orderBy('createdAt', 'asc'), limit(100)));
  return snap.docs.map((d) => {
    const x = d.data();
    return { id: d.id, ...x, t: x.createdAt?.toMillis ? x.createdAt.toMillis() : Date.now() };
  });
};

export const addComment = async (aid, ownerId, text) => {
  const u = me();
  const clean = String(text || '').trim().slice(0, 280);
  if (!u || !clean) return null;
  const authorName = await myDisplayName();
  const data = {
    authorId: u.uid,
    authorName,
    authorPhoto: typeof u.photoURL === 'string' ? u.photoURL.slice(0, 500) : null,
    text: clean,
    createdAt: serverTimestamp(),
  };
  const ref = await addDoc(collection(db, 'reactions', aid, 'comments'), data);
  const rRef = doc(db, 'reactions', aid);
  const last = { authorName, text: clean.slice(0, 120) };
  try {
    const snap = await getDoc(rRef);
    if (snap.exists()) {
      await updateDoc(rRef, { commentCount: increment(1), lastComment: last, updatedAt: serverTimestamp() });
    } else {
      await setDoc(rRef, { ownerId, likes: [], commentCount: 1, lastComment: last, updatedAt: serverTimestamp() });
    }
  } catch (e) { /* el comentario ya está guardado; el contador es orientativo */ }
  return { id: ref.id, ...data, t: Date.now() };
};

export const deleteComment = async (aid, commentId) => {
  await deleteDoc(doc(db, 'reactions', aid, 'comments', commentId));
  try {
    await updateDoc(doc(db, 'reactions', aid), { commentCount: increment(-1), lastComment: null, updatedAt: serverTimestamp() });
  } catch (e) { /* orientativo */ }
};

export const report = async (kind, path, reason = '') => {
  const u = me();
  if (!u) return;
  await addDoc(collection(db, 'reports'), {
    reporterId: u.uid,
    kind,
    path: String(path).slice(0, 300),
    reason: String(reason).slice(0, 200),
    createdAt: serverTimestamp(),
  });
};

// ---------- Recomendaciones ----------
export const recommendationItem = (type, item) => ({
  type,
  id: item?.id ?? null,
  title: titleOfItem(item).slice(0, 200),
  image: item?.poster_path || imageOfItem(item) || null,
  year: yearOfItem(item) || null,
});

export const sendRecommendation = async (toIds, type, item, message = '') => {
  const u = me();
  if (!u) throw new Error('Sin sesión');
  const fromName = await myDisplayName();
  const payload = {
    fromId: u.uid,
    fromName,
    fromPhoto: typeof u.photoURL === 'string' ? u.photoURL.slice(0, 500) : null,
    item: recommendationItem(type, item),
    message: String(message || '').trim().slice(0, 200),
    status: 'new',
    createdAt: serverTimestamp(),
  };
  const results = await Promise.allSettled(
    toIds.map((toId) => addDoc(collection(db, 'recommendations'), { ...payload, toId }))
  );
  return {
    sent: results.filter((r) => r.status === 'fulfilled').length,
    failed: results.filter((r) => r.status === 'rejected').length,
  };
};

let inboxCache = null;
export const getInbox = async (force = false) => {
  const u = me();
  if (!u || u.isAnonymous) return [];
  if (!force && inboxCache && inboxCache.uid === u.uid && Date.now() - inboxCache.t < 60 * 1000) return inboxCache.list;
  const snap = await getDocs(query(collection(db, 'recommendations'), where('toId', '==', u.uid), limit(100)));
  const list = snap.docs
    .map((d) => {
      const x = d.data();
      return { id: d.id, ...x, t: x.createdAt?.toMillis ? x.createdAt.toMillis() : 0 };
    })
    .filter((r) => r.status !== 'dismissed')
    .sort((a, b) => b.t - a.t);
  inboxCache = { uid: u.uid, t: Date.now(), list };
  return list;
};

export const setRecommendationStatus = async (id, status) => {
  await updateDoc(doc(db, 'recommendations', id), { status, updatedAt: serverTimestamp() });
  if (inboxCache) {
    inboxCache.list = inboxCache.list
      .map((r) => (r.id === id ? { ...r, status } : r))
      .filter((r) => r.status !== 'dismissed');
  }
};
