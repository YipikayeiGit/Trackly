// Zap TV (la app de la tele): vínculo, bandeja "Visto en Zap TV" y Tu lista Zap.
//
// La tele no tiene cuenta ni claves. Al vincularla, Trackly le da un identificador aleatorio
// largo (zapLinks/{linkId}). Con él solo puede dejar avisos de "visto" y tocar Tu lista Zap
// (zapLists/{listKey}). Nada entra en la biblioteca hasta que el usuario lo confirma aquí.
import { useEffect, useState } from 'react';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where, writeBatch, onSnapshot, runTransaction,
} from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import * as Random from 'expo-random';
import { auth, db } from '../config/firebase';
import { saveItem, getCachedLocalList, invalidateLocalListCache } from './storageService';
import { getDetails, getSeasons } from './catalogService';
import { checkProgress } from './progressService';
import { apiFetch } from '../config/apiClient';

const INBOX_DAYS = 30;
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const LOCAL_KEYS = { movie: 'myMovies', tv: 'myTVShows' };

// Identificador aleatorio de 40 caracteres (lo que la tele guarda como "llave")
export const randomId = (n = 40) => {
  let bytes = null;
  try { bytes = Random.getRandomBytes(n); } catch (e) { bytes = null; }
  let s = '';
  for (let i = 0; i < n; i++) {
    const b = bytes ? bytes[i] : Math.floor(Math.random() * 256);
    s += ABC[b % ABC.length];
  }
  return s;
};

const uid = () => auth.currentUser?.uid || null;
const prefsRef = () => doc(db, 'zapPrefs', uid());

// ---------- Estado compartido: teles vinculadas, preferencias, bandeja y lista ----------
const state = { links: [], prefs: {}, list: [], inbox: [], ready: false };
const subs = new Set();
const emit = () => subs.forEach((fn) => fn({ ...state }));
let unsubs = [];
let started = null;

const stopAll = () => { unsubs.forEach((u) => { try { u(); } catch (e) { /* nada */ } }); unsubs = []; };

const eventsBy = {};
const rebuildInbox = () => {
  const ignored = new Set((state.prefs.ignored || []).map((x) => x.key));
  const skip = { movie: !!state.prefs.skipMovies, tv: !!state.prefs.skipTv };
  const cutoff = Date.now() - INBOX_DAYS * 86400000;
  const groups = new Map();
  for (const [linkId, evs] of Object.entries(eventsBy)) {
    for (const e of evs) {
      const stale = (e.at || 0) < cutoff;
      const drop = ignored.has(e.key) || skip[e.type] || (state.prefs.hideKids && e.kids);
      if (stale || drop) {
        deleteDoc(doc(db, 'zapLinks', linkId, 'events', e.id)).catch(() => {});
        continue;
      }
      const g = groups.get(e.key) || { key: e.key, type: e.type, tmdbId: e.tmdbId, title: e.title, year: e.year, poster: e.poster, events: [], at: 0 };
      g.events.push({ ...e, linkId });
      g.at = Math.max(g.at, e.at || 0);
      if (!g.tmdbId && e.tmdbId) g.tmdbId = e.tmdbId;
      if (!g.poster && e.poster) g.poster = e.poster;
      groups.set(e.key, g);
    }
  }
  state.inbox = [...groups.values()].sort((a, b) => b.at - a.at);
};

const listenLists = () => {
  const key = state.prefs.listKey;
  if (!key) { state.list = []; return () => {}; }
  return onSnapshot(doc(db, 'zapLists', key), (s) => {
    state.list = s.exists() && Array.isArray(s.data().items) ? s.data().items : [];
    emit();
  }, () => {});
};

const start = () => {
  stopAll();
  const me = uid();
  state.links = []; state.prefs = {}; state.list = []; state.inbox = []; state.ready = false;
  Object.keys(eventsBy).forEach((k) => delete eventsBy[k]);
  if (!me || auth.currentUser?.isAnonymous) { state.ready = true; emit(); return; }
  let listOff = () => {};
  const evOffs = {};
  unsubs.push(onSnapshot(prefsRef(), (s) => {
    const prev = state.prefs.listKey;
    state.prefs = s.exists() ? s.data() : {};
    if (state.prefs.listKey !== prev) { listOff(); listOff = listenLists(); }
    rebuildInbox();
    emit();
  }, () => {}));
  unsubs.push(() => listOff());
  unsubs.push(onSnapshot(query(collection(db, 'zapLinks'), where('owner', '==', me)), (s) => {
    state.links = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    const ids = new Set(state.links.map((l) => l.id));
    for (const id of Object.keys(evOffs)) if (!ids.has(id)) { evOffs[id](); delete evOffs[id]; delete eventsBy[id]; }
    for (const id of ids) {
      if (evOffs[id]) continue;
      evOffs[id] = onSnapshot(collection(db, 'zapLinks', id, 'events'), (es) => {
        eventsBy[id] = es.docs.map((d) => ({ id: d.id, ...d.data() }));
        rebuildInbox();
        emit();
      }, () => {});
    }
    state.ready = true;
    rebuildInbox();
    emit();
  }, () => { state.ready = true; emit(); }));
  unsubs.push(() => Object.values(evOffs).forEach((u) => u()));
};

const ensureStarted = () => {
  if (started) return;
  started = true;
  try { onAuthStateChanged(auth, () => start()); } catch (e) { /* sin auth */ }
};

export const useZap = () => {
  const [s, setS] = useState({ ...state });
  useEffect(() => {
    ensureStarted();
    subs.add(setS);
    setS({ ...state });
    return () => subs.delete(setS);
  }, []);
  return s;
};

export const zapLinked = () => state.links.length > 0;

// ---------- Vincular ----------
const ensureList = async () => {
  const me = uid();
  const p = await getDoc(prefsRef());
  const prefs = p.exists() ? p.data() : {};
  if (prefs.listKey) {
    const l = await getDoc(doc(db, 'zapLists', prefs.listKey)).catch(() => null);
    if (l && l.exists()) return prefs.listKey;
  }
  const listKey = randomId();
  await setDoc(doc(db, 'zapLists', listKey), { owner: me, items: [], updatedAt: Date.now() });
  await setDoc(prefsRef(), { ...prefs, listKey }, { merge: true });
  return listKey;
};

export const pairWithCode = async (raw) => {
  const me = uid();
  if (!me) throw new Error('nologin');
  const code = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) throw new Error('badcode');
  const p = await getDoc(doc(db, 'zapPairing', code)).catch(() => null);
  if (!p || !p.exists()) throw new Error('notfound');
  const data = p.data();
  if (data.owner) throw new Error('used');
  if (Math.abs(Date.now() - Number(data.createdAt || 0)) > 30 * 60000) throw new Error('expired');
  const listKey = await ensureList();
  const linkId = randomId();
  const deviceName = String(data.deviceName || 'Zap TV').slice(0, 40);
  const b = writeBatch(db);
  b.set(doc(db, 'zapLinks', linkId), { owner: me, deviceName, createdAt: Date.now(), listKey });
  b.update(doc(db, 'zapPairing', code), { owner: me, linkId });
  await b.commit();
  return deviceName;
};

// Desvincular: la tele pierde el acceso a la bandeja y, cambiando la llave de la lista, también a ella
export const unlink = async (linkId) => {
  const me = uid();
  const evs = await getDocs(collection(db, 'zapLinks', linkId, 'events')).catch(() => null);
  if (evs && !evs.empty) {
    const b = writeBatch(db);
    evs.docs.forEach((d) => b.delete(d.ref));
    await b.commit().catch(() => {});
  }
  await deleteDoc(doc(db, 'zapCatalog', linkId)).catch(() => {});
  catalogs.delete(linkId);
  await deleteDoc(doc(db, 'zapLinks', linkId));
  const oldKey = state.prefs.listKey;
  if (!oldKey) return;
  const old = await getDoc(doc(db, 'zapLists', oldKey)).catch(() => null);
  const items = old && old.exists() ? old.data().items || [] : [];
  const listKey = randomId();
  await setDoc(doc(db, 'zapLists', listKey), { owner: me, items, updatedAt: Date.now() });
  const rest = state.links.filter((l) => l.id !== linkId);
  if (rest.length) {
    const b = writeBatch(db);
    rest.forEach((l) => b.update(doc(db, 'zapLinks', l.id), { listKey }));
    await b.commit();
  }
  await setDoc(prefsRef(), { listKey }, { merge: true });
  await deleteDoc(doc(db, 'zapLists', oldKey)).catch(() => {});
};

export const setZapPref = (patch) => setDoc(prefsRef(), patch, { merge: true });

// ---------- Bandeja ----------
const deleteGroup = async (g) => {
  const b = writeBatch(db);
  g.events.forEach((e) => b.delete(doc(db, 'zapLinks', e.linkId, 'events', e.id)));
  await b.commit();
};

export const dismissGroup = (g) => deleteGroup(g);

export const ignoreGroup = async (g) => {
  const ignored = (state.prefs.ignored || []).filter((x) => x.key !== g.key);
  ignored.unshift({ key: g.key, type: g.type, title: g.title, poster: g.poster || '' });
  await setZapPref({ ignored: ignored.slice(0, 200) });
  await deleteGroup(g).catch(() => {});
};

export const unignore = async (key) => {
  await setZapPref({ ignored: (state.prefs.ignored || []).filter((x) => x.key !== key) });
};

// Episodios del grupo en orden (para el texto "T3 · E4 y E5")
export const episodesOf = (g) => g.events
  .filter((e) => e.season)
  .map((e) => ({ season: e.season, episode: e.episode || 0 }))
  .sort((a, b) => a.season - b.season || a.episode - b.episode);

// "Lo he visto yo": película → Vista (con nota y comentario); serie → capítulos vistos y Viendo
export const acceptGroup = async (g, { rating = 0, comment = '' } = {}) => {
  if (!g.tmdbId) throw new Error('noid');
  const type = g.type === 'tv' ? 'tv' : 'movie';
  const id = String(g.tmdbId);
  const d = await getDetails(type, { id: g.tmdbId, title: g.title }).catch(() => null);
  const raw = { ...(d?.raw || { id: g.tmdbId, title: g.title, name: g.title, poster_path: g.poster }), id };
  const local = await getCachedLocalList(LOCAL_KEYS[type]).catch(() => []);
  const prev = (local || []).find((x) => x && String(x.id) === id) || null;
  const when = new Date(g.at || Date.now()).toISOString();
  if (type === 'movie') {
    const r = Number(rating) > 0 ? Number(rating) : Number(prev?.userRating) || 0;
    const text = String(comment || '').trim().slice(0, 140) || (typeof prev?.comment === 'string' ? prev.comment : '');
    await saveItem('movie', { ...raw, comment: text, watchedAt: prev?.watchedAt || when }, 'Watched', r, []);
  } else {
    const seasons = await getSeasons(g.tmdbId).catch(() => []);
    const set = new Set(Array.isArray(prev?.additionalInfo?.watchedEpisodes) ? prev.additionalInfo.watchedEpisodes : []);
    for (const ep of episodesOf(g)) {
      const s = (seasons || []).find((x) => x.season_number === ep.season);
      const e = s?.episodes?.find((x) => x.episode_number === ep.episode);
      if (e) set.add(e.id);
    }
    const all = (seasons || []).flatMap((s) => (s.season_number > 0 ? s.episodes.map((e) => e.id) : []));
    const w = [...set];
    const done = all.length > 0 && all.every((x) => set.has(x));
    let season = 0; let episode = 0;
    for (const s of seasons || []) {
      const eps = (s.episodes || []).filter((e) => set.has(e.id));
      if (eps.length && s.season_number >= season) { season = s.season_number; episode = Math.max(...eps.map((e) => e.episode_number)); }
    }
    const tvProgress = { season, episode, seasons: (seasons || []).filter((s) => s.season_number > 0).length };
    const r = Number(prev?.userRating) || 0;
    const extra = { comment: typeof prev?.comment === 'string' ? prev.comment : '', tvProgress };
    if (done) extra.watchedAt = prev?.watchedAt || when;
    await saveItem('tv', { ...raw, ...extra }, done ? 'Watched' : 'Watching', r, w);
  }
  invalidateLocalListCache(LOCAL_KEYS[type]);
  checkProgress();
  await deleteGroup(g).catch(() => {});
};

// ---------- Tu lista Zap ----------
export const zapKey = (type, id) => `${type}:${id}`;
export const inZapList = (type, id) => state.list.some((x) => x.key === zapKey(type, id));

const editList = async (fn) => {
  const key = state.prefs.listKey || (await ensureList());
  await runTransaction(db, async (t) => {
    const ref = doc(db, 'zapLists', key);
    const s = await t.get(ref);
    if (!s.exists()) throw new Error('nolist');
    const items = Array.isArray(s.data().items) ? s.data().items : [];
    const next = fn(items);
    if (next) t.update(ref, { items: next.slice(0, 400), updatedAt: Date.now() });
  });
};

export const addToZapList = async (type, item) => {
  const id = item?.id;
  if (!id || (type !== 'movie' && type !== 'tv')) return;
  const key = zapKey(type, id);
  const title = String(item.title || item.name || '').slice(0, 200);
  const date = String(item.release_date || item.first_air_date || '');
  const entry = {
    key, type, tmdbId: Number(id), title, year: Number(date.slice(0, 4)) || 0,
    poster: String(item.poster_path || '').slice(0, 120), addedAt: Date.now(), from: 'trackly', src: '',
  };
  state.list = [entry, ...state.list.filter((x) => x.key !== key)];
  emit();
  await editList((xs) => (xs.some((x) => x.key === key) ? null : [entry, ...xs]));
};

export const removeFromZapList = async (key) => {
  state.list = state.list.filter((x) => x.key !== key);
  emit();
  await editList((xs) => (xs.some((x) => x.key === key) ? xs.filter((x) => x.key !== key) : null));
};

// ---------- Lo que tiene cada tele (Dónde verla) y reproducir en ella ----------
const catalogs = new Map(); // linkId → { at, map }
const QUAL = { '4': '4K', h: 'HD' };

const parseIdx = (idx) => {
  const map = new Map();
  for (const entry of String(idx || '').split(';')) {
    const [k, v] = entry.split('=');
    if (!k || v === undefined) continue;
    const info = {};
    for (const part of v.split(',')) {
      if (!part) continue;
      const q = QUAL[part[1]] || '';
      if (part[0] === 'p') info.plex = q;
      if (part[0] === 'i') info.iptv = q;
    }
    map.set(k, info);
  }
  return map;
};

const catalogOf = async (linkId) => {
  const c = catalogs.get(linkId);
  if (c && Date.now() - c.at < 10 * 60000) return c.map;
  const s = await getDoc(doc(db, 'zapCatalog', linkId)).catch(() => null);
  const map = s && s.exists() ? parseIdx(s.data().idx) : new Map();
  catalogs.set(linkId, { at: Date.now(), map });
  return map;
};

/** En qué teles está este título: [{ linkId, deviceName, plex: '4K'|'HD'|''|undefined, iptv }] */
export const zapAvailability = async (type, id) => {
  if (!state.links.length || (type !== 'movie' && type !== 'tv') || !id) return [];
  const key = `${type === 'tv' ? 't' : 'm'}${id}`;
  const out = [];
  for (const l of state.links) {
    const info = (await catalogOf(l.id)).get(key);
    if (info) out.push({ linkId: l.id, deviceName: l.deviceName || 'Zap TV', ...info });
  }
  return out;
};

export const useZapAvailability = (type, id) => {
  const z = useZap();
  const [avail, setAvail] = useState([]);
  const linkIds = z.links.map((l) => l.id).join(',');
  useEffect(() => {
    let alive = true;
    zapAvailability(type, id).then((a) => { if (alive) setAvail(a); }).catch(() => {});
    return () => { alive = false; };
  }, [type, id, linkIds]);
  return avail;
};

/** Manda a la tele la orden de reproducir. { acked, ok, msg } */
export const playOnTv = async (linkId, type, item) => {
  const title = item?.title || item?.name || '';
  const date = String(item?.release_date || item?.first_air_date || '');
  const r = await apiFetch('/zap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op: 'play', link: linkId, type, tmdbId: Number(item?.id) || 0, title, year: Number(date.slice(0, 4)) || 0 }),
  });
  if (!r.ok) throw new Error(`http ${r.status}`);
  return r.json();
};
