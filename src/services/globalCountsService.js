// Contadores globales ("X personas lo tienen en su lista").
// Los calcula cada hora una tarea en GitHub (con permisos de administrador) y
// los deja en publicData/globalCounts, de modo que la app ya no necesita leer
// los datos de todos los usuarios.
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../config/firebase';

let cache = null;
let cacheTime = 0;
let inflight = null;
const TTL = 5 * 60 * 1000;

const toMs = (v) => {
  if (!v) return 0;
  if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
  if (typeof v === 'string') return Date.parse(v) || 0;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  return 0;
};
export const itemTimestamp = (item) =>
  Math.max(toMs(item?.updatedAt), toMs(item?.timestamp), toMs(item?.addedAt));

// Devuelve { counts: { 'movie-123': {watchlist, playing, listening, completed} }, generatedAt }
export const fetchGlobalCounts = async (force = false) => {
  if (!force && cache && Date.now() - cacheTime < TTL) return cache;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const snap = await getDoc(doc(db, 'publicData', 'globalCounts'));
      const data = snap.exists() ? snap.data() : {};
      cache = { counts: data.counts || {}, generatedAt: toMs(data.generatedAt) };
      cacheTime = Date.now();
      return cache;
    } catch (e) {
      console.error('No se pudieron cargar los contadores globales:', e?.code || e?.message);
      return cache || { counts: {}, generatedAt: 0 };
    } finally {
      inflight = null;
    }
  })();
  return inflight;
};
