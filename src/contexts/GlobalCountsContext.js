import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { fetchGlobalCounts, itemTimestamp } from '../services/globalCountsService';
import { db, auth } from '../config/firebase';
import { ITEM_STATUS } from '../services/storageService';
import { markStartupMilestone } from '../utils/startupTiming';

// Configuración de cada categoría: colección de Firestore donde se guardan los
// items del usuario, y a qué clave de contador (watchlist/playing/completed)
// mapea cada estado posible de ITEM_STATUS.
const CATEGORY_CONFIG = {
  movie: {
    firestoreCollection: 'watchedMovies',
    statuses: ITEM_STATUS.MOVIE,
    countKeys: { WATCHLIST: 'watchlist', WATCHED: 'completed' },
  },
  tv: {
    firestoreCollection: 'watchedTVShows',
    statuses: ITEM_STATUS.TV,
    countKeys: { WATCHLIST: 'watchlist', WATCHING: 'playing', WATCHED: 'completed' },
  },
  game: {
    firestoreCollection: 'playedGames',
    statuses: ITEM_STATUS.GAME,
    countKeys: { WATCHLIST: 'watchlist', PLAYING: 'playing', PLAYED: 'completed' },
  },
  book: {
    firestoreCollection: 'readBooks',
    statuses: ITEM_STATUS.BOOK,
    countKeys: { WATCHLIST: 'watchlist', READING: 'playing', READ: 'completed' },
  },
  music: {
    firestoreCollection: 'listenedMusic',
    statuses: ITEM_STATUS.MUSIC,
    countKeys: { WATCHLIST: 'watchlist', LISTENING: 'listening', LISTENED: 'completed' },
  },
};

// Incluye todas las claves de contador posibles entre categorías (algunas usan
// "playing", música usa "listening") para que siempre existan con valor 0.
const EMPTY_COUNTS = { watchlist: 0, playing: 0, listening: 0, completed: 0 };

const GlobalCountsContext = createContext(null);

/**
 * Sustituye al patrón anterior donde cada tarjeta (MovieCard, TVCard, GameCard,
 * BookCard, MusicCard) hacía su propio getDocs(collection(db,'users')) -- una
 * lectura completa de la colección de usuarios -- en cada montaje/foco. Aquí se
 * hace una sola vez por pantalla y se sirve desde memoria a todas las tarjetas.
 */
export const GlobalCountsProvider = ({ children }) => {
  const [countsMap, setCountsMap] = useState({});
  const [includedMap, setIncludedMap] = useState({});
  const isFetchingRef = useRef(false);

  const refreshCounts = useCallback(async () => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    markStartupMilestone('global_counts_scan_start');
    try {
      // Contadores agregados (sin leer los datos de otros usuarios)
      const { counts, generatedAt } = await fetchGlobalCounts();
      markStartupMilestone('global_counts_loaded');
      const newCountsMap = counts;
      const newIncludedMap = {};

      // Qué estados del usuario actual ya estaban incluidos cuando se
      // calcularon los contadores (para no sumarlos dos veces)
      const currentUid = auth.currentUser?.uid;
      if (currentUid) {
        const mySnap = await getDoc(doc(db, 'users', currentUid));
        const userData = mySnap.exists() ? mySnap.data() : {};
        Object.entries(CATEGORY_CONFIG).forEach(([type, config]) => {
          const items = userData?.[config.firestoreCollection];
          if (!Array.isArray(items)) return;
          items.forEach(entry => {
            if (!entry || entry.id === undefined || entry.id === null) return;
            const ts = itemTimestamp(entry);
            if (generatedAt && ts && ts > generatedAt) return; // cambiado después del cálculo
            const key = `${type}-${entry.id}`;
            if (!newIncludedMap[key]) {
              newIncludedMap[key] = { watchlist: false, playing: false, listening: false, completed: false };
            }
            for (const [statusName, countKey] of Object.entries(config.countKeys)) {
              if (entry.status === config.statuses[statusName]) newIncludedMap[key][countKey] = true;
            }
          });
        });
      }

      setCountsMap(newCountsMap);
      setIncludedMap(newIncludedMap);
    } catch (error) {
      console.error('Error cargando contadores globales:', error);
    } finally {
      isFetchingRef.current = false;
    }
  }, []);

  useEffect(() => {
    refreshCounts();
  }, [refreshCounts]);

  /**
   * Devuelve los contadores para un item. Si se pasa localStatus (el estado
   * que tiene el usuario actual para ese item), y ese estado todavía no está
   * reflejado en la última lectura global (p.ej. se acaba de guardar y
   * Firestore no lo ha propagado aún), se suma +1 para que el contador no
   * parezca ir por detrás de la acción que el usuario acaba de hacer.
   */
  const getCounts = useCallback((type, id, localStatus) => {
    const key = `${type}-${id}`;
    const base = countsMap[key] || EMPTY_COUNTS;
    const config = CATEGORY_CONFIG[type];
    if (!config || !localStatus) return base;

    const included = includedMap[key] || { watchlist: false, playing: false, listening: false, completed: false };
    const result = { ...base };
    for (const [statusName, countKey] of Object.entries(config.countKeys)) {
      if (localStatus === config.statuses[statusName] && !included[countKey]) {
        result[countKey] += 1;
      }
    }
    return result;
  }, [countsMap, includedMap]);

  return (
    <GlobalCountsContext.Provider value={{ getCounts, refreshCounts }}>
      {children}
    </GlobalCountsContext.Provider>
  );
};

export const useGlobalCounts = () => {
  const context = useContext(GlobalCountsContext);
  if (!context) {
    throw new Error('useGlobalCounts debe usarse dentro de un GlobalCountsProvider');
  }
  return context;
};
