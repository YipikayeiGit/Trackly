// Estado de cada elemento en mi biblioteca (pendiente, en curso, terminado…)
// compartido por todas las tarjetas, para pintar su icono sin leer el móvil cada vez.
import { useEffect, useState } from 'react';
import { getCachedLocalList, onLocalListsChanged } from './storageService';

const KEYS = { movie: 'myMovies', tv: 'myTVShows', game: 'myGames', book: 'myBooks' };
let map = new Map();
let version = 0;
let loading = null;
const subs = new Set();

const reload = async () => {
  const next = new Map();
  for (const [type, key] of Object.entries(KEYS)) {
    const list = await getCachedLocalList(key).catch(() => []);
    for (const it of list || []) if (it && it.id !== undefined && it.status) next.set(`${type}-${it.id}`, it.status);
  }
  map = next;
  version++;
  subs.forEach((fn) => fn(version));
};

export const refreshLibraryStatus = () => {
  if (!loading) loading = reload().finally(() => { loading = null; });
  return loading;
};

onLocalListsChanged(() => { setTimeout(refreshLibraryStatus, 50); });

export const statusOf = (type, id) => map.get(`${type}-${id}`) || null;

export const useLibraryStatus = () => {
  const [, setV] = useState(version);
  useEffect(() => {
    subs.add(setV);
    if (version === 0) refreshLibraryStatus();
    return () => subs.delete(setV);
  }, []);
  return statusOf;
};
