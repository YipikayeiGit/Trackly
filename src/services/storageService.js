import AsyncStorage from '@react-native-async-storage/async-storage';
import { auth, db, isNetworkConnected, checkNetworkStatus } from '../config/firebase';
import { doc, getDoc, setDoc, updateDoc, arrayUnion, arrayRemove, serverTimestamp, collection, getDocs } from 'firebase/firestore';
import NetInfo from '@react-native-community/netinfo';
import { Platform, NativeModules } from 'react-native';

const STORAGE_KEYS = {
  GAMES: 'myGames',
  MOVIES: 'myMovies',
  TV: 'myTVShows',
  BOOKS: 'myBooks',
  MUSIC: 'myMusic',
  SYNC_QUEUE: 'syncQueue',
  LAST_SYNC: 'lastSync',
  CURRENT_USER: 'currentUser',
  USER_PREFERENCES: 'userPreferences'
};

// Caché muy breve para las listas locales (myMovies, myTVShows, etc.).
// Cada tarjeta de una categoría comprueba su propio estado leyendo y
// parseando esta lista al montarse; sin esto, al cargar una pantalla con
// 20-40 tarjetas de golpe se repetía el mismo AsyncStorage.getItem +
// JSON.parse (potencialmente de una lista grande) 20-40 veces en paralelo,
// bloqueando el hilo de JS el tiempo suficiente para que los toques se
// notaran "atascados". Con esta caché, solo la primera tarjeta de cada
// ráfaga hace el trabajo real; el resto reutiliza el resultado. El TTL es
// deliberadamente corto: es solo para colapsar la ráfaga de montajes
// simultáneos, no para servir datos desactualizados.
const localListCache = new Map();
const LOCAL_LIST_CACHE_TTL_MS = 3000;

export const getCachedLocalList = async (storageKey) => {
  const cached = localListCache.get(storageKey);
  if (cached && Date.now() - cached.timestamp < LOCAL_LIST_CACHE_TTL_MS) {
    return cached.data;
  }
  const raw = await AsyncStorage.getItem(storageKey);
  const data = raw ? JSON.parse(raw) : [];
  localListCache.set(storageKey, { data, timestamp: Date.now() });
  return data;
};

// Debe llamarse tras escribir en una de estas listas (p.ej. al cambiar el
// estado de un item) para que la siguiente lectura recoja el cambio en
// vez de servir la copia cacheada
export const invalidateLocalListCache = (storageKey) => {
  localListCache.delete(storageKey);
  localListeners.forEach((fn) => { try { fn(storageKey); } catch (e) { /* nada */ } });
};

// Aviso a quien quiera saber que ha cambiado algo de la biblioteca (iconos de estado)
const localListeners = new Set();
export const onLocalListsChanged = (fn) => {
  localListeners.add(fn);
  return () => localListeners.delete(fn);
};

export const ITEM_STATUS = {
  GAME: {
    WATCHLIST: 'Watchlist',
    PLAYING: 'Playing',
    PLAYED: 'Played'
  },
  MOVIE: {
    WATCHLIST: 'Watchlist',
    WATCHED: 'Watched'
  },
  TV: {
    WATCHLIST: 'Watchlist',
    WATCHING: 'Watching',
    WATCHED: 'Watched'
  },
  BOOK: {
    WATCHLIST: 'Watchlist',
    READING: 'Reading',
    READ: 'Read'
  },
  MUSIC: {
    WATCHLIST: 'Watchlist',
    LISTENING: 'Listening',
    LISTENED: 'Listened'
  }
};

const getFirestoreCollectionName = (type) => {
  switch(type) {
    case 'game':
      return 'playedGames';
    case 'movie':
      return 'watchedMovies';
    case 'tv':
      return 'watchedTVShows';
    case 'book':
      return 'readBooks';
    case 'music':
      return 'listenedMusic';
    default:
      return 'playedGames';
  }
};

const isConnected = async () => {
  try {
    // Comprobación instantánea a nivel de SO, sin round-trips de red
    // (antes esto hacía hasta 3 fetch HTTPS en cadena en cada llamada)
    const netState = await NetInfo.fetch();
    return netState.isConnected !== false;
  } catch (error) {
    console.log('Error verificando conectividad, asumiendo conexión:', error);
    return true; // Asumir que hay conexión en caso de error para evitar bloqueos
  }
};

const addToSyncQueue = async (operation) => {
  try {
    const queueString = await AsyncStorage.getItem(STORAGE_KEYS.SYNC_QUEUE);
    const queue = queueString ? JSON.parse(queueString) : [];
    queue.push({
      ...operation,
      timestamp: new Date().toISOString()
    });
    await AsyncStorage.setItem(STORAGE_KEYS.SYNC_QUEUE, JSON.stringify(queue));
  } catch (error) {
    console.error('Error adding to sync queue:', error);
  }
};

const syncItemWithFirestore = async (type, item, status, userRating, watchedEpisodes, operation = 'add') => {
  try {
    const user = auth.currentUser;
    if (!user) return false;

    const connected = await isConnected();
    if (!connected) {
      console.log('Sin conexión a internet, añadiendo operación a la cola');
      await addToSyncQueue({
        type,
        item,
        status,
        userRating,
        watchedEpisodes,
        operation
      });
      return false;
    }

    const firestoreCollection = getFirestoreCollectionName(type);
    const userDocRef = doc(db, 'users', user.uid);
    
    let userDoc;
    try {
      userDoc = await getDoc(userDocRef);
    } catch (error) {
      console.log('Error accediendo a Firestore, añadiendo a cola para intentar más tarde');
      await addToSyncQueue({
        type,
        item,
        status,
        userRating,
        watchedEpisodes,
        operation
      });
      return false;
    }
    
    if (!userDoc.exists()) {
      try {
        await setDoc(userDocRef, {
          username: user.displayName || 'Usuario',
          email: user.email,
          photoURL: user.photoURL,
          createdAt: serverTimestamp(),
          friends: [],
          watchedMovies: [],
          watchedTVShows: [],
          readBooks: [],
          playedGames: [],
          listenedMusic: [],
          lastUpdated: serverTimestamp()
        });
      } catch (error) {
        console.log('Error creando documento de usuario, añadiendo a cola');
        await addToSyncQueue({
          type,
          item,
          status,
          userRating,
          watchedEpisodes,
          operation
        });
        return false;
      }
    }

    const itemToSave = {
      id: item.id,
      name: item.name || item.title,
      status: status,
      userRating: userRating,
      timestamp: new Date().toISOString(),
      background_image: item.background_image || item.poster_path || item.image,
      additionalInfo: type === 'tv' ? { watchedEpisodes } : {}
    };

    try {
      if (operation === 'remove') {
        const currentItems = userDoc.exists() ? userDoc.data()[firestoreCollection] || [] : [];
        const updatedItems = currentItems.filter(i => i.id !== item.id);
        
        await updateDoc(userDocRef, {
          [firestoreCollection]: updatedItems,
          lastUpdated: serverTimestamp()
        });
      } else {
        const currentItems = userDoc.exists() ? userDoc.data()[firestoreCollection] || [] : [];
        const existingItemIndex = currentItems.findIndex(i => i.id === item.id);
        
        if (existingItemIndex !== -1) {
          currentItems[existingItemIndex] = itemToSave;
          await updateDoc(userDocRef, {
            [firestoreCollection]: currentItems,
            lastUpdated: serverTimestamp()
          });
        } else {
          await updateDoc(userDocRef, {
            [firestoreCollection]: arrayUnion(itemToSave),
            lastUpdated: serverTimestamp()
          });
        }
      }
      return true;
    } catch (error) {
      console.log('Error actualizando Firestore, añadiendo a cola');
      await addToSyncQueue({
        type,
        item,
        status,
        userRating,
        watchedEpisodes,
        operation
      });
      return false;
    }
  } catch (error) {
    console.log('Error en syncItemWithFirestore, añadiendo a cola');
    await addToSyncQueue({
      type,
      item,
      status,
      userRating,
      watchedEpisodes,
      operation
    });
    return false;
  }
};

// Devuelve un snapshot (real, o uno "sintético" con la misma forma
// .exists()/.data() si acabamos de crear el doc nosotros mismos) para que
// downloadUserDataFromFirestore pueda reutilizarlo sin volver a leer el
// mismo documento por red. En una instalación nueva esto era, junto al
// updateDoc de más de más abajo, la causa real del arranque de 30+
// segundos que reportaron los testers: la cadena getDoc -> setDoc ->
// getDoc (otra vez, el mismo doc) -> updateDoc (por no traer preferences)
// son 4 viajes de red secuenciales solo para el login, en un móvil nuevo
// con conexión mediocre eso se nota muchísimo.
const initializeFirestoreIfNeeded = async () => {
  try {
    const user = auth.currentUser;
    if (!user) return null;

    console.log('Verificando si Firestore está inicializado para el proyecto...');

    const userDocRef = doc(db, 'users', user.uid);

    try {
      const userDoc = await getDoc(userDocRef);

      if (!userDoc.exists()) {
        console.log('Inicializando documento de usuario en Firestore...');
        const newUserData = {
          username: user.displayName || 'Usuario',
          email: user.email,
          photoURL: user.photoURL,
          createdAt: new Date().toISOString(),
          lastUpdated: new Date().toISOString(),
          watchedMovies: [],
          watchedTVShows: [],
          readBooks: [],
          playedGames: [],
          listenedMusic: [],
          // Con esto ya presente, downloadUserDataFromFirestore no necesita
          // un updateDoc aparte para añadirlas justo después.
          preferences: {
            favoriteCategories: [],
            mainCategory: null,
            theme: 'dark'
          }
        };
        await setDoc(userDocRef, newUserData);
        console.log('Documento de usuario creado exitosamente en Firestore');
        return { exists: () => true, data: () => newUserData };
      } else {
        console.log('Documento de usuario ya existe en Firestore');
        return userDoc;
      }
    } catch (error) {
      if (error.code === 'unavailable' || error.code === 'resource-exhausted') {
        console.log('Firestore no está disponible: ', error.message);
        return null;
      }

      // Si el error es por falta de permisos, podemos intentar usar una colección pública
      console.log('Intentando crear una colección pública para inicializar Firestore...');
      try {
        const appStateRef = doc(db, 'appState', 'public');
        await setDoc(appStateRef, {
          lastUpdated: new Date().toISOString(),
          initialized: true
        });
        console.log('Colección pública creada exitosamente en Firestore');
        return null;
      } catch (publicError) {
        console.error('No se pudo inicializar Firestore:', publicError);
        return null;
      }
    }
  } catch (error) {
    console.error('Error en initializeFirestoreIfNeeded:', error);
    return null;
  }
};

export const handleLogin = async (userId, isGuestUser = false) => {
  try {
    // Guardar el usuario actual
    await AsyncStorage.setItem(STORAGE_KEYS.CURRENT_USER, userId);

    // Marcar si es usuario invitado
    await AsyncStorage.setItem('isGuestUser', JSON.stringify(isGuestUser));

    // Tanto usuarios normales como invitados usan Firestore (los invitados tienen UID anónimo)
    // Inicializar Firestore (crea el doc si hace falta) y reutilizar esa
    // misma lectura/escritura para descargar los datos, en vez de repetir
    // la consulta del mismo documento justo después.
    const preloadedSnapshot = await initializeFirestoreIfNeeded();

    // Descargar datos del usuario desde Firestore si hay conexión
    await downloadUserDataFromFirestore(preloadedSnapshot);

    if (isGuestUser) {
      console.log('[GUEST] Usuario invitado con UID anónimo - usando Firestore normal');
    }
    
    return true;
  } catch (error) {
    console.error('Error en handleLogin:', error);
    return false;
  }
};

export const clearAllStorage = async () => {
  try {
    // Limpiar solo el almacenamiento local, NO Firestore
    console.log('[CLEAR] Limpiando solo AsyncStorage (no Firestore)');
    
    // 🔥 NUEVO: Preservar deviceGuestUID y hasNormalAccountHistory
    const deviceGuestUID = await AsyncStorage.getItem('deviceGuestUID');
    const hasNormalAccountHistory = await AsyncStorage.getItem('hasNormalAccountHistory');
    
    await AsyncStorage.clear();
    
    // Restaurar valores importantes
    const restoredItems = [];
    if (deviceGuestUID) {
      await AsyncStorage.setItem('deviceGuestUID', deviceGuestUID);
      restoredItems.push('deviceGuestUID');
    }
    if (hasNormalAccountHistory) {
      await AsyncStorage.setItem('hasNormalAccountHistory', hasNormalAccountHistory);
      restoredItems.push('hasNormalAccountHistory');
    }
    
    console.log(`[CLEAR] AsyncStorage limpiado, preservados: ${restoredItems.join(', ') || 'ninguno'}`);
    
    return true;
  } catch (error) {
    console.error('[CLEAR] Error limpiando AsyncStorage:', error);
    return false;
  }
};

export const downloadUserDataFromFirestore = async (preloadedSnapshot = null) => {
  try {
    const user = auth.currentUser;
    if (!user) return false;

    console.log(`[DOWNLOAD] Descargando datos para usuario: ${user.uid}`);
    const userDocRef = doc(db, 'users', user.uid);

    try {
      // Si el llamante ya leyó este mismo documento hace un instante (p.ej.
      // initializeSyncProcess, que necesita comprobar si existe antes de
      // llamar aquí), reutilizar esa lectura en vez de repetir el mismo
      // getDoc - cada uno es un viaje de red completo, y en cada arranque
      // de la app se estaba pagando ese coste dos veces por nada.
      const userDoc = preloadedSnapshot || await getDoc(userDocRef);

      if (!userDoc.exists()) {
        // Verificar si el usuario se acaba de registrar y ya tiene preferencias guardadas
        console.log('[DOWNLOAD] Usuario nuevo detectado, verificando si es registro reciente');
        
        // Esperar un poco para verificar si ya hay preferencias locales de un registro reciente
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        // Buscar si hay preferencias guardadas recientemente en el contexto del registro
        let existingPrefs = null;
        try {
          const localPrefs = await AsyncStorage.getItem(STORAGE_KEYS.USER_PREFERENCES);
          if (localPrefs) {
            const parsed = JSON.parse(localPrefs);
            // Si las preferencias tienen categorías vacías, es un usuario recién registrado
            if (parsed.favoriteCategories && parsed.favoriteCategories.length === 0) {
              existingPrefs = parsed;
              console.log('[DOWNLOAD] Detectadas preferencias de registro reciente:', JSON.stringify(existingPrefs));
            }
          }
        } catch (e) {
          console.log('[DOWNLOAD] No se pudieron leer preferencias locales:', e);
        }
        
        // Crear perfil básico si no existe
        console.log('[DOWNLOAD] Usuario nuevo, creando perfil básico');
        const defaultUserData = {
          username: user.displayName || 'Usuario',
          email: user.email,
          createdAt: serverTimestamp(),
          friends: [],
          watchedMovies: [],
          watchedTVShows: [],
          readBooks: [],
          playedGames: [],
          listenedMusic: [],
          preferences: existingPrefs || {
            favoriteCategories: [],  // Mantener vacío para usuarios nuevos
            mainCategory: null,
            theme: 'dark'
          },
          lastUpdated: serverTimestamp()
        };
        
        await setDoc(userDocRef, defaultUserData);
        
        // También guardar localmente
        await AsyncStorage.setItem(STORAGE_KEYS.GAMES, JSON.stringify([]));
        await AsyncStorage.setItem(STORAGE_KEYS.MOVIES, JSON.stringify([]));
        await AsyncStorage.setItem(STORAGE_KEYS.TV, JSON.stringify([]));
        await AsyncStorage.setItem(STORAGE_KEYS.BOOKS, JSON.stringify([]));
        [STORAGE_KEYS.GAMES, STORAGE_KEYS.MOVIES, STORAGE_KEYS.TV, STORAGE_KEYS.BOOKS].forEach(invalidateLocalListCache);
        await AsyncStorage.setItem(STORAGE_KEYS.MUSIC, JSON.stringify([]));
        
        // Importante: forzar a guardar las preferencias exactamente como están definidas
        await AsyncStorage.setItem(STORAGE_KEYS.USER_PREFERENCES, JSON.stringify(defaultUserData.preferences));
        console.log('[DOWNLOAD] Preferencias por defecto guardadas:', JSON.stringify(defaultUserData.preferences));
        
        // Limpiar preferencias anteriores de otro usuario
        await AsyncStorage.removeItem(`${STORAGE_KEYS.USER_PREFERENCES}_TEMP`);
        
        return true;
      }

      // Guardar los datos del usuario actual para debug y verificación
      const currentUserID = user.uid;
      const userData = userDoc.data();
      
      console.log(`[DOWNLOAD] Datos descargados para usuario ${currentUserID}:`, JSON.stringify(userData.preferences));
      
      // Guardar todo localmente
      await AsyncStorage.setItem(STORAGE_KEYS.GAMES, JSON.stringify(userData.playedGames || []));
      await AsyncStorage.setItem(STORAGE_KEYS.MOVIES, JSON.stringify(userData.watchedMovies || []));
      await AsyncStorage.setItem(STORAGE_KEYS.TV, JSON.stringify(userData.watchedTVShows || []));
      await AsyncStorage.setItem(STORAGE_KEYS.BOOKS, JSON.stringify(userData.readBooks || []));
      // Avisar a las tarjetas (iconos de visto/pendiente) de que ya están los datos de la cuenta
      [STORAGE_KEYS.GAMES, STORAGE_KEYS.MOVIES, STORAGE_KEYS.TV, STORAGE_KEYS.BOOKS].forEach(invalidateLocalListCache);
      await AsyncStorage.setItem(STORAGE_KEYS.MUSIC, JSON.stringify(userData.listenedMusic || []));
      
      // Guardar preferencias
      if (userData.preferences) {
        // Guardar el UID del usuario junto con las preferencias para verificar
        const prefsWithUserID = {
          ...userData.preferences,
          _userID: currentUserID  // Añadir ID para debug
        };
        
        // Guardar en una clave temporal primero, para verificar la integridad
        await AsyncStorage.setItem(`${STORAGE_KEYS.USER_PREFERENCES}_TEMP`, JSON.stringify(prefsWithUserID));
        
        // Leer lo que acabamos de guardar para verificar
        const tempPrefs = await AsyncStorage.getItem(`${STORAGE_KEYS.USER_PREFERENCES}_TEMP`);
        const parsedTempPrefs = JSON.parse(tempPrefs);
        
        console.log('[DOWNLOAD] Verificación de preferencias temporales:', JSON.stringify(parsedTempPrefs));
        
        // Verificar que el ID de usuario coincide (verificación de integridad)
        if (parsedTempPrefs._userID === currentUserID) {
          // Si coincide, guardar las preferencias reales (sin el ID)
          const validPreferences = {
            favoriteCategories: Array.isArray(userData.preferences.favoriteCategories) 
              ? userData.preferences.favoriteCategories 
              : ['movie', 'tv', 'game'],
            // Conservar exactamente el valor de mainCategory (null o string)
            mainCategory: userData.preferences.mainCategory,
            theme: userData.preferences.theme || 'dark'
          };
          
          console.log('[DOWNLOAD] Guardando preferencias validadas:', JSON.stringify(validPreferences));
          await AsyncStorage.setItem(STORAGE_KEYS.USER_PREFERENCES, JSON.stringify(validPreferences));
        } else {
          console.error('[DOWNLOAD] Error de integridad en las preferencias - IDs no coinciden');
          
          // En caso de error, guardar con valores seguros
          const safePreferences = getDefaultPreferences();
          await AsyncStorage.setItem(STORAGE_KEYS.USER_PREFERENCES, JSON.stringify(safePreferences));
          
          // Actualizar en Firestore también para evitar problemas futuros
          await updateDoc(userDocRef, {
            preferences: safePreferences,
            lastUpdated: serverTimestamp()
          });
        }
      } else {
        // Si no tiene preferencias, crear con valores por defecto
        const defaultPreferences = getDefaultPreferences();
        console.log('[DOWNLOAD] No hay preferencias en Firestore, usando valores por defecto:', 
          JSON.stringify(defaultPreferences));
        
        await AsyncStorage.setItem(STORAGE_KEYS.USER_PREFERENCES, JSON.stringify(defaultPreferences));
        
        // Y actualizar en Firestore
        await updateDoc(userDocRef, {
          preferences: defaultPreferences,
          lastUpdated: serverTimestamp()
        });
      }
      
      // Limpiar la entrada temporal
      await AsyncStorage.removeItem(`${STORAGE_KEYS.USER_PREFERENCES}_TEMP`);
      
      return true;
    } catch (firestoreError) {
      console.error('[DOWNLOAD] Error Firestore:', firestoreError);
      
      // Intentar usar datos locales si hay un error con Firestore
      const localPrefs = await AsyncStorage.getItem(STORAGE_KEYS.USER_PREFERENCES);
      if (!localPrefs) {
        // Si no hay datos locales, crear valores por defecto
        const defaultPrefs = getDefaultPreferences();
        await AsyncStorage.setItem(STORAGE_KEYS.USER_PREFERENCES, JSON.stringify(defaultPrefs));
        console.log('[DOWNLOAD] Creando preferencias por defecto debido a error:', JSON.stringify(defaultPrefs));
      }
      
      return false;
    }
  } catch (error) {
    console.error('[DOWNLOAD] Error general:', error);
    return false;
  }
};

export const saveItem = async (type, item, status, userRating = null, watchedEpisodes = []) => {
  try {
    const user = auth.currentUser;
    if (!user) {
      console.log('No hay usuario para guardar el item');
      return false;
    }
    
    // Verificar si es usuario invitado
    const isGuestStr = await AsyncStorage.getItem('isGuestUser');
    const isGuest = isGuestStr ? JSON.parse(isGuestStr) : false;

    // NORMALIZACIÓN DEL ID: Asegurarse de extraer el ID correcto sin importar el origen
    let itemId = item.id;
    
    // Si es del formato fb-game-X (formato de actividad de juegos)
    if (typeof itemId === 'string' && itemId.startsWith('fb-game-')) {
      itemId = itemId.substring(8); // Extraer el ID real
      console.log('ID normalizado desde fb-game-X:', itemId);
    }
    // Si es del formato fb-movie-X (formato de actividad de películas)
    else if (typeof itemId === 'string' && itemId.startsWith('fb-movie-')) {
      itemId = itemId.substring(9); // Extraer el ID real
      console.log('ID normalizado desde fb-movie-X:', itemId);
    }
    // Si es del formato fb-tv-X (formato de actividad de series)
    else if (typeof itemId === 'string' && itemId.startsWith('fb-tv-')) {
      itemId = itemId.substring(6); // Extraer el ID real
      console.log('ID normalizado desde fb-tv-X:', itemId);
    }
    // Si es del formato fb-book-X (formato de actividad de libros)
    else if (typeof itemId === 'string' && itemId.startsWith('fb-book-')) {
      itemId = itemId.substring(8); // Extraer el ID real
      console.log('ID normalizado desde fb-book-X:', itemId);
    }
    // Si es del formato fb-music-X (formato de actividad de música)
    else if (typeof itemId === 'string' && itemId.startsWith('fb-music-')) {
      itemId = itemId.substring(9); // Extraer el ID real
      console.log('ID normalizado desde fb-music-X:', itemId);
    }
    // Formato antiguo fb-userid-realid
    else if (typeof itemId === 'string' && itemId.startsWith('fb-')) {
      const parts = itemId.split('-');
      if (parts.length >= 3) {
        itemId = parts.slice(2).join('-');
        console.log('ID normalizado desde formato antiguo fb-userid-realid:', itemId);
      }
    }
    
    // Verificar IDs alternativos según el tipo de contenido
    if (!itemId) {
      if (type === 'movie' && item.tmdb_id) itemId = item.tmdb_id;
      else if (type === 'tv' && item.tmdb_id) itemId = item.tmdb_id;
      else if (type === 'game' && item.game_id) itemId = item.game_id;
      else if (type === 'book' && item.book_id) itemId = item.book_id;
      else if (type === 'music' && item.music_id) itemId = item.music_id;
    }
    
    // Si después de todas las normalizaciones seguimos sin ID, generamos uno basado en el nombre
    if (!itemId && (item.name || item.title)) {
      const baseName = (item.name || item.title).toLowerCase().replace(/[^a-z0-9]/g, '-');
      itemId = `name-${baseName}-${Date.now()}`;
      console.log('Generando ID basado en nombre:', itemId);
    }
    
    // ASEGURAR PRESENCIA DE CAMPOS CRÍTICOS
    const normalizedItem = {
      ...item,
      id: itemId,
      type: type,
      media_type: type
    };

    // Determinar la clave del almacenamiento
    const storageKey = 
      type === 'game' ? STORAGE_KEYS.GAMES :
      type === 'movie' ? STORAGE_KEYS.MOVIES :
      type === 'tv' ? STORAGE_KEYS.TV :
      type === 'book' ? STORAGE_KEYS.BOOKS :
      STORAGE_KEYS.MUSIC;
    
    // Obtener items actuales
    const existingItemsStr = await AsyncStorage.getItem(storageKey);
    const itemsList = existingItemsStr ? JSON.parse(existingItemsStr) : [];
    
    // Buscar si el ítem ya existe para preservar la fecha original de adición
    // IMPORTANTE: Buscar por el ID normalizado
    const existingItem = itemsList.find(i => i.id === itemId);
    
    // Si el ítem existía, asegurarse de que item tenga la fecha original de adición
    if (existingItem && existingItem.addedAt) {
      normalizedItem.addedAt = existingItem.addedAt;
    }
    // Conservar la fecha en que se terminó y el comentario corto si la pantalla no los manda
    if (existingItem) {
      for (const k of ['watchedAt', 'comment', 'timestamp', 'tvProgress']) {
        if (normalizedItem[k] === undefined && existingItem[k] !== undefined) normalizedItem[k] = existingItem[k];
      }
    }
    // Al marcarlo como terminado por primera vez se apunta la fecha (se puede cambiar en la ficha)
    const DONE_BY_TYPE = { movie: 'Watched', tv: 'Watched', game: 'Played', book: 'Read' };
    if (status && status === DONE_BY_TYPE[type] && (!existingItem || existingItem.status !== status) && !normalizedItem.watchedAt) {
      normalizedItem.watchedAt = new Date().toISOString();
    }
    
    // Crear el objeto a guardar usando buildSavedItem
    // La nota solo sale del parámetro (o de tu propia nota ya guardada), nunca de los datos que
    // traiga el elemento, que pueden ser de otra persona. 0 = quitar la nota.
    let effectiveRating;
    if (userRating === 0) effectiveRating = null;
    else if (Number(userRating) > 0) effectiveRating = Number(userRating);
    else effectiveRating = existingItem && Number(existingItem.userRating) > 0 ? Number(existingItem.userRating) : null;
    normalizedItem.userRating = effectiveRating;
    const itemToSave = status === null ? null : buildSavedItem(normalizedItem, status, effectiveRating);
    
    // Añadir información adicional para series de TV
    if (itemToSave && type === 'tv') {
      itemToSave.additionalInfo = { watchedEpisodes };
    }
    
    // Actualizar lista local
    let updatedItems;
    if (status === null) {
      // Si status es null, eliminar el item
      updatedItems = itemsList.filter(i => i.id !== itemId);
    } else {
      // Buscar y actualizar, o añadir
      const existingIndex = itemsList.findIndex(i => i.id === itemId);
      if (existingIndex !== -1) {
        updatedItems = [...itemsList];
        updatedItems[existingIndex] = itemToSave;
      } else {
        updatedItems = [...itemsList, itemToSave];
      }
    }
    
    // Guardar inmediatamente de manera local
    await AsyncStorage.setItem(storageKey, JSON.stringify(updatedItems));
    invalidateLocalListCache(storageKey);
    console.log(`Item guardado localmente en ${storageKey} con ID: ${itemId}`);
    
    // Tanto usuarios normales como invitados sincronizan con Firestore
    // Intentar sincronizar con Firestore en background
    try {
      const firestoreCollection = getFirestoreCollectionName(type);
      const userDocRef = doc(db, 'users', user.uid);
      
      // Obtener documento actual
      try {
        const userDoc = await getDoc(userDocRef);
        
        // Si no existe, crear un documento básico
        if (!userDoc.exists()) {
          await setDoc(userDocRef, {
            username: user.displayName || 'Usuario',
            email: user.email,
            createdAt: serverTimestamp(),
            watchedMovies: [],
            watchedTVShows: [],
            readBooks: [],
            playedGames: [],
            listenedMusic: [],
            lastUpdated: serverTimestamp()
          });
        }
        
        // Actualizar el documento con los nuevos datos
        await updateDoc(userDocRef, {
          [firestoreCollection]: updatedItems,
          lastUpdated: serverTimestamp()
        });
        console.log(`Item sincronizado con Firestore en ${firestoreCollection}`);
      } catch (firestoreError) {
        console.log('Error accediendo a Firestore, guardado sólo localmente:', firestoreError);
        // No mostrar el error al usuario, ya tenemos guardado localmente
      }
          } catch (syncError) {
        console.log('Error intentando sincronizar:', syncError);
        // No mostrar el error al usuario, ya tenemos guardado localmente
      }
    
    return true;
  } catch (error) {
    console.error('Error general guardando item:', error);
    return false;
  }
};

// Caché en memoria de muy corta duración para getItemStatus. Antes cada llamada
// hacía isConnected() + un getDoc completo del documento del usuario, y con listas
// de varios elementos (cada uno con su propio badge de estado) se repetía esto
// decenas de veces en pocos segundos. El TTL es deliberadamente corto para que
// nunca se note el estado como "atascado" tras un cambio real.
const ITEM_STATUS_CACHE_TTL_MS = 10000;
const itemStatusCache = new Map();

export const getItemStatus = async (type, itemId) => {
  const cacheKey = `${type}-${itemId}`;
  const cached = itemStatusCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < ITEM_STATUS_CACHE_TTL_MS) {
    return cached.value;
  }
  const value = await getItemStatusUncached(type, itemId);
  itemStatusCache.set(cacheKey, { value, timestamp: Date.now() });
  return value;
};

const getItemStatusUncached = async (type, itemId) => {
  try {
    if (!type || !itemId) {
      console.error('getItemStatus: tipo o itemId inválidos', { type, itemId });
      return null;
    }

    // NORMALIZACIÓN DEL ID: mismo procedimiento que en saveItem
    let normalizedId = itemId;
    
    // Si es del formato fb-game-X (formato de actividad de juegos)
    if (typeof normalizedId === 'string' && normalizedId.startsWith('fb-game-')) {
      normalizedId = normalizedId.substring(8); // Extraer el ID real
      console.log('getItemStatus - ID normalizado desde fb-game-X:', normalizedId);
    }
    // Si es del formato fb-movie-X (formato de actividad de películas)
    else if (typeof normalizedId === 'string' && normalizedId.startsWith('fb-movie-')) {
      normalizedId = normalizedId.substring(9); // Extraer el ID real
      console.log('getItemStatus - ID normalizado desde fb-movie-X:', normalizedId);
    }
    // Si es del formato fb-tv-X (formato de actividad de series)
    else if (typeof normalizedId === 'string' && normalizedId.startsWith('fb-tv-')) {
      normalizedId = normalizedId.substring(6); // Extraer el ID real
      console.log('getItemStatus - ID normalizado desde fb-tv-X:', normalizedId);
    }
    // Si es del formato fb-book-X (formato de actividad de libros)
    else if (typeof normalizedId === 'string' && normalizedId.startsWith('fb-book-')) {
      normalizedId = normalizedId.substring(8); // Extraer el ID real
      console.log('getItemStatus - ID normalizado desde fb-book-X:', normalizedId);
    }
    // Si es del formato fb-music-X (formato de actividad de música)
    else if (typeof normalizedId === 'string' && normalizedId.startsWith('fb-music-')) {
      normalizedId = normalizedId.substring(9); // Extraer el ID real
      console.log('getItemStatus - ID normalizado desde fb-music-X:', normalizedId);
    }
    // Formato antiguo fb-userid-realid
    else if (typeof normalizedId === 'string' && normalizedId.startsWith('fb-')) {
      const parts = normalizedId.split('-');
      if (parts.length >= 3) {
        normalizedId = parts.slice(2).join('-');
        console.log('getItemStatus - ID normalizado desde formato antiguo fb-userid-realid:', normalizedId);
      }
    }

    const user = auth.currentUser;
    if (user) {
      // PRIMERO: Buscar en Firestore (tanto usuarios normales como invitados)
      try {
          const connected = await isConnected();
          if (connected) {
            const firestoreCollection = getFirestoreCollectionName(type);
            const userDocRef = doc(db, 'users', user.uid);
            const userDoc = await getDoc(userDocRef);
            
            if (userDoc.exists()) {
              const userData = userDoc.data();
              const items = userData[firestoreCollection] || [];
              
              console.log(`Buscando en Firestore item con ID ${normalizedId} en ${items.length} elementos`);
              
              // Buscar el item en Firestore
              const foundItem = items.find(item => {
                // Convertir ambos IDs a string para comparación
                const itemIdStr = String(item.id);
                const normalizedIdStr = String(normalizedId);
                return itemIdStr === normalizedIdStr;
              });
              
              if (foundItem) {
                console.log(`Estado encontrado en Firestore para ${normalizedId}: ${foundItem.status}`);
                return {
                  status: foundItem.status || null,
                  userRating: foundItem.userRating || null,
                  watchedEpisodes: foundItem.additionalInfo?.watchedEpisodes || [],
                  item: foundItem // Devolver también el item completo
                };
              } else {
                console.log(`No se encontró en Firestore el item ${normalizedId} de tipo ${type}`);
              }
            }
          }
        } catch (firestoreError) {
          console.log('Error accediendo a Firestore, intentando con AsyncStorage:', firestoreError);
        }
    }

    // SEGUNDO: Buscar en AsyncStorage como fallback
    let storageKey;
    switch (type) {
      case 'game': storageKey = STORAGE_KEYS.GAMES; break;
      case 'movie': storageKey = STORAGE_KEYS.MOVIES; break;
      case 'tv': storageKey = STORAGE_KEYS.TV; break;
      case 'book': storageKey = STORAGE_KEYS.BOOKS; break;
      case 'music': storageKey = STORAGE_KEYS.MUSIC; break;
      default:
        console.error(`getItemStatus: tipo desconocido: ${type}`);
        return null;
    }
    
    // Obtener los datos almacenados localmente
    const itemsStr = await AsyncStorage.getItem(storageKey);
    if (!itemsStr) {
      console.log(`No se encontró estado para el item ${normalizedId} de tipo ${type} en ningún lugar`);
      return null;
    }
    
    try {
      const items = JSON.parse(itemsStr);
      console.log(`Buscando en AsyncStorage item con ID ${normalizedId} en ${items.length} elementos`);
      
      // MÉTODO 1: Buscar exactamente por el ID normalizado
      let foundItem = items.find(item => {
        const itemIdStr = String(item.id);
        const normalizedIdStr = String(normalizedId);
        return itemIdStr === normalizedIdStr;
      });
      
      if (!foundItem) {
        console.log(`No se encontró estado para el item ${normalizedId} de tipo ${type} en AsyncStorage`);
        return null;
      }
      
      console.log(`Estado encontrado en AsyncStorage para ${normalizedId}: ${foundItem.status}`);
      
      // Asegurar que todos los campos existan con valores por defecto si son null
      return {
        status: foundItem.status || null,
        userRating: foundItem.userRating || null,
        watchedEpisodes: foundItem.additionalInfo?.watchedEpisodes || [],
        item: foundItem // Devolver también el item completo
      };
    } catch (parseError) {
      console.error(`Error parseando JSON en getItemStatus para ${storageKey}:`, parseError);
      return null;
    }
  } catch (error) {
    console.error(`Error obteniendo estado del item ${itemId} de tipo ${type}:`, error);
    return null;
  }
};

export const getUserLists = async (type) => {
  try {
    let storageKey;
    switch(type) {
      case 'game':
        storageKey = STORAGE_KEYS.GAMES;
        break;
      case 'movie':
        storageKey = STORAGE_KEYS.MOVIES;
        break;
      case 'tv':
        storageKey = STORAGE_KEYS.TV;
        break;
      case 'book':
        storageKey = STORAGE_KEYS.BOOKS;
        break;
      case 'music':
        storageKey = STORAGE_KEYS.MUSIC;
        break;
      default:
        storageKey = STORAGE_KEYS.GAMES;
    }

    const data = await AsyncStorage.getItem(storageKey);
    const items = data ? JSON.parse(data) : [];
    
    // Ordenar por updatedAt (fecha de última actualización) para mostrar los más recientes primero
    const sortedItems = items.sort((a, b) => {
      const timeA = a.updatedAt || a.timestamp || a.addedAt || 0;
      const timeB = b.updatedAt || b.timestamp || b.addedAt || 0;
      const numA = typeof timeA === 'string' ? new Date(timeA).getTime() : Number(timeA);
      const numB = typeof timeB === 'string' ? new Date(timeB).getTime() : Number(timeB);
      return numB - numA; // Más reciente primero
    });

    const result = {
      watchlist: sortedItems.filter(item => item.status === ITEM_STATUS[type.toUpperCase()].WATCHLIST),
      playing: type === 'game' 
        ? sortedItems.filter(item => item.status === ITEM_STATUS.GAME.PLAYING)
        : type === 'tv'
          ? sortedItems.filter(item => item.status === ITEM_STATUS.TV.WATCHING)
          : type === 'book'
            ? sortedItems.filter(item => item.status === ITEM_STATUS.BOOK.READING)
            : type === 'music'
              ? sortedItems.filter(item => item.status === ITEM_STATUS.MUSIC.LISTENING)
              : [],
      completed: sortedItems.filter(item => 
        type === 'game' 
          ? item.status === ITEM_STATUS.GAME.PLAYED
          : type === 'tv'
            ? item.status === ITEM_STATUS.TV.WATCHED
            : type === 'book'
              ? item.status === ITEM_STATUS.BOOK.READ
              : type === 'music'
                ? item.status === ITEM_STATUS.MUSIC.LISTENED
                : item.status === ITEM_STATUS.MOVIE.WATCHED
      )
    };

    return result;
  } catch (error) {
    console.error('Error getting user lists:', error);
    return { watchlist: [], playing: [], completed: [] };
  }
};

export const debugStorage = async () => {
  try {
    const games = await AsyncStorage.getItem(STORAGE_KEYS.GAMES);
    const movies = await AsyncStorage.getItem(STORAGE_KEYS.MOVIES);
    const tv = await AsyncStorage.getItem(STORAGE_KEYS.TV);
    const books = await AsyncStorage.getItem(STORAGE_KEYS.BOOKS);
    const music = await AsyncStorage.getItem(STORAGE_KEYS.MUSIC);
    console.log('Games storage:', JSON.parse(games));
    console.log('Movies storage:', JSON.parse(movies));
    console.log('TV storage:', JSON.parse(tv));
    console.log('Books storage:', JSON.parse(books));
    console.log('Music storage:', JSON.parse(music));
  } catch (error) {
    console.error('Debug error:', error);
  }
};

export const syncAllWithFirestore = async () => {
  try {
    const user = auth.currentUser;
    if (!user) return false;

    let connected = false;
    try {
      connected = await isConnected();
    } catch (error) {
      console.error('Error verificando conexión en syncAllWithFirestore:', error);
      return false;
    }
    
    if (!connected) {
      console.log('No hay conexión a Internet. La sincronización se realizará más tarde.');
      return false;
    }

    await processSyncQueue();

    const games = await AsyncStorage.getItem(STORAGE_KEYS.GAMES);
    const gamesList = games ? JSON.parse(games) : [];
    for (const game of gamesList) {
      await syncItemWithFirestore('game', game, game.status, game.userRating, [], 'add');
    }

    const movies = await AsyncStorage.getItem(STORAGE_KEYS.MOVIES);
    const moviesList = movies ? JSON.parse(movies) : [];
    for (const movie of moviesList) {
      await syncItemWithFirestore('movie', movie, movie.status, movie.userRating, [], 'add');
    }

    const tvShows = await AsyncStorage.getItem(STORAGE_KEYS.TV);
    const tvShowsList = tvShows ? JSON.parse(tvShows) : [];
    for (const show of tvShowsList) {
      await syncItemWithFirestore('tv', show, show.status, show.userRating, show.watchedEpisodes || [], 'add');
    }

    const books = await AsyncStorage.getItem(STORAGE_KEYS.BOOKS);
    const booksList = books ? JSON.parse(books) : [];
    for (const book of booksList) {
      await syncItemWithFirestore('book', book, book.status, book.userRating, [], 'add');
    }

    const music = await AsyncStorage.getItem(STORAGE_KEYS.MUSIC);
    const musicList = music ? JSON.parse(music) : [];
    for (const track of musicList) {
      await syncItemWithFirestore('music', track, track.status, track.userRating, [], 'add');
    }

    await AsyncStorage.setItem(STORAGE_KEYS.LAST_SYNC, new Date().toISOString());
    return true;
  } catch (error) {
    console.error('Error syncing all with Firestore:', error);
    return false;
  }
};

const processSyncQueue = async () => {
  try {
    const queueString = await AsyncStorage.getItem(STORAGE_KEYS.SYNC_QUEUE);
    if (!queueString) return;

    const queue = JSON.parse(queueString);
    if (queue.length === 0) return;

    const connected = await isConnected();
    if (!connected) {
      console.log('Sin conexión a internet, omitiendo procesamiento de cola');
      return;
    }

    console.log(`Procesando cola de sincronización: ${queue.length} operaciones pendientes`);
    
    const newQueue = [];
    for (const operation of queue) {
      const success = await syncItemWithFirestore(
        operation.type,
        operation.item,
        operation.status,
        operation.userRating,
        operation.watchedEpisodes,
        operation.operation
      );
      
      if (!success) {
        newQueue.push(operation);
      }
    }

    if (newQueue.length > 0) {
      console.log(`Quedan ${newQueue.length} operaciones pendientes en la cola`);
    } else {
      console.log('Cola de sincronización procesada completamente');
    }
    
    await AsyncStorage.setItem(STORAGE_KEYS.SYNC_QUEUE, JSON.stringify(newQueue));
  } catch (error) {
    console.log('Error procesando cola de sincronización');
  }
};

export const initializeSyncProcess = async () => {
  try {
    console.log('Iniciando proceso de sincronización...');
    const user = auth.currentUser;
    if (!user) {
      console.log('No hay usuario autenticado, saltando sincronización');
      return true;
    }

    try {
      // Crear usuario si no existe
      const userDocRef = doc(db, 'users', user.uid);
      const userSnapshot = await getDoc(userDocRef);
      let firestoreWasEmpty = false;
      if (!userSnapshot.exists()) {
        // Crear un documento de usuario simple
        console.log('Creando documento de usuario nuevo...');
        await setDoc(userDocRef, {
          username: user.displayName || 'Usuario',
          email: user.email,
          createdAt: serverTimestamp(),
          watchedMovies: [],
          watchedTVShows: [],
          readBooks: [],
          playedGames: [],
          listenedMusic: [],
          preferences: {
            favoriteCategories: ['movie', 'tv', 'game'],
            mainCategory: 'movie',
            theme: 'dark'
          },
          lastUpdated: serverTimestamp()
        });
        firestoreWasEmpty = true;

        // Recién creado: downloadUserDataFromFirestore necesita releerlo
        // porque no tenemos un snapshot posterior a la creación.
        await downloadUserDataFromFirestore();
      } else {
        // Verificar si las listas en Firestore están vacías
        const data = userSnapshot.data();
        if (
          (!data.playedGames || data.playedGames.length === 0) &&
          (!data.watchedMovies || data.watchedMovies.length === 0) &&
          (!data.watchedTVShows || data.watchedTVShows.length === 0) &&
          (!data.readBooks || data.readBooks.length === 0) &&
          (!data.listenedMusic || data.listenedMusic.length === 0)
        ) {
          firestoreWasEmpty = true;
        }

        // Caso normal (usuario ya existente, la inmensa mayoría de
        // aperturas de la app): reutilizar el snapshot que ya tenemos en
        // vez de volver a pedirlo.
        await downloadUserDataFromFirestore(userSnapshot);
      }

      // Si Firestore estaba vacío, pero hay datos en local, subirlos
      if (firestoreWasEmpty) {
        // Leer datos locales
        const games = await AsyncStorage.getItem(STORAGE_KEYS.GAMES);
        const movies = await AsyncStorage.getItem(STORAGE_KEYS.MOVIES);
        const tv = await AsyncStorage.getItem(STORAGE_KEYS.TV);
        const books = await AsyncStorage.getItem(STORAGE_KEYS.BOOKS);
        const music = await AsyncStorage.getItem(STORAGE_KEYS.MUSIC);
        const hasLocalData = (
          (games && JSON.parse(games).length > 0) ||
          (movies && JSON.parse(movies).length > 0) ||
          (tv && JSON.parse(tv).length > 0) ||
          (books && JSON.parse(books).length > 0) ||
          (music && JSON.parse(music).length > 0)
        );
        if (hasLocalData) {
          console.log('[SYNC] Firestore vacío pero hay datos locales, subiendo a Firestore...');
          // Subir datos locales a Firestore
          await updateDoc(userDocRef, {
            playedGames: games ? JSON.parse(games) : [],
            watchedMovies: movies ? JSON.parse(movies) : [],
            watchedTVShows: tv ? JSON.parse(tv) : [],
            readBooks: books ? JSON.parse(books) : [],
            listenedMusic: music ? JSON.parse(music) : [],
            lastUpdated: serverTimestamp()
          });
          // Descargar de nuevo para asegurar consistencia
          await downloadUserDataFromFirestore();
        }
      }
      console.log('Sincronización completada exitosamente');
      return true;
    } catch (error) {
      console.log('Error en operaciones de Firestore, operando en modo offline:', error);
      return true; // Seguir funcionando aunque haya errores
    }
  } catch (error) {
    console.error('Error general en inicialización:', error);
    return true; // Seguir funcionando aunque haya errores
  }
};

const cleanupFirestoreConnections = async () => {
  try {
    console.log('Limpiando conexiones de Firestore');
    return true;
  } catch (error) {
    console.error('Error limpiando conexiones de Firestore:', error);
    return false;
  }
};

export const handleLogout = async () => {
  try {
    console.log('[LOGOUT] Iniciando logout rápido...');
    
    // Solo limpiar AsyncStorage localmente, sin sincronización
    // La sincronización puede tomar mucho tiempo y causar el problema
    console.log('[LOGOUT] Limpiando AsyncStorage sin sincronizar...');
    await clearAllStorage();
    
    console.log('[LOGOUT] Logout completado exitosamente');
    return true;
  } catch (error) {
    console.error('[LOGOUT] Error durante logout:', error);
    // Aún así intentar limpiar lo básico pero preservar valores importantes
    try {
      const deviceGuestUID = await AsyncStorage.getItem('deviceGuestUID');
      const hasNormalAccountHistory = await AsyncStorage.getItem('hasNormalAccountHistory');
      await AsyncStorage.clear();
      
      // Restaurar valores importantes
      const restoredItems = [];
      if (deviceGuestUID) {
        await AsyncStorage.setItem('deviceGuestUID', deviceGuestUID);
        restoredItems.push('deviceGuestUID');
      }
      if (hasNormalAccountHistory) {
        await AsyncStorage.setItem('hasNormalAccountHistory', hasNormalAccountHistory);
        restoredItems.push('hasNormalAccountHistory');
      }
      
      console.log(`[LOGOUT] Storage limpiado como backup, preservados: ${restoredItems.join(', ') || 'ninguno'}`);
    } catch (clearError) {
      console.error('[LOGOUT] Error limpiando storage:', clearError);
    }
    return false;
  }
};

export const saveUserPreferences = async (preferences) => {
  try {
    const user = auth.currentUser;
    if (!user) return false;

    // Validar y corregir las preferencias
    const validPreferences = {
      favoriteCategories: Array.isArray(preferences.favoriteCategories) 
        ? preferences.favoriteCategories 
        : ['movie', 'tv', 'game'],
      // Asegurarnos de preservar exactamente el valor de mainCategory (incluido null)
      mainCategory: preferences.mainCategory,
      theme: preferences.theme || 'dark',
      language: preferences.language && ['es', 'en'].includes(preferences.language) 
        ? preferences.language 
        : detectSystemLanguage() // 🔥 USAR IDIOMA DETECTADO EN LUGAR DE FORZAR ESPAÑOL
    };
    
    // Asegurarse de que favoriteCategories nunca esté vacío
    if (validPreferences.favoriteCategories.length === 0) {
      validPreferences.favoriteCategories = ['movie', 'tv', 'game'];
    }

    console.log('[SAVE_PREFS] Guardando:', JSON.stringify(validPreferences));

    let firestoreSaved = false;
    // Guardar en Firestore con reintentos
    try {
      const userDocRef = doc(db, 'users', user.uid);
      
      // Hacer hasta 3 intentos para guardar en Firestore
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          await updateDoc(userDocRef, {
            preferences: validPreferences,
            lastUpdated: serverTimestamp()
          });
          console.log(`[SAVE_PREFS] Guardado en Firestore exitoso (intento ${attempt})`);
          firestoreSaved = true;
          break;
        } catch (retryError) {
          console.log(`[SAVE_PREFS] Error en intento ${attempt}:`, retryError);
          if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }
      
      if (!firestoreSaved) {
        console.error('[SAVE_PREFS] No se pudo guardar en Firestore después de 3 intentos');
      }
    } catch (firestoreError) {
      console.error('[SAVE_PREFS] Error guardando preferencias en Firestore:', firestoreError);
    }

    // Guardar en local siempre
    await AsyncStorage.setItem(STORAGE_KEYS.USER_PREFERENCES, JSON.stringify(validPreferences));
    console.log('[SAVE_PREFS] Guardado local exitoso');
    
    // Verificar que se guardó correctamente leyendo de nuevo
    const verificacion = await AsyncStorage.getItem(STORAGE_KEYS.USER_PREFERENCES);
    if (verificacion) {
      const parsed = JSON.parse(verificacion);
      console.log('[SAVE_PREFS] Verificación lectura local:', JSON.stringify(parsed));
    }
    
    return firestoreSaved || true; // Consideramos éxito si al menos guardamos localmente
  } catch (error) {
    console.error('[SAVE_PREFS] Error general guardando preferencias:', error);
    
    // Si falla el proceso completo, al menos intentar guardar localmente
    try {
      // Usar preferencias por defecto si no podemos validar
      const prefsToSave = preferences || getDefaultPreferences();
      await AsyncStorage.setItem(STORAGE_KEYS.USER_PREFERENCES, JSON.stringify(prefsToSave));
    } catch (localError) {
      console.error('[SAVE_PREFS] Error guardando preferencias localmente:', localError);
    }
    return false;
  }
};

export const getUserPreferences = async () => {
  try {
    const user = auth.currentUser;
    if (!user) {
      console.log('[GET_PREFS] No hay usuario autenticado para cargar preferencias');
      return getDefaultPreferences();
    }

    let prefsSource = 'default';
    let foundPreferences = null;
    
    // 1. Intentar primero obtener desde Firestore (más confiable entre sesiones)
    try {
      const connected = await isConnected();
      if (connected) {
        const userDocRef = doc(db, 'users', user.uid);
        const userDoc = await getDoc(userDocRef);
        
        if (userDoc.exists() && userDoc.data().preferences) {
          const firestorePrefs = userDoc.data().preferences;
          console.log('[GET_PREFS] Datos crudos de Firestore:', JSON.stringify(firestorePrefs));
          
          // Validar y crear objeto de preferencias
          foundPreferences = {
            favoriteCategories: Array.isArray(firestorePrefs.favoriteCategories) 
              ? firestorePrefs.favoriteCategories 
              : ['movie', 'tv', 'game'],
            // Preservar exactamente el valor de mainCategory (incluido null)
            mainCategory: firestorePrefs.mainCategory,
            theme: firestorePrefs.theme || 'dark',
            language: firestorePrefs.language && ['es', 'en'].includes(firestorePrefs.language) 
              ? firestorePrefs.language 
              : detectSystemLanguage() // 🔥 USAR IDIOMA DETECTADO EN LUGAR DE FORZAR ESPAÑOL
          };
          
          // Asegurarse de que favoriteCategories nunca esté vacío
          if (!foundPreferences.favoriteCategories || foundPreferences.favoriteCategories.length === 0) {
            foundPreferences.favoriteCategories = ['movie', 'tv', 'game'];
          }
          
          prefsSource = 'firestore';
          console.log('[GET_PREFS] Preferencias encontradas en Firestore:', JSON.stringify(foundPreferences));
          
          // Actualizar AsyncStorage con los datos de Firestore
          await AsyncStorage.setItem(STORAGE_KEYS.USER_PREFERENCES, JSON.stringify(foundPreferences));
          
          return foundPreferences;
        }
      }
    } catch (firestoreError) {
      console.log('[GET_PREFS] Error accediendo a Firestore:', firestoreError);
    }
    
    // 2. Si no se encontró en Firestore, intentar local
    try {
      const localPreferences = await AsyncStorage.getItem(STORAGE_KEYS.USER_PREFERENCES);
      if (localPreferences) {
        try {
          const parsedPreferences = JSON.parse(localPreferences);
          console.log('[GET_PREFS] Preferencias encontradas en local:', JSON.stringify(parsedPreferences));
          
          // Validar estructura
          foundPreferences = {
            favoriteCategories: Array.isArray(parsedPreferences.favoriteCategories) 
              ? parsedPreferences.favoriteCategories 
              : ['movie', 'tv', 'game'],
            mainCategory: parsedPreferences.mainCategory,
            theme: parsedPreferences.theme || 'dark',
            language: parsedPreferences.language && ['es', 'en'].includes(parsedPreferences.language) 
              ? parsedPreferences.language 
              : detectSystemLanguage() // 🔥 USAR IDIOMA DETECTADO EN LUGAR DE FORZAR ESPAÑOL
          };
          
          // Asegurarse de que favoriteCategories nunca esté vacío
          if (!foundPreferences.favoriteCategories || foundPreferences.favoriteCategories.length === 0) {
            foundPreferences.favoriteCategories = ['movie', 'tv', 'game'];
          }
          
          prefsSource = 'local';
          
          // Si tenemos conexión, sincronizar con Firestore
          const connected = await isConnected();
          if (connected) {
            try {
              const userDocRef = doc(db, 'users', user.uid);
              await updateDoc(userDocRef, {
                preferences: foundPreferences,
                lastUpdated: serverTimestamp()
              });
              console.log('[GET_PREFS] Preferencias locales sincronizadas con Firestore');
            } catch (syncError) {
              console.log('[GET_PREFS] Error sincronizando preferencias locales:', syncError);
            }
          }
          
          return foundPreferences;
        } catch (parseError) {
          console.error('[GET_PREFS] Error parseando preferencias locales:', parseError);
        }
      }
    } catch (localError) {
      console.log('[GET_PREFS] Error accediendo a preferencias locales:', localError);
    }
    
    // 3. Si no se encontró ni en Firestore ni en local, crear valores por defecto
    const defaultPrefs = getDefaultPreferences();
    console.log('[GET_PREFS] Usando preferencias por defecto:', JSON.stringify(defaultPrefs));
    
    // Intentar guardar las preferencias por defecto en ambos lugares
    try {
      // Guardar en local
      await AsyncStorage.setItem(STORAGE_KEYS.USER_PREFERENCES, JSON.stringify(defaultPrefs));
      
      // Guardar en Firestore si hay conexión
      const connected = await isConnected();
      if (connected) {
        const userDocRef = doc(db, 'users', user.uid);
        try {
          const userDoc = await getDoc(userDocRef);
          if (userDoc.exists()) {
            await updateDoc(userDocRef, {
              preferences: defaultPrefs,
              lastUpdated: serverTimestamp()
            });
          } else {
            await setDoc(userDocRef, {
              username: user.displayName || 'Usuario',
              email: user.email,
              createdAt: serverTimestamp(),
              preferences: defaultPrefs,
              lastUpdated: serverTimestamp()
            });
          }
        } catch (firestoreError) {
          console.log('[GET_PREFS] Error guardando preferencias por defecto en Firestore:', firestoreError);
        }
      }
    } catch (error) {
      console.log('[GET_PREFS] Error guardando preferencias por defecto:', error);
    }
    
    return defaultPrefs;
  } catch (error) {
    console.error('[GET_PREFS] Error general obteniendo preferencias:', error);
    return getDefaultPreferences();
  }
};

/**
 * Función para detectar el idioma del sistema de manera eficiente
 * @returns {string} Código del idioma detectado ('es' o 'en')
 */
const detectSystemLanguage = () => {
  try {
    let detectedLanguage = 'en'; // INGLÉS por defecto
    
    // Método 1: Intl API (más confiable)
    if (typeof Intl !== 'undefined' && Intl.DateTimeFormat) {
      try {
        const intlLocale = Intl.DateTimeFormat().resolvedOptions().locale;
        if (intlLocale) {
          const normalizedLocale = intlLocale.toLowerCase();
          if (normalizedLocale.startsWith('es') || normalizedLocale.includes('es-')) {
            detectedLanguage = 'es';
          } else if (normalizedLocale.startsWith('en') || normalizedLocale.includes('en-')) {
            detectedLanguage = 'en';
          }
        }
      } catch (intlError) {
        console.log('[SYSTEM_LANG] Intl API error:', intlError.message);
      }
    }
    
    console.log(`[SYSTEM_LANG] Idioma detectado: ${detectedLanguage}`);
    return detectedLanguage;
  } catch (error) {
    console.error('[SYSTEM_LANG] Error detectando idioma:', error);
    return 'en'; // Fallback seguro a inglés
  }
};

// Función auxiliar para obtener preferencias predeterminadas
const getDefaultPreferences = () => {
  // Detectar el idioma del sistema para nuevos usuarios
  const systemLanguage = detectSystemLanguage();
  
  // Asegurarse de que siempre se devuelven valores consistentes
  return {
    favoriteCategories: ['movie', 'tv', 'game'],
    mainCategory: null, // Predeterminado a null para que el usuario pueda elegir su favorita
    theme: 'dark',
    language: systemLanguage // 🔥 USAR IDIOMA DETECTADO DEL SISTEMA
  };
};

export const clearUserPreferences = async () => {
  try {
    console.log('[CLEAR_PREFS] Limpiando preferencias de usuario');
    
    // Guardar las preferencias actuales para debug
    try {
      const currentPrefs = await AsyncStorage.getItem(STORAGE_KEYS.USER_PREFERENCES);
      if (currentPrefs) {
        console.log('[CLEAR_PREFS] Preferencias antes de limpieza:', currentPrefs);
        await AsyncStorage.setItem('lastClearedPrefs', currentPrefs);
      }
    } catch (e) {}
    
    // Eliminar las preferencias
    await AsyncStorage.removeItem(STORAGE_KEYS.USER_PREFERENCES);
    await AsyncStorage.removeItem(`${STORAGE_KEYS.USER_PREFERENCES}_TEMP`);
    
    // Establecer valores predeterminados
    const defaultPrefs = getDefaultPreferences();
    await AsyncStorage.setItem(STORAGE_KEYS.USER_PREFERENCES, JSON.stringify(defaultPrefs));
    
    console.log('[CLEAR_PREFS] Preferencias restablecidas a valores predeterminados');
    return true;
  } catch (error) {
    console.error('[CLEAR_PREFS] Error limpiando preferencias:', error);
    return false;
  }
};

// Función para construir el objeto a guardar con todos los campos relevantes
const buildFullSavedItem = (item, status, rating) => {
  const now = Date.now();
  return {
    id: item.id,
    title: item.title || item.name || '',
    name: item.name || item.title || '',
    poster_path: item.poster_path || '',
    background_image: item.background_image || item.poster_path || item.image || '',
    overview: item.overview || item.description || '',
    description: item.description || item.overview || '',
    description_raw: item.description_raw || '',
    vote_average: item.vote_average || item.imdb_rating || item.rating || 0,
    imdb_rating: item.imdb_rating || item.vote_average || item.rating || 0,
    genres: item.genres || item.genre_ids || [],
    release_date: item.release_date || item.released || item.first_air_date || '',
    released: item.released || item.release_date || item.first_air_date || '',
    first_air_date: item.first_air_date || item.release_date || item.released || '',
    original_title: item.original_title || '',
    userRating: rating || item.userRating || null,
    status: status,
    // Fecha en que se terminó (ISO) o 'long_ago' ("hace tiempo"); comentario corto para amigos
    watchedAt: item.watchedAt || null,
    comment: typeof item.comment === 'string' ? item.comment.slice(0, 140) : '',
    tvProgress: item.tvProgress && typeof item.tvProgress === 'object' ? item.tvProgress : null,
    // Mantener la fecha original de adición si ya existe, o crear una nueva
    addedAt: item.addedAt || now,
    // Mantener el timestamp original para ordenación cronológica
    timestamp: item.timestamp || now,
    // Actualizar solo la fecha de última modificación
    updatedAt: now,
    // Otros campos útiles
    authors: item.authors || [],
    publisher: item.publisher || '',
    pageCount: item.pageCount || '',
    language: item.language || '',
    artist: item.artist || '',
    album: item.album || '',
    tracks: item.tracks || [],
    external_urls: item.external_urls || {},
    vote_count: item.vote_count || 0,
    playtime: item.playtime || '',
    runtime: item.runtime || '',
    number_of_seasons: item.number_of_seasons || '',
    number_of_episodes: item.number_of_episodes || '',
    metacritic: item.metacritic || '',
    rating: item.rating || '',
    categories: item.categories || item.genres || [],
    // Puedes añadir más campos si lo deseas
  };
};

// Los textos largos (sinopsis) se guardaban hasta tres veces en cada elemento
// (overview, description y description_raw) y eran ~70% del tamaño del
// documento del usuario. Se guarda una sola copia en `description` (la de texto
// plano si existe). Las pantallas leen la sinopsis con alternativas
// (description || overview || description_raw), así que se ve igual.
export const compactSavedItem = (saved) => {
  if (!saved || typeof saved !== 'object') return saved;
  const out = { ...saved };
  // Si hay versión en texto plano (description_raw, p. ej. juegos de RAWG),
  // es la que se conserva: es la misma sinopsis sin etiquetas HTML.
  const desc = out.description_raw || out.description || out.overview || '';
  out.description = desc;
  delete out.description_raw;
  if (!out.overview || out.overview === desc || out.overview === saved.description) delete out.overview;
  return out;
};

export const buildSavedItem = (item, status, rating) =>
  compactSavedItem(buildFullSavedItem(item, status, rating));

// Añade varios elementos de golpe (p. ej. "añadir toda la lista") con una sola
// escritura local y una sola en Firestore. Los que ya están no se tocan.
export const saveItemsBulk = async (type, items, status = 'Watchlist') => {
  const user = auth.currentUser;
  if (!user || !Array.isArray(items) || !items.length) return 0;
  const storageKey =
    type === 'game' ? STORAGE_KEYS.GAMES :
    type === 'movie' ? STORAGE_KEYS.MOVIES :
    type === 'tv' ? STORAGE_KEYS.TV :
    STORAGE_KEYS.BOOKS;
  const raw = await AsyncStorage.getItem(storageKey);
  const list = raw ? JSON.parse(raw) : [];
  const have = new Set(list.map((i) => String(i?.id)));
  let added = 0;
  for (const it of items) {
    if (!it || it.id === undefined || it.id === null || have.has(String(it.id))) continue;
    const saved = buildSavedItem({ ...it, type, media_type: type }, status, null);
    if (type === 'tv') saved.additionalInfo = { watchedEpisodes: [] };
    list.push(saved);
    have.add(String(it.id));
    added++;
  }
  if (!added) return 0;
  await AsyncStorage.setItem(storageKey, JSON.stringify(list));
  invalidateLocalListCache(storageKey);
  try {
    await updateDoc(doc(db, 'users', user.uid), { [getFirestoreCollectionName(type)]: list, lastUpdated: serverTimestamp() });
  } catch (e) {
    console.log('saveItemsBulk: guardado solo en el móvil por ahora');
  }
  return added;
};
