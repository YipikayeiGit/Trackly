// Parte social del nuevo Trackly: amigos, actividad, me gusta, comentarios,
// recomendaciones y denuncias. Las reglas de Firestore limitan todo a amigos.
import { auth, db } from '../config/firebase';
import {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where,
  orderBy, limit, serverTimestamp, increment, arrayUnion, arrayRemove, writeBatch,
} from 'firebase/firestore';
import { getUserSnap, searchUsers } from './userDirectory';
export { searchUsers };
import { getUserPreferences } from './storageService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FIELD_BY_TYPE, doneTime, touchTime } from '../shared/missionsEngine';
import { imageOfItem, titleOfItem, yearOfItem } from '../config/theme';
import { tr } from '../i18n/tr';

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
        // Lo marcado como "visto hace tiempo" no es una novedad
        if (it.watchedAt === 'long_ago') continue;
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
          tvProgress: it.tvProgress || null,
          t,
          item: it,
          title: titleOfItem(it),
          image: imageOfItem(it),
          year: yearOfItem(it),
        });
      }
    }
  }
  // Misiones que han compartido
  for (const f of friends) {
    for (const m of Array.isArray(f.data?.sharedAchievements) ? f.data.sharedAchievements : []) {
      if (!m || !m.id) continue;
      if (m.kind === 'list') {
        out.push({
          kind: 'list', aid: activityId(f.id, 'mission', m.id), ownerId: f.id, ownerName: f.name, ownerPhoto: f.photo,
          type: 'mission', t: Date.parse(m.at) || 0, list: m, title: m.title,
        });
        continue;
      }
      out.push({
        kind: 'mission',
        aid: activityId(f.id, 'mission', m.id),
        ownerId: f.id,
        ownerName: f.name,
        ownerPhoto: f.photo,
        type: 'mission',
        t: Date.parse(m.at) || 0,
        mission: m,
        title: m.title,
      });
    }
  }
  return out.sort((a, b) => b.t - a.t).slice(0, max);
};

// Amigos ordenados: primero los que tienen actividad más reciente
export const sortFriendsByActivity = (friends, activity) => {
  const last = {};
  for (const a of activity) if (!last[a.ownerId] || a.t > last[a.ownerId]) last[a.ownerId] = a.t;
  return [...friends].sort((a, b) => (last[b.id] || 0) - (last[a.id] || 0));
};

// ---------- Solicitudes de amistad ----------
export const getFriendRequests = async () => {
  const u = me();
  if (!u) return { received: [], sent: [] };
  const [rec, sent] = await Promise.all([
    getDocs(query(collection(db, 'friendRequests'), where('receiverId', '==', u.uid), where('status', '==', 'pendiente'))),
    getDocs(query(collection(db, 'friendRequests'), where('senderId', '==', u.uid), where('status', '==', 'pendiente'))),
  ]);
  const withProfile = async (d, otherId) => {
    const snap = await getUserSnap(otherId).catch(() => null);
    const x = snap?.exists?.() ? snap.data() : {};
    return { id: d.id, userId: otherId, name: String(x.displayName || x.username || x.name || 'Usuario').split('@')[0], photo: x.photoURL || null };
  };
  return {
    received: await Promise.all(rec.docs.map((d) => withProfile(d, d.data().senderId))),
    sent: await Promise.all(sent.docs.map((d) => withProfile(d, d.data().receiverId))),
  };
};

// Cuántas solicitudes de amistad tengo pendientes de aceptar (para marcarlo en Social)
export const countPendingRequests = async () => {
  const u = me();
  if (!u || u.isAnonymous) return 0;
  const s = await getDocs(query(collection(db, 'friendRequests'), where('receiverId', '==', u.uid), where('status', '==', 'pendiente')));
  return s.size;
};

// Mantiene la amistad en los dos lados: se llama al abrir la app, al volver a ella y en Social
let lastSync = 0;
export const syncFriendships = async (force = false) => {
  if (!force && Date.now() - lastSync < 60 * 1000) return 0;
  lastSync = Date.now();
  return syncAcceptedRequests().catch(() => 0);
};

// Error de Firebase por falta de permiso (la otra persona aún no me tiene como amigo)
export const isNotFriendYet = (e) => e?.code === 'permission-denied' || /permission/i.test(String(e?.message || ''));

// Amistad compartida entre dos personas: id {menor}_{mayor}. Con ella los dos pueden
// verse e interactuar desde el momento en que se acepta, sin esperar a que el otro abra la app.
const pairOf = (a, b) => (a < b ? [a, b] : [b, a]);
const friendshipRef = (a, b) => doc(db, 'friendships', pairOf(a, b).join('_'));
const friendshipData = (a, b, requestId) => ({ members: pairOf(a, b), requestId, createdAt: serverTimestamp() });

// Pone al día la amistad en mi lado: añade a mis amigos a quien aceptó (o acepté) y crea la
// amistad compartida que falte (solicitudes aceptadas con versiones anteriores de la app)
export const syncAcceptedRequests = async () => {
  const u = me();
  if (!u || u.isAnonymous) return 0;
  const [sent, received, fships] = await Promise.all([
    getDocs(query(collection(db, 'friendRequests'), where('senderId', '==', u.uid), where('status', '==', 'aceptada'))),
    getDocs(query(collection(db, 'friendRequests'), where('receiverId', '==', u.uid), where('status', '==', 'aceptada'))),
    getDocs(query(collection(db, 'friendships'), where('members', 'array-contains', u.uid))).catch(() => null),
  ]);
  const have = new Set((fships?.docs || []).map((d) => d.id));
  const accepted = [
    ...sent.docs.map((d) => ({ id: d.id, other: d.data().receiverId })),
    ...received.docs.map((d) => ({ id: d.id, other: d.data().senderId })),
  ].filter((x) => typeof x.other === 'string' && x.other && x.other !== u.uid);
  if (fships) {
    await Promise.all(accepted
      .filter((x) => !have.has(pairOf(u.uid, x.other).join('_')))
      .map((x) => setDoc(friendshipRef(u.uid, x.other), friendshipData(u.uid, x.other, x.id)).catch(() => {})));
  }
  const mine = await getMyDoc(true);
  const list = new Set(Array.isArray(mine?.friends) ? mine.friends : []);
  const add = [...new Set(accepted.map((x) => x.other))].filter((x) => !list.has(x));
  if (add.length) {
    await updateDoc(doc(db, 'users', u.uid), { friends: arrayUnion(...add) });
    invalidateFriends();
  }
  return add.length;
};

export const sendFriendRequest = async (userId) => {
  const u = me();
  if (!u) throw new Error('Sin sesión');
  // ¿Me la había enviado él? Entonces se acepta directamente
  const theirs = await getDocs(query(collection(db, 'friendRequests'), where('receiverId', '==', u.uid), where('status', '==', 'pendiente')));
  const fromThem = theirs.docs.find((d) => d.data().senderId === userId);
  if (fromThem) {
    await acceptFriendRequest(fromThem.id, userId);
    return 'accepted';
  }
  const mineQ = await getDocs(query(collection(db, 'friendRequests'), where('senderId', '==', u.uid), where('receiverId', '==', userId)));
  const prev = mineQ.docs[0]?.data();
  if (prev?.status === 'aceptada') {
    await setDoc(friendshipRef(u.uid, userId), friendshipData(u.uid, userId, mineQ.docs[0].id)).catch(() => {});
    await updateDoc(doc(db, 'users', u.uid), { friends: arrayUnion(userId) });
    invalidateFriends();
    return 'friends';
  }
  if (prev?.status === 'pendiente') return 'pending';
  await addDoc(collection(db, 'friendRequests'), { senderId: u.uid, receiverId: userId, status: 'pendiente', createdAt: serverTimestamp() });
  return 'sent';
};

// Aceptar: la solicitud, la amistad compartida y mi lista, todo a la vez.
// Desde ese momento los dos podemos ver lo del otro, dar me gusta y comentar.
export const acceptFriendRequest = async (requestId, senderId) => {
  const u = me();
  const b = writeBatch(db);
  b.update(doc(db, 'friendRequests', requestId), { status: 'aceptada', updatedAt: serverTimestamp() });
  b.set(friendshipRef(u.uid, senderId), friendshipData(u.uid, senderId, requestId));
  b.update(doc(db, 'users', u.uid), { friends: arrayUnion(senderId) });
  try {
    await b.commit();
  } catch (e) {
    // Si las reglas nuevas aún no están publicadas, se acepta como antes
    await updateDoc(doc(db, 'friendRequests', requestId), { status: 'aceptada', updatedAt: serverTimestamp() });
    await updateDoc(doc(db, 'users', u.uid), { friends: arrayUnion(senderId) });
  }
  invalidateFriends();
};

export const rejectFriendRequest = async (requestId) => {
  await updateDoc(doc(db, 'friendRequests', requestId), { status: 'rechazada', updatedAt: serverTimestamp() });
};

export const cancelFriendRequest = async (requestId) => {
  await deleteDoc(doc(db, 'friendRequests', requestId));
};

// Quitar amigo: se rompe la amistad compartida y se borran las solicitudes entre los dos,
// para que no vuelva a aparecer sola al sincronizar
export const removeFriend = async (userId) => {
  const u = me();
  await updateDoc(doc(db, 'users', u.uid), { friends: arrayRemove(userId) });
  await deleteDoc(friendshipRef(u.uid, userId)).catch(() => {});
  const [a, b] = await Promise.all([
    getDocs(query(collection(db, 'friendRequests'), where('senderId', '==', u.uid), where('receiverId', '==', userId))).catch(() => null),
    getDocs(query(collection(db, 'friendRequests'), where('receiverId', '==', u.uid), where('senderId', '==', userId))).catch(() => null),
  ]);
  await Promise.all([...(a?.docs || []), ...(b?.docs || [])].map((d) => deleteDoc(d.ref).catch(() => {})));
  invalidateFriends();
};

// Compartir en Social una misión completada (lo ven tus amigos)
export const shareAchievement = async (m) => {
  const u = me();
  if (!u || u.isAnonymous) return;
  const entry = {
    id: String(m.id),
    title: String(m.title || '').slice(0, 120),
    title_en: m.title_en ? String(m.title_en).slice(0, 120) : null,
    points: Number(m.points) || 0,
    badge: m.badge ? { name: m.badge.name, name_en: m.badge.name_en || null, icon: m.badge.icon || 'military-tech', color: m.badge.color || '#F2C14E' } : null,
    kind: m.kind || 'mission',
    listId: m.listId || null,
    at: new Date().toISOString(),
  };
  const mine = await getMyDoc(true);
  const list = (Array.isArray(mine?.sharedAchievements) ? mine.sharedAchievements : []).filter((x) => x?.id !== entry.id);
  await updateDoc(doc(db, 'users', u.uid), { sharedAchievements: [entry, ...list].slice(0, 30) });
};

// Compartir una lista en Social (propia o pública). Se guarda un resumen para pintar la tarjeta;
// al tocarla se abre la lista de verdad (tus amigos pueden leer tus listas).
export const shareList = async ({ listId, source, title, title_en, count, images }) => {
  const u = me();
  if (!u || u.isAnonymous) throw new Error('Sin cuenta');
  const entry = {
    id: `list-${source}-${listId}`,
    kind: 'list',
    source,
    listId: String(listId),
    ownerId: u.uid,
    title: String(title || 'Lista').slice(0, 120),
    title_en: title_en ? String(title_en).slice(0, 120) : null,
    count: Number(count) || 0,
    images: (images || []).filter((x) => typeof x === 'string' && /^https?:/.test(x)).slice(0, 3),
    at: new Date().toISOString(),
  };
  const mine = await getMyDoc(true);
  const list = (Array.isArray(mine?.sharedAchievements) ? mine.sharedAchievements : []).filter((x) => x?.id !== entry.id);
  await updateDoc(doc(db, 'users', u.uid), { sharedAchievements: [entry, ...list].slice(0, 30) });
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

// Publicaciones de otros en las que he comentado: para avisarme si alguien responde después
const COMMENTED_KEY = 'commentedOn.v1';
const rememberCommented = async (aid, meta) => {
  try {
    const list = JSON.parse((await AsyncStorage.getItem(COMMENTED_KEY)) || '[]').filter((x) => x.aid !== aid);
    list.unshift({ aid, at: Date.now(), ...meta });
    await AsyncStorage.setItem(COMMENTED_KEY, JSON.stringify(list.slice(0, 40)));
  } catch (e) { /* nada */ }
};

export const addComment = async (aid, ownerId, text, meta = null) => {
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
  const last = { authorId: u.uid, authorName, text: clean.slice(0, 120) };
  try {
    const snap = await getDoc(rRef);
    // El primer comentario va guardado dentro de lastComment.first (las reglas solo permiten esos campos)
    const { authorId: _a, ...lastNoId } = last;
    if (snap.exists()) {
      const prev = snap.data() || {};
      const first = prev.lastComment?.first || (!(prev.commentCount > 0) ? lastNoId : null);
      await updateDoc(rRef, { commentCount: increment(1), lastComment: { ...last, ...(first ? { first } : {}) }, updatedAt: serverTimestamp() });
    } else {
      await setDoc(rRef, { ownerId, likes: [], commentCount: 1, lastComment: { ...last, first: lastNoId }, updatedAt: serverTimestamp() });
    }
  } catch (e) { /* el comentario ya está guardado; el contador es orientativo */ }
  if (ownerId !== u.uid && meta) rememberCommented(aid, { ownerId, ...meta });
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


// ---------- Avisos: "me gusta" y comentarios en mi actividad ----------
// Se leen los documentos de reacciones de mis elementos más recientes.
const SEEN_KEY = 'notifSeen.v1';
export const getMyNotifications = async (myData) => {
  const u = me();
  if (!u || u.isAnonymous) return { items: [], unread: 0 };
  const types = Object.keys(FIELD_BY_TYPE);
  const mineAsFriend = { id: u.uid, name: tr('Tú'), photo: null, data: { ...(myData || {}), sharedAchievements: (await getMyDoc().catch(() => null))?.sharedAchievements || [] } };
  const act = buildActivity([mineAsFriend], types, 80);
  const reactions = await loadReactions(act.map((a) => a.aid));
  const friends = await getFriends().catch(() => []);
  const nameOf = (id) => friends.find((f) => f.id === id)?.name || 'Alguien';
  const photoOf = (id) => friends.find((f) => f.id === id)?.photo || null;
  const items = [];
  for (const a of act) {
    const r = reactions[a.aid];
    if (!r) continue;
    const likers = (r.likes || []).filter((x) => x !== u.uid);
    if (!likers.length && !(r.commentCount > 0)) continue;
    const t = r.updatedAt?.toMillis ? r.updatedAt.toMillis() : 0;
    items.push({
      activity: { ...a, ownerName: 'ti' },
      likers: likers.map((id) => ({ id, name: nameOf(id), photo: photoOf(id) })),
      commentCount: r.commentCount || 0,
      lastComment: r.lastComment || null,
      t,
    });
  }
  // Respuestas en publicaciones de otros donde he comentado
  try {
    const commented = JSON.parse((await AsyncStorage.getItem(COMMENTED_KEY)) || '[]');
    if (commented.length) {
      const rx = await loadReactions(commented.map((c) => c.aid));
      for (const c of commented) {
        const r = rx[c.aid];
        const lc = r?.lastComment;
        const t = r?.updatedAt?.toMillis ? r.updatedAt.toMillis() : 0;
        if (!lc || !lc.authorId || lc.authorId === u.uid || t <= c.at) continue;
        items.push({
          reply: true,
          activity: { aid: c.aid, ownerId: c.ownerId, ownerName: c.ownerName, title: c.title, image: c.image, type: c.type },
          likers: [],
          commentCount: r.commentCount || 0,
          lastComment: lc,
          t,
        });
      }
    }
  } catch (e) { /* nada */ }
  items.sort((a, b) => b.t - a.t);
  const seen = Number(await AsyncStorage.getItem(SEEN_KEY)) || 0;
  return { items, unread: items.filter((x) => x.t > seen).length, seen };
};
export const markNotificationsSeen = () => AsyncStorage.setItem(SEEN_KEY, String(Date.now())).catch(() => {});
