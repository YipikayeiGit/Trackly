import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Image, ActivityIndicator, TextInput, ScrollView, Alert, Modal, Platform } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { getUserLists, clearAllStorage, ITEM_STATUS } from '../services/storageService';
import BookmarkStackIcon from '../components/common/BookmarkStackIcon';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from '../i18n/useTranslation';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../config/firebase';
// Importar las APIs para enriquecer datos
import { getGameDetails as getRAWGGameDetails } from '../api/rawgApi';
import { getGameDetails as getIGDBGameDetails } from '../api/igdbApi';
import { getMovieDetails, getTVDetails } from '../api/tmdbApi';
import { getBookDetails } from '../api/googleBooksApi';
import { getAlbumDetails } from '../api/spotifyApi';
import { navigateToDetails } from '../utils/navigationUtils';

// Definir las constantes de categorías igual que en HomeScreen
const CATEGORIES = {
  GAMES: 'GAMES',
  MOVIES: 'MOVIES',
  TV: 'TV',
  BOOKS: 'BOOKS',
  MUSIC: 'MUSIC'
};

// Mapeo de categorías a tipos de lista
const CATEGORY_TO_TYPE = {
  [CATEGORIES.GAMES]: 'game',
  [CATEGORIES.MOVIES]: 'movie',
  [CATEGORIES.TV]: 'tv',
  [CATEGORIES.BOOKS]: 'book',
  [CATEGORIES.MUSIC]: 'music'
};

// Mapeo inverso para búsquedas más eficientes (de tipo a categoría)
const TYPE_TO_CATEGORY = {
  'game': CATEGORIES.GAMES,
  'movie': CATEGORIES.MOVIES,
  'tv': CATEGORIES.TV,
  'book': CATEGORIES.BOOKS,
  'music': CATEGORIES.MUSIC
};

const getTruncatedDescription = (text, maxLength = 100, t) => {
  if (!text || text.trim() === '') return t ? t('details.noDescription') : 'Sin descripción disponible';
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength) + '...';
};

const MyListsScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  
  // Obtener tipos iniciales desde los parámetros de navegación, si existen
  const initialType = route.params?.initialType || 'game';
  const initialStatus = route.params?.initialStatus || 'watchlist';
  
  const [selectedType, setSelectedType] = useState(initialType);
  const [selectedStatus, setSelectedStatus] = useState(initialStatus);
  const [lists, setLists] = useState({
    watchlist: [],
    playing: [],
    completed: [],
  });
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategories, setSelectedCategories] = useState({
    [CATEGORIES.GAMES]: true,
    [CATEGORIES.MOVIES]: true,
    [CATEGORIES.TV]: true,
    [CATEGORIES.BOOKS]: true,
    [CATEGORIES.MUSIC]: true // Asegurarse de que música esté activada por defecto
  });
  
  // Estado para alternar entre vista normal y listas personalizadas
  const [showCustomLists, setShowCustomLists] = useState(false);
  

  const [customLists, setCustomLists] = useState([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [newListName, setNewListName] = useState('');

  const categories = [
    { id: 'game', label: t('categories.games'), icon: 'videogame-asset' },
    { id: 'movie', label: t('categories.movies'), icon: 'movie' },
    { id: 'tv', label: t('categories.tv'), icon: 'tv' },
    { id: 'book', label: t('categories.books'), icon: 'menu-book' },
    { id: 'music', label: t('categories.music'), icon: 'music-note' },
  ];

  // Establecer manualmente las categorías según lo que viene de AsyncStorage
  useFocusEffect(
    React.useCallback(() => {
      const loadData = async () => {
      setIsLoading(true);
        console.log("========== CARGANDO DATOS DE MYLISTS ==========");
        try {
          // Cargar listas personalizadas
          await loadCustomLists();
          
          // 1. OBTENER EL ÚLTIMO TIPO SELECCIONADO (si viene de un detalle)
          const lastType = await AsyncStorage.getItem('myLists_lastSelectedType');
          console.log('Último tipo seleccionado:', lastType);
          
          // 2. OBTENER LAS CATEGORÍAS ACTIVAS
          const savedCategories = await AsyncStorage.getItem('selectedCategories');
          if (savedCategories) {
            const parsedCategories = JSON.parse(savedCategories);
            setSelectedCategories(parsedCategories);
            
            // Verificar qué categorías están activas
            const activeKeys = Object.keys(parsedCategories).filter(key => parsedCategories[key]);
            console.log("Categorías activas:", activeKeys);
            
            // 3. DETERMINAR QUÉ TIPO MOSTRAR
            let finalType = selectedType; // Por defecto, mantener el tipo actual
            
            // Si hay un tipo guardado (venimos de un detalle) Y su categoría está activa, usarlo
            if (lastType && parsedCategories[TYPE_TO_CATEGORY[lastType]]) {
              console.log(`Usando tipo guardado: ${lastType}`);
              finalType = lastType;
              setSelectedType(lastType);
            } 
            // Si no hay tipo guardado O su categoría no está activa,
            // verificar si el tipo actual está activo
            else if (parsedCategories[TYPE_TO_CATEGORY[selectedType]]) {
              console.log(`Manteniendo tipo actual: ${selectedType}`);
              // El tipo actual está activo, mantenerlo
              finalType = selectedType;
            }
            // Si el tipo actual no está activo, usar el primer tipo activo
            else if (activeKeys.length > 0) {
              finalType = CATEGORY_TO_TYPE[activeKeys[0]];
              console.log(`Cambiando a primer tipo activo: ${finalType}`);
              setSelectedType(finalType);
            }
            
            // 4. CARGAR LISTAS CON EL TIPO DETERMINADO (no con el estado que podría no estar actualizado)
            console.log(`Cargando listas para tipo final: ${finalType}`);
            await loadLists(finalType);
          } else {
            // Si no hay categorías guardadas, usar el tipo inicial o el guardado
            let finalType = initialType;
            
            if (lastType) {
              console.log(`No hay categorías guardadas, usando tipo guardado: ${lastType}`);
              finalType = lastType;
              setSelectedType(lastType);
            } else {
              console.log(`No hay categorías guardadas ni tipo guardado, usando tipo inicial: ${initialType}`);
            }
            
            // Cargar listas con el tipo determinado
            console.log(`Cargando listas para tipo final: ${finalType}`);
            await loadLists(finalType);
          }
          
          // 5. BORRAR EL TIPO GUARDADO DESPUÉS DE USARLO
          // Esto es importante para que no afecte a futuras navegaciones desde HomeScreen
          if (lastType) {
            await AsyncStorage.removeItem('myLists_lastSelectedType');
            console.log('Tipo guardado borrado después de usarlo');
          }
        } catch (error) {
          console.error("Error cargando datos:", error);
        } finally {
          setIsLoading(false);
        }
      };
      
      loadData();
      
      return () => {
        console.log("Saliendo de MyListsScreen");
      };
    }, [])
  );

  // Actualizar listas cuando cambia el tipo o estado
  useEffect(() => {
    if (selectedType && !isLoading) {
      console.log('useEffect - Cargando listas para tipo:', selectedType, 'estado:', selectedStatus);
      loadLists(selectedType);
    }
  }, [selectedType, selectedStatus]);

  // Configurar solo el título del header de forma segura
  useEffect(() => {
    const title = showCustomLists ? t('myLists.myLists') : t('myLists.title');
    navigation.setOptions({ 
      headerShown: true,
      headerStyle: { backgroundColor: '#111' },
      headerTintColor: '#fff',
      headerTitleStyle: { color: '#fff' },
      title: title
    });
  }, [showCustomLists, t, navigation]);

  const getStatusTabs = () => {
    // Definir etiquetas e iconos para cada tipo y estado
    const completedLabels = {
      'game': t('status.played'),
      'book': t('status.read'),
      'music': t('status.listened'),
      'movie': t('status.watched'),
      'tv': t('status.watched')
    };
    
    const playingLabels = {
      'game': t('status.playing'),
      'tv': t('status.watching'),
      'book': t('status.reading'),
      'music': t('status.listening')
    };
    
    // Definir iconos para cada estado
    const watchlistIcon = 'bookmark';
    
    const playingIcons = {
      'game': 'play-circle-filled',
      'tv': 'play-circle-filled',
      'book': 'book',
      'music': 'headset'
    };
    
    const completedIcons = {
      'game': 'check-circle',
      'tv': 'check-circle',
      'book': 'check-circle',
      'music': 'check-circle'
    };
    
    // Definir colores para cada estado
    const watchlistColor = '#FFD700'; // Amarillo dorado
    const playingColor = '#2196F3';   // Azul
    const completedColor = '#4CAF50'; // Verde
    const allColor = '#E50914';       // Rojo
    
    // Crear las pestañas base
    const tabs = [
      { 
        id: 'all', 
        label: t('myLists.all'), 
        icon: 'apps',
        color: allColor
      },
      { 
        id: 'watchlist', 
        label: t('status.watchlist'), 
        icon: watchlistIcon,
        color: watchlistColor
      },
      { 
        id: 'completed', 
        label: completedLabels[selectedType] || t('myLists.completed'), 
        icon: completedIcons[selectedType] || 'check-circle',
        color: completedColor
      }
    ];
    
    // Añadir la pestaña "playing" para los tipos que la necesitan
    if (['game', 'tv', 'book', 'music'].includes(selectedType)) {
      tabs.splice(2, 0, { 
        id: 'playing', 
        label: playingLabels[selectedType] || t('myLists.inProgress'),
        icon: playingIcons[selectedType] || 'play-circle-filled',
        color: playingColor
      });
    }
    
    return tabs;
  };

  // Función para depurar el orden de los elementos
  const logItemOrder = (items, label) => {
    console.log(`${label} - Orden de elementos:`, 
      items.map((item, index) => ({
        index,
        name: item.name,
        addedAt: item.addedAt,
        timestamp: item.timestamp,
        updatedAt: item.updatedAt
      }))
    );
  };

  // Función para verificar si hay elementos sin timestamp
  const checkForMissingTimestamps = (items) => {
    const itemsWithoutTimestamp = items.filter(item => 
      !item.addedAt && !item.timestamp && !item.updatedAt && !item.date
    );
    
    if (itemsWithoutTimestamp.length > 0) {
      console.warn('Elementos sin timestamp detectados:', 
        itemsWithoutTimestamp.map(item => ({
          id: item.id,
          name: item.name,
          status: item.status
        }))
      );
    }
    
    return itemsWithoutTimestamp.length > 0;
  };

  // Función para enriquecer elementos con datos de las APIs cuando falten
  const enrichItemWithApiData = async (item, type) => {
    // Verificar si el elemento necesita ser enriquecido
    const needsEnrichment = (
      !item.description && 
      !item.description_raw && 
      !item.overview && 
      !item.summary
    ) || (
      !item.release_date && 
      !item.released && 
      !item.first_air_date
    );

    if (!needsEnrichment) {
      console.log(`El elemento ${item.name} ya tiene datos completos`);
      return item;
    }

    console.log(`Enriqueciendo elemento ${item.name} (${type}) con datos de la API...`);

    try {
      let apiData = null;
      let itemId = item.id;

      // Extraer ID real si viene de formato fb-userid-realid
      if (typeof itemId === 'string' && itemId.startsWith('fb-')) {
        const parts = itemId.split('-');
        if (parts.length >= 3) {
          itemId = parts.slice(2).join('-');
        }
      }

      // Obtener datos según el tipo
      switch (type) {
        case 'game':
          try {
            // Primero intentar con RAWG API
            apiData = await getRAWGGameDetails(itemId);
            if (!apiData) {
              // Si RAWG no funciona, intentar con IGDB
              apiData = await getIGDBGameDetails(itemId);
            }
          } catch (error) {
            console.error(`Error obteniendo datos del juego ${itemId}:`, error);
          }
          break;

        case 'movie':
          try {
            apiData = await getMovieDetails(itemId);
          } catch (error) {
            console.error(`Error obteniendo datos de la película ${itemId}:`, error);
          }
          break;

        case 'tv':
          try {
            apiData = await getTVDetails(itemId);
          } catch (error) {
            console.error(`Error obteniendo datos de la serie ${itemId}:`, error);
          }
          break;

        case 'book':
          try {
            apiData = await getBookDetails(itemId);
          } catch (error) {
            console.error(`Error obteniendo datos del libro ${itemId}:`, error);
          }
          break;

        case 'music':
          try {
            apiData = await getAlbumDetails(itemId);
          } catch (error) {
            console.error(`Error obteniendo datos del álbum ${itemId}:`, error);
          }
          break;

        default:
          console.log(`Tipo ${type} no soportado para enriquecimiento`);
          return item;
      }

      if (apiData) {
        console.log(`Datos de API obtenidos para ${item.name}:`, { 
          hasDescription: !!(apiData.description || apiData.description_raw || apiData.overview || apiData.summary),
          hasReleaseDate: !!(apiData.release_date || apiData.released || apiData.first_air_date)
        });

        // Combinar datos existentes con los nuevos de la API
        const enrichedItem = {
          ...item,
          // Descripción - usar datos de API solo si no existen
          description: item.description || apiData.description || apiData.overview || apiData.summary || item.description,
          description_raw: item.description_raw || apiData.description_raw || apiData.storyline || apiData.description || item.description_raw,
          overview: item.overview || apiData.overview || apiData.description || apiData.summary || item.overview,
          summary: item.summary || apiData.summary || apiData.description || apiData.overview || item.summary,
          
          // Fechas de lanzamiento
          release_date: item.release_date || apiData.release_date || apiData.released || apiData.first_air_date || item.release_date,
          released: item.released || apiData.released || apiData.release_date || apiData.first_air_date || item.released,
          first_air_date: item.first_air_date || apiData.first_air_date || apiData.release_date || apiData.released || item.first_air_date,
          
          // Otros campos útiles que podrían faltar
          rating: item.rating || apiData.rating || apiData.vote_average || item.rating,
          vote_average: item.vote_average || apiData.vote_average || apiData.rating || item.vote_average,
          genres: item.genres && item.genres.length > 0 ? item.genres : (apiData.genres || item.genres || []),
          
          // Campos específicos por tipo
          ...(type === 'game' && {
            platforms: item.platforms && item.platforms.length > 0 ? item.platforms : (apiData.platforms || item.platforms || []),
            developers: item.developers && item.developers.length > 0 ? item.developers : (apiData.developers || item.developers || []),
            metacritic: item.metacritic || apiData.metacritic || item.metacritic
          }),
          
          ...(type === 'book' && {
            authors: item.authors && item.authors.length > 0 ? item.authors : (apiData.authors || item.authors || []),
            publisher: item.publisher || apiData.publisher || item.publisher,
            pageCount: item.pageCount || apiData.pageCount || item.pageCount
          }),
          
          ...(type === 'music' && {
            artist: item.artist || apiData.artist || item.artist,
            tracks: item.tracks && item.tracks.length > 0 ? item.tracks : (apiData.tracks || item.tracks || [])
          }),
          
          ...(type === 'tv' && {
            number_of_seasons: item.number_of_seasons || apiData.number_of_seasons || item.number_of_seasons,
            number_of_episodes: item.number_of_episodes || apiData.number_of_episodes || item.number_of_episodes
          })
        };

        console.log(`Elemento ${item.name} enriquecido exitosamente`);
        return enrichedItem;
      } else {
        console.log(`No se pudieron obtener datos de API para ${item.name}`);
        return item;
      }
    } catch (error) {
      console.error(`Error enriqueciendo elemento ${item.name}:`, error);
      return item;
    }
  };

  // NOTA IMPORTANTE: Para que el ordenamiento funcione correctamente,
  // cuando se añaden nuevos elementos a las listas en storageService.js,
  // es crucial asignarles un timestamp de adición:
  //
  // const newItem = {
  //   ...item,
  //   status: status,
  //   addedAt: Date.now() // Timestamp actual en milisegundos
  // };
  //
  // Esto garantiza que los elementos se ordenen correctamente por su fecha real de adición.

  const loadLists = async (typeToLoad = selectedType) => {
    setIsLoading(true);
    try {
      console.log(`MyListsScreen: Cargando listas para tipo: ${typeToLoad}, estado: ${selectedStatus}`);
      
      // Obtener primero los datos locales
      const userLists = await getUserLists(typeToLoad);
      
      console.log(`Listas cargadas para ${typeToLoad}:`, 
        Object.keys(userLists).map(key => `${key}: ${userLists[key].length} items`)
      );
      
      // Verificar si hay elementos sin timestamp
      Object.keys(userLists).forEach(status => {
        const hasMissingTimestamps = checkForMissingTimestamps(userLists[status]);
        if (hasMissingTimestamps) {
          console.log(`Lista ${status} (${typeToLoad}) tiene elementos sin timestamp`);
        }
      });
      
      // Asignar timestamps a elementos que no los tienen
      Object.keys(userLists).forEach(status => {
        userLists[status] = userLists[status].map((item, index) => {
          if (!item.addedAt && !item.timestamp && !item.updatedAt && !item.date) {
            const baseTimestamp = parseInt(item.id) * 1000 || Date.now() - (index * 60000);
            console.log(`Asignando timestamp ${baseTimestamp} a elemento: ${item.name}`);
            return {
              ...item,
              timestamp: baseTimestamp
            };
          }
          return item;
        });
      });
      
      // Obtener los datos globales desde Firestore
      const allItems = [...userLists.watchlist, ...userLists.playing, ...userLists.completed];
      const uniqueItemIds = [...new Set(allItems.map(item => item.id))];
      
      // Si no hay items, no hay necesidad de consultar Firestore
      if (uniqueItemIds.length === 0) {
        setLists(userLists);
        setIsLoading(false);
        return;
      }
      
      // Consultar Firestore para obtener conteo global
      try {
        console.log("Consultando Firestore para conteo global...");
        
        // Obtener colección de usuarios
        const usersCollection = collection(db, 'users');
        const usersSnapshot = await getDocs(usersCollection);
        
        if (usersSnapshot.empty) {
          console.log("No se encontraron usuarios en Firestore");
          // Inicializar todos los contadores a cero cuando no hay usuarios
          const zeroCountsMap = {};
          uniqueItemIds.forEach(itemId => {
            zeroCountsMap[itemId] = { watchlist: 0, playing: 0, completed: 0 };
          });
          
          // Asignar contadores a cero
          Object.keys(userLists).forEach(status => {
            userLists[status] = userLists[status].map(item => ({
              ...item,
              totalCounts: { watchlist: 0, playing: 0, completed: 0 }
            }));
          });
          
          setLists(userLists);
          setIsLoading(false);
          return;
        }
        
        console.log(`Se encontraron ${usersSnapshot.size} usuarios en Firestore`);
        
        // Determinar la colección de Firestore según el tipo
        const firestoreCollection = 
          typeToLoad === 'game' ? 'playedGames' :
          typeToLoad === 'movie' ? 'watchedMovies' :
          typeToLoad === 'tv' ? 'watchedTVShows' :
          typeToLoad === 'book' ? 'readBooks' :
          typeToLoad === 'music' ? 'listenedMusic' : '';
        
        // Mapear contadores para cada ID
        const totalCountsMap = {};
        uniqueItemIds.forEach(itemId => {
          totalCountsMap[itemId] = { watchlist: 0, playing: 0, completed: 0 };
        });
        
        // Para evitar contar elementos duplicados
        const processedItems = new Set();
        
        // Contar elementos por usuario
        usersSnapshot.forEach(userDoc => {
          const userData = userDoc.data();
          const userId = userDoc.id;
          
          // Verificar si el usuario tiene la colección correspondiente
          if (userData && userData[firestoreCollection] && Array.isArray(userData[firestoreCollection])) {
            const userItems = userData[firestoreCollection];
            
            // Para cada elemento del usuario, actualizar contadores si coincide ID
            userItems.forEach(item => {
              if (!item || !item.id) return; // Ignorar elementos inválidos
              
              // Generar un ID único para este elemento y usuario para evitar duplicados
              const uniqueItemKey = `${userId}:${item.id}:${item.status}`;
              
              // Si ya procesamos este item exacto para este usuario, ignorarlo
              if (processedItems.has(uniqueItemKey)) return;
              processedItems.add(uniqueItemKey);
              
              if (uniqueItemIds.includes(item.id)) {
                // Determinar en qué contador incrementar
                if (item.status === ITEM_STATUS[typeToLoad.toUpperCase()].WATCHLIST) {
                  totalCountsMap[item.id].watchlist += 1;
                } else if (
                  (typeToLoad === 'game' && item.status === ITEM_STATUS.GAME.PLAYING) ||
                  (typeToLoad === 'tv' && item.status === ITEM_STATUS.TV.WATCHING) ||
                  (typeToLoad === 'book' && item.status === ITEM_STATUS.BOOK.READING) ||
                  (typeToLoad === 'music' && item.status === ITEM_STATUS.MUSIC.LISTENING)
                ) {
                  totalCountsMap[item.id].playing += 1;
                } else if (
                  (typeToLoad === 'game' && item.status === ITEM_STATUS.GAME.PLAYED) ||
                  (typeToLoad === 'movie' && item.status === ITEM_STATUS.MOVIE.WATCHED) ||
                  (typeToLoad === 'tv' && item.status === ITEM_STATUS.TV.WATCHED) ||
                  (typeToLoad === 'book' && item.status === ITEM_STATUS.BOOK.READ) ||
                  (typeToLoad === 'music' && item.status === ITEM_STATUS.MUSIC.LISTENED)
                ) {
                  totalCountsMap[item.id].completed += 1;
                }
              }
            });
          }
        });
        
        // Debug: mostrar contadores
        Object.keys(totalCountsMap).forEach(itemId => {
          const counts = totalCountsMap[itemId];
          console.log(`Contadores globales para ${itemId}: Watchlist=${counts.watchlist}, Playing=${counts.playing}, Completed=${counts.completed}`);
        });
        
        // Asignar los contadores totales a cada elemento en las listas
        Object.keys(userLists).forEach(status => {
          userLists[status] = userLists[status].map(item => {
            const counts = totalCountsMap[item.id] || { watchlist: 0, playing: 0, completed: 0 };
            console.log(`Asignando contadores a ${item.name || item.id}: ${JSON.stringify(counts)}`);
            return {
              ...item,
              totalCounts: counts
            };
          });
        });
        
      } catch (firestoreError) {
        console.error("Error al consultar Firestore:", firestoreError);
        
        // Si hay error, usar contadores locales
        const totalCountsMap = {};
        uniqueItemIds.forEach(itemId => {
          totalCountsMap[itemId] = { watchlist: 0, playing: 0, completed: 0 };
        });
        
        // Asignar los contadores a cada elemento
        Object.keys(userLists).forEach(status => {
          userLists[status] = userLists[status].map(item => ({
            ...item,
            totalCounts: totalCountsMap[item.id] || { watchlist: 0, playing: 0, completed: 0 }
          }));
        });
      }
      
      // ENRIQUECER ELEMENTOS CON DATOS DE LAS APIS CUANDO FALTEN
      console.log('Iniciando enriquecimiento de elementos con datos de APIs...');
      const enrichPromises = [];
      
      Object.keys(userLists).forEach(status => {
        userLists[status].forEach((item, index) => {
          // Verificar si el elemento necesita enriquecimiento
          const needsEnrichment = (
            !item.description && 
            !item.description_raw && 
            !item.overview && 
            !item.summary
          ) || (
            !item.release_date && 
            !item.released && 
            !item.first_air_date
          );
          
          if (needsEnrichment) {
            const enrichPromise = enrichItemWithApiData(item, typeToLoad)
              .then(enrichedItem => {
                userLists[status][index] = enrichedItem;
                return enrichedItem;
              })
              .catch(error => {
                console.error(`Error enriqueciendo ${item.name}:`, error);
                return item; // Devolver item original si hay error
              });
            
            enrichPromises.push(enrichPromise);
          }
        });
      });
      
      // Esperar a que todos los enriquecimientos terminen (max 5 segundos)
      if (enrichPromises.length > 0) {
        console.log(`Enriqueciendo ${enrichPromises.length} elementos...`);
        try {
          await Promise.race([
            Promise.allSettled(enrichPromises),
            new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 5000))
          ]);
          console.log('Enriquecimiento completado');
        } catch (error) {
          console.log('Tiempo límite de enriquecimiento alcanzado, continuando con datos existentes');
        }
      }
      
      // Ordenar cada lista por fecha de última actualización (más recientes primero)
      Object.keys(userLists).forEach(status => {
        userLists[status] = userLists[status].sort((a, b) => {
          // Priorizar updatedAt (fecha de última actualización), luego timestamp, luego addedAt, luego date
          const timeA = a.updatedAt || a.timestamp || a.addedAt || a.date || parseInt(a.id) * 1000 || 0;
          const timeB = b.updatedAt || b.timestamp || b.addedAt || b.date || parseInt(b.id) * 1000 || 0;
          const numA = typeof timeA === 'string' ? new Date(timeA).getTime() : Number(timeA);
          const numB = typeof timeB === 'string' ? new Date(timeB).getTime() : Number(timeB);
          return numB - numA; // Más reciente primero
        });
        // Log para depuración
        console.log(`Lista ${status} (${typeToLoad}) ordenada:`, 
          userLists[status].map(item => ({
            name: item.name,
            id: item.id,
            addedAt: item.addedAt,
            timestamp: item.timestamp,
            updatedAt: item.updatedAt,
            totalCounts: item.totalCounts
          }))
        );
      });
      
      setLists(userLists);
      console.log('loadLists completado - userLists:', userLists);
    } catch (error) {
      console.error('Error loading lists:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleItemPress = (item) => {
    // Asegurarnos de que el item tiene todos los campos necesarios y mapeados igual que en HomeScreen
    const fullItem = {
      ...item,
      id: item.id || `${Date.now()}`,
      background_image: item.background_image || item.poster_path || item.image || '',
      poster_path: item.poster_path || item.background_image || item.image || '',
      description: item.description || item.description_raw || item.overview || item.summary || '',
      description_raw: item.description_raw || item.description || item.overview || item.summary || '',
      overview: item.overview || item.description || item.description_raw || item.summary || '',
      summary: item.summary || item.description || item.description_raw || item.overview || '',
      platforms: item.platforms || [],
      developers: item.developers || [],
      genres: item.genres || item.genre_ids || [],
      metacritic: item.metacritic || item.rating || 'N/A',
      rating: item.rating || item.vote_average || item.metacritic || 'N/A',
      vote_average: item.vote_average || item.rating || item.metacritic || 'N/A',
      imdb_rating: item.imdb_rating || item.vote_average || item.rating || 'N/A',
      vote_count: item.vote_count || 0,
      playtime: item.playtime || 'N/A',
      runtime: item.runtime || item.playtime || 'N/A',
      original_title: item.original_title || item.title || item.name || '',
      title: item.title || item.name || item.original_title || '',
      name: item.name || item.title || item.original_title || '',
      released: item.released || item.release_date || item.first_air_date || '',
      release_date: item.release_date || item.released || item.first_air_date || '',
      first_air_date: item.first_air_date || item.release_date || item.released || '',
      authors: item.authors || [],
      categories: item.categories || item.genres || [],
      publisher: item.publisher || 'N/A',
      pageCount: item.pageCount || 'N/A',
      language: item.language || 'N/A',
      number_of_seasons: item.number_of_seasons || 'N/A',
      number_of_episodes: item.number_of_episodes || 'N/A',
      status: item.status || 'watchlist',
      userRating: item.userRating || null,
      // Campos específicos para música
      artist: item.artist || '',
      album: item.album || item.name || '',
      tracks: item.tracks || [],
      external_urls: item.external_urls || {},
      // Asegurar que tenemos las fechas en el formato correcto
      addedAt: item.addedAt || item.timestamp || Date.now(),
      updatedAt: item.updatedAt || item.timestamp || Date.now(),
      timestamp: item.timestamp || item.addedAt || Date.now()
    };

    // Guardar el tipo actual para restaurarlo al volver
    try {
      // Guardar el tipo basado en el tipo del elemento, no la categoría actual
      const elementType = selectedType;
      AsyncStorage.setItem('myLists_lastSelectedType', elementType);
      console.log(`Guardando tipo antes de navegar: ${elementType}`);
    } catch (error) {
      console.error('Error guardando tipo de navegación:', error);
    }

    // Determinar la categoría para la navegación
    const category = TYPE_TO_CATEGORY[selectedType];
    
    // Usar la función utilitaria de navegación
    navigateToDetails(navigation, fullItem, category);
  };

  const getFilteredLists = () => {
    console.log('getFilteredLists - selectedStatus:', selectedStatus);
    console.log('getFilteredLists - lists:', lists);
    
    // Si estamos en la vista "Todos", combinamos todas las listas
    if (selectedStatus === 'all') {
      const allItems = [
        ...(lists.watchlist || []),
        ...(lists.playing || []),
        ...(lists.completed || [])
      ];
      
      console.log('getFilteredLists - allItems length:', allItems.length);
      
      // Eliminar posibles duplicados (basados en id)
      const uniqueItems = [];
      const seenIds = new Set();
      
      allItems.forEach(item => {
        if (!seenIds.has(item.id)) {
          seenIds.add(item.id);
          uniqueItems.push(item);
        }
      });
      
      // Ordenar por updatedAt (fecha de última actualización) para mostrar los más recientes primero
      uniqueItems.sort((a, b) => {
        const timeA = a.updatedAt || a.timestamp || a.addedAt || a.date || parseInt(a.id) * 1000 || 0;
        const timeB = b.updatedAt || b.timestamp || b.addedAt || b.date || parseInt(b.id) * 1000 || 0;
        const numA = typeof timeA === 'string' ? new Date(timeA).getTime() : Number(timeA);
        const numB = typeof timeB === 'string' ? new Date(timeB).getTime() : Number(timeB);
        return numB - numA;
      });
      
      // Debug para verificar el orden
      console.log('Lista TODOS ordenada:', 
        uniqueItems.map(item => ({
          name: item.name,
          id: item.id,
          addedAt: item.addedAt,
          timestamp: item.timestamp,
          updatedAt: item.updatedAt
        }))
      );
      
      // Filtrar por búsqueda si existe
      if (searchQuery.trim()) {
        return uniqueItems.filter(item => 
          item.name.toLowerCase().includes(searchQuery.toLowerCase())
        );
      }
      
      return uniqueItems;
    }
    
    // Si no es "all", obtener la lista específica y ordenarla
    let filteredItems = lists[selectedStatus] || [];
    
    // Ordenar por updatedAt (fecha de última actualización) para mostrar los más recientes primero
    filteredItems.sort((a, b) => {
      const timeA = a.updatedAt || a.timestamp || a.addedAt || a.date || parseInt(a.id) * 1000 || 0;
      const timeB = b.updatedAt || b.timestamp || b.addedAt || b.date || parseInt(b.id) * 1000 || 0;
      const numA = typeof timeA === 'string' ? new Date(timeA).getTime() : Number(timeA);
      const numB = typeof timeB === 'string' ? new Date(timeB).getTime() : Number(timeB);
      return numB - numA;
    });
    
    // Debug para verificar el orden
    console.log(`Lista ${selectedStatus} ordenada:`, 
      filteredItems.map(item => ({
        name: item.name,
        id: item.id,
        addedAt: item.addedAt,
        timestamp: item.timestamp,
        updatedAt: item.updatedAt
      }))
    );
    
    // Filtrar por búsqueda si existe
    if (searchQuery.trim()) {
      return filteredItems.filter(item => 
        item.name.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }
    
    return filteredItems;
  };

  // Función para formatear la fecha de última actualización del elemento
const formatUpdatedDate = (updatedAt, t) => {
  if (!updatedAt) return '';
    
    try {
      const dateObj = new Date(updatedAt);
      
      if (isNaN(dateObj.getTime())) {
        return '';
      }
      
      const now = new Date();
      const diffMs = now - dateObj;
      const diffMinutes = Math.floor(diffMs / (1000 * 60));
      const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
      const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
      
      if (diffDays < 5) {
        if (diffMinutes < 60) {
          if (diffMinutes === 0) return t('myLists.addedNow');
          if (diffMinutes === 1) return t('myLists.addedOneMinuteAgo');
          return t('myLists.addedMinutesAgo', { minutes: diffMinutes });
        } else if (diffHours < 24) {
          if (diffHours === 1) return t('myLists.addedOneHourAgo');
          return t('myLists.addedHoursAgo', { hours: diffHours });
        } else if (diffDays === 1) {
          return t('myLists.addedYesterday');
        } else {
          return t('myLists.addedDaysAgo', { days: diffDays });
        }
      } else {
        const day = dateObj.getDate().toString().padStart(2, '0');
        const month = (dateObj.getMonth() + 1).toString().padStart(2, '0');
        const year = dateObj.getFullYear().toString().slice(-2);
        return t('myLists.addedOnDate', { date: `${day}/${month}/${year}` });
      }
    } catch (error) {
      console.error('Error formateando fecha de añadido:', error);
      return '';
    }
  };

  const renderItem = (item, type) => {
    // Obtener imagen - priorizar los campos guardados
    const imageUri = item.background_image || item.image || item.poster_path || item.cover_art_url;
    
    // Obtener título
    const title = item.name || item.title || 'Sin título';
    
    // Obtener descripción
    const description = item.description || item.description_raw || item.overview || item.summary || '';

    // Obtener icono y texto de categoría
    const getCategoryInfo = (type) => {
      const categoryMap = {
        'movie': { icon: 'movie', text: t('categories.movies').toUpperCase() },
        'tv': { icon: 'tv', text: t('categories.tv').toUpperCase() },
        'game': { icon: 'videogame-asset', text: t('categories.games').toUpperCase() },
        'book': { icon: 'menu-book', text: t('categories.books').toUpperCase() },
        'music': { icon: 'music-note', text: t('categories.music').toUpperCase() }
      };
      return categoryMap[type] || { icon: 'star', text: 'CONTENIDO' };
    };

    const categoryInfo = getCategoryInfo(type);

    // Determinar el estado del usuario
    const isInWatchlist = item.status === ITEM_STATUS[type.toUpperCase()]?.WATCHLIST;
    const playingStatus = 
      type === 'game' ? ITEM_STATUS.GAME.PLAYING :
      type === 'tv' ? ITEM_STATUS.TV.WATCHING :
      type === 'book' ? ITEM_STATUS.BOOK.READING :
      type === 'music' ? ITEM_STATUS.MUSIC.LISTENING :
      '';
    const isPlaying = item.status === playingStatus;
    const completedStatus = 
      type === 'game' ? ITEM_STATUS.GAME.PLAYED :
      type === 'movie' ? ITEM_STATUS.MOVIE.WATCHED :
      type === 'tv' ? ITEM_STATUS.TV.WATCHED :
      type === 'book' ? ITEM_STATUS.BOOK.READ :
      type === 'music' ? ITEM_STATUS.MUSIC.LISTENED :
      ITEM_STATUS.MOVIE.WATCHED;
    const isCompleted = item.status === completedStatus;

    // Obtener fecha de última actualización (usar updatedAt si existe)
    const updatedDate = formatUpdatedDate(item.updatedAt || item.timestamp || item.addedAt, t);

    // Puntuación del usuario
    let userScore = '';
    if (typeof item.userRating !== 'undefined' && item.userRating !== null) {
      userScore = item.userRating;
    }

    return (
      <TouchableOpacity 
        style={styles.itemContainer}
        onPress={() => handleItemPress(item)}
      >
        <View style={styles.imageContainer}>
          <Image 
            source={{ uri: imageUri }} 
            style={styles.itemImage}
          />
          {/* Badge de categoría encima de la imagen */}
          <View style={styles.categoryBadgeOverlay}>
            <MaterialIcons name={categoryInfo.icon} size={10} color="#fff" />
            <Text style={styles.categoryText}>
              {categoryInfo.text}
            </Text>
          </View>
        </View>
        
        <View style={styles.itemInfo}>
          <View style={styles.contentContainer}>
            <View style={styles.titleSection}>
              <Text style={styles.itemTitle} numberOfLines={2}>
                {title}
              </Text>
                             <Text style={styles.addedDate}>
                 {updatedDate}
               </Text>
            </View>
            
            <Text style={styles.itemDescription} numberOfLines={2}>
              {getTruncatedDescription(description, 80, t)}
            </Text>
            
            {/* Estado del elemento - solo mostrar el que tiene el usuario */}
            <View style={styles.statusAndRatingContainer}>
              {isInWatchlist && (
                <View style={[styles.statusBadge, { backgroundColor: 'rgba(255, 215, 0, 0.15)' }]}>
                  <MaterialIcons name="bookmark" size={10} color="#FFD700" />
                  <Text style={[styles.statusText, { color: '#FFD700' }]}>
                    {t('status.watchlist')}
                  </Text>
                </View>
              )}
              
              {isPlaying && (
                <View style={[styles.statusBadge, { backgroundColor: 'rgba(33, 150, 243, 0.15)' }]}>
                  <MaterialIcons 
                    name={
                      type === 'book' ? 'book' : 
                      type === 'music' ? 'headset' : 'play-circle-filled'
                    } 
                    size={10} 
                    color="#2196F3"
                  />
                  <Text style={[styles.statusText, { color: '#2196F3' }]}>
                    {type === 'book' ? t('status.reading') : 
                     type === 'music' ? t('status.listening') : 
                     type === 'tv' ? t('status.watching') : 
                     t('status.playing')}
                  </Text>
                </View>
              )}
              
              {isCompleted && (
                <View style={[styles.statusBadge, { backgroundColor: 'rgba(76, 175, 80, 0.15)' }]}>
                  <MaterialIcons name="check-circle" size={10} color="#4CAF50" />
                  <Text style={[styles.statusText, { color: '#4CAF50' }]}>
                    {t('status.watched')}
                  </Text>
                </View>
              )}
              
              {/* Puntuación del usuario */}
              {userScore && (
                <View style={styles.userRatingContainer}>
                  <MaterialIcons name="star" size={10} color="#FFD700" />
                  <Text style={styles.userRatingText}>{userScore}</Text>
                </View>
              )}
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderSection = (title, items, type) => {
    return (
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{title}</Text>
          <Text style={styles.itemCount}>{items.length}</Text>
        </View>
        {items.length > 0 ? (
          <FlatList
            data={items}
            renderItem={({ item, index }) => (
              <View key={`${item.id}-${index}`}>
                {renderItem(item, type)}
              </View>
            )}
            keyExtractor={(item, index) => `${item.id}-${index}-${selectedType}-${selectedStatus}`}
            contentContainerStyle={styles.listContent}
            initialNumToRender={50}
            maxToRenderPerBatch={20}
            windowSize={10}
            extraData={searchQuery}
            removeClippedSubviews={false}
            showsVerticalScrollIndicator={true}
            getItemLayout={(data, index) => ({
              length: 182, // Altura aproximada de cada elemento
              offset: 182 * index,
              index,
            })}
          />
        ) : (
          <Text style={styles.emptyText}>{t('myLists.noItemsInList')}</Text>
        )}
      </View>
    );
  };

  const renderContent = () => {
    const filteredItems = getFilteredLists();
    
    // Asegurarse de que filteredItems es un array
    const safeItems = Array.isArray(filteredItems) ? filteredItems : [];
    
    // Debug: verificar qué está pasando
    console.log('renderContent - selectedType:', selectedType);
    console.log('renderContent - selectedStatus:', selectedStatus);
    console.log('renderContent - filteredItems length:', filteredItems?.length);
    console.log('renderContent - safeItems length:', safeItems.length);
    console.log('renderContent - lists:', lists);
    
    // Si estamos en la vista "Todos", usamos un título específico
    if (selectedStatus === 'all') {
      return (
        <View style={styles.listContainer}>
          {renderSection(t('myLists.allElements'), safeItems, selectedType)}
        </View>
      );
    }
    
    // Para las otras vistas, mantener la lógica existente
    switch (selectedType) {
      case 'game':
        return (
          <View style={styles.listContainer}>
            {selectedStatus === 'watchlist' && renderSection(t('status.watchlist'), safeItems, 'game')}
            {selectedStatus === 'playing' && renderSection(t('status.playing'), safeItems, 'game')}
            {selectedStatus === 'completed' && renderSection(t('status.played'), safeItems, 'game')}
          </View>
        );
      case 'movie':
        return (
          <View style={styles.listContainer}>
            {selectedStatus === 'watchlist' && renderSection(t('status.watchlist'), safeItems, 'movie')}
            {selectedStatus === 'completed' && renderSection(t('status.watched'), safeItems, 'movie')}
          </View>
        );
      case 'tv':
        return (
          <View style={styles.listContainer}>
            {selectedStatus === 'watchlist' && renderSection(t('status.watchlist'), safeItems, 'tv')}
            {selectedStatus === 'playing' && renderSection(t('status.watching'), safeItems, 'tv')}
            {selectedStatus === 'completed' && renderSection(t('status.watched'), safeItems, 'tv')}
          </View>
        );
      case 'book':
        return (
          <View style={styles.listContainer}>
            {selectedStatus === 'watchlist' && renderSection(t('status.watchlist'), safeItems, 'book')}
            {selectedStatus === 'playing' && renderSection(t('status.reading'), safeItems, 'book')}
            {selectedStatus === 'completed' && renderSection(t('status.read'), safeItems, 'book')}
          </View>
        );
      case 'music':
        return (
          <View style={styles.listContainer}>
            {selectedStatus === 'watchlist' && renderSection(t('status.watchlist'), safeItems, 'music')}
            {selectedStatus === 'playing' && renderSection(t('status.listening'), safeItems, 'music')}
            {selectedStatus === 'completed' && renderSection(t('status.listened'), safeItems, 'music')}
          </View>
        );
      default:
        return (
          <View style={styles.listContainer}>
            <Text style={styles.emptyText}>No hay contenido disponible</Text>
          </View>
        );
    }
  };

  const renderTVShowItem = (show) => {
    return (
      <View style={styles.itemContainer}>
        <Image 
          source={{ uri: show.background_image || show.image }} 
          style={styles.image} 
        />
        <View style={styles.infoContainer}>
          <Text style={styles.title}>{show.name || ''}</Text>
          <Text style={styles.rating}>
            {`${show.userRating || 'N/A'} (${show.vote_count || 0})`}
          </Text>
          <View style={styles.statusIconContainer}>
            <MaterialIcons 
              name={show.status === ITEM_STATUS.TV.WATCHED ? 'check-circle' : 'play-circle-filled'} 
              size={24} 
              color={show.status === ITEM_STATUS.TV.WATCHED ? '#4CAF50' : '#2196F3'} 
            />
            <Text style={styles.statusText}>
              {show.status === ITEM_STATUS.TV.WATCHED ? 'Visto' : 'Viendo'}
            </Text>
          </View>
        </View>
      </View>
    );
  };



  // Cargar listas personalizadas
  const loadCustomLists = async () => {
    try {
      const savedLists = await AsyncStorage.getItem('customLists');
      if (savedLists) {
        setCustomLists(JSON.parse(savedLists));
      }
    } catch (error) {
      console.error('Error cargando listas personalizadas:', error);
    }
  };

  // Guardar listas personalizadas
  const saveCustomLists = async (lists) => {
    try {
      await AsyncStorage.setItem('customLists', JSON.stringify(lists));
    } catch (error) {
      console.error('Error guardando listas personalizadas:', error);
    }
  };

  // Crear nueva lista personalizada
  const createNewList = () => {
    if (newListName.trim() === '') {
      Alert.alert('Error', t('myLists.enterListName'));
      return;
    }

    const newList = {
      id: Date.now().toString(),
      name: newListName.trim(),
      items: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const updatedLists = [...customLists, newList];
    setCustomLists(updatedLists);
    saveCustomLists(updatedLists);
    setNewListName('');
    setModalVisible(false);
  };

  // Eliminar lista personalizada
  const deleteCustomList = (listId) => {
    Alert.alert(
      t('myLists.deleteList'),
      t('myLists.deleteListConfirm'),
      [
        { text: t('myLists.cancel'), style: 'cancel' },
        {
          text: t('myLists.delete'),
          style: 'destructive',
          onPress: () => {
            const updatedLists = customLists.filter(list => list.id !== listId);
            setCustomLists(updatedLists);
            saveCustomLists(updatedLists);
          }
        }
      ]
    );
  };

  // Función para seleccionar un tipo específico
  const selectType = (type) => {
    console.log(`Seleccionando tipo: ${type}`);
    setSelectedType(type);
    
    // Si el estado actual no es válido para este tipo, cambiar a "watchlist"
    if (type === 'movie' && selectedStatus === 'playing') {
      setSelectedStatus('watchlist');
    }
    
    // Reiniciar la búsqueda cuando se cambia de categoría
    setSearchQuery('');
  };

  // Renderizar vista de listas personalizadas
  const renderCustomListsView = () => (
    <View style={styles.customListsContainer}>
      <ScrollView 
        style={styles.scrollView} 
        contentContainerStyle={styles.scrollContentContainer}
        showsVerticalScrollIndicator={false}
      >
        {/* Botón para crear nueva lista */}
        <TouchableOpacity
          style={styles.createButton}
          onPress={() => setModalVisible(true)}
        >
          <MaterialIcons name="add" size={24} color="#fff" />
          <Text style={styles.createButtonText}>{t('myLists.createNewList')}</Text>
        </TouchableOpacity>

        {/* Lista de listas personalizadas */}
        {customLists.length === 0 ? (
          <View style={styles.emptyState}>
            <MaterialIcons name="playlist-add" size={80} color="#666" />
            <Text style={styles.emptyStateTitle}>{t('myLists.noCustomLists')}</Text>
            <Text style={styles.emptyStateSubtitle}>{t('myLists.noCustomListsDesc')}</Text>
          </View>
        ) : (
          customLists.map((list) => (
            <TouchableOpacity
              key={list.id}
              style={styles.listCard}
              onPress={() => {
                try {
                  console.log('Navegando a CustomListDetails con listId:', list.id);
                  navigation.navigate('CustomListDetails', { listId: list.id });
                } catch (error) {
                  console.error('Error navegando a CustomListDetails:', error);
                  Alert.alert('Error', 'No se pudo abrir la lista');
                }
              }}
            >
              <View style={styles.listCardContent}>
                <View style={styles.listInfo}>
                  <Text style={styles.listName}>{list.name}</Text>
                  <Text style={styles.listItemCount}>
                    {list.items.length} {list.items.length === 1 ? t('myLists.element') : t('myLists.elements')}
                  </Text>
                </View>
                <View style={styles.listActions}>
                  <TouchableOpacity
                    style={styles.actionButton}
                    onPress={() => deleteCustomList(list.id)}
                  >
                    <MaterialIcons name="delete" size={20} color="#E50914" />
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      {/* Modal para crear nueva lista */}
      <Modal
        visible={modalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>{t('myLists.createList')}</Text>
            <TextInput
              style={styles.input}
              value={newListName}
              onChangeText={setNewListName}
              placeholder={t('myLists.listName')}
              placeholderTextColor="#666"
              autoFocus={true}
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, styles.cancelButton]}
                onPress={() => {
                  setModalVisible(false);
                  setNewListName('');
                }}
              >
                <Text style={styles.cancelButtonText}>{t('myLists.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.confirmButton]}
                onPress={createNewList}
              >
                <Text style={styles.confirmButtonText}>{t('myLists.createList')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      {/* Botón flotante "Mis Listas" */}
      {!showCustomLists && (
        <TouchableOpacity
          style={styles.floatingButton}
          onPress={() => setShowCustomLists(true)}
        >
          <BookmarkStackIcon size={24} color="#fff" />
        </TouchableOpacity>
      )}

      {showCustomLists ? (
        <View style={styles.customListsContainer}>
          {renderCustomListsView()}
        </View>
      ) : (
        <>
          {/* Pestañas de estado */}
          <View style={[
            styles.tabsContainer,
            selectedType === 'movie' && { justifyContent: 'center' }
          ]}>
            {getStatusTabs().map(tab => (
              <TouchableOpacity
                key={tab.id}
                style={[
                  styles.tabButton,
                  selectedStatus === tab.id && styles.tabButtonActive,
                  selectedType === 'movie' && { marginHorizontal: 8 }
                ]}
                onPress={() => setSelectedStatus(tab.id)}
              >
                <MaterialIcons
                  name={tab.icon}
                  size={24}
                  color={selectedStatus === tab.id ? tab.color : '#888'} 
                  style={styles.tabIcon}
                />
                <Text style={[
                  styles.tabText,
                  selectedStatus === tab.id && [styles.tabTextActive, { color: tab.color }]
                ]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Lista de elementos */}
          {isLoading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#E50914" />
            </View>
          ) : (
            <View style={styles.contentContainer}>
              {renderContent()}
              {/* Espacio en blanco para evitar que el contenido quede bajo las categorías */}
              <View style={styles.bottomSpacer} />
            </View>
          )}

          {/* Categorías en la parte inferior - igual que en HomeScreen */}
          <View style={[styles.categoriesWrapper, { bottom: insets.bottom }]}>
            <View style={styles.categoriesContainer}>
              {categories.map(category => {
                // Obtener la categoría correspondiente al tipo
                const categoryKey = TYPE_TO_CATEGORY[category.id];
                
                // Mostrar solo si la categoría está activa
                if (categoryKey && selectedCategories[categoryKey]) {
                  return (
                    <TouchableOpacity
                      key={category.id}
                      style={styles.categoryButton}
                      onPress={() => selectType(category.id)}
                    >
                      <MaterialIcons 
                        name={category.icon} 
                        size={24} 
                        color={selectedType === category.id ? '#E50914' : 'white'} 
                      />
                      <Text style={[
                        styles.categoryText,
                        selectedType === category.id && styles.categoryTextActive
                      ]}>
                        {category.label}
                      </Text>
                    </TouchableOpacity>
                  );
                }
                return null;
              })}
            </View>
          </View>
        </>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
    position: 'relative', // Para posicionar correctamente categoriesWrapper
  },
  floatingButton: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 60 : 20,
    right: 16,
    zIndex: 1000,
    backgroundColor: '#333',
    borderRadius: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: '#555',
  },

  contentContainer: {
    flex: 1,
    paddingBottom: 65, // Ajustado al nuevo tamaño de la barras
  },
  bottomSpacer: {
    height: 20, // Reducido porque ya tenemos paddingBottom
  },
  tabsContainer: {
    flexDirection: 'row',
    backgroundColor: '#0A0A0A',
    paddingVertical: 8,
    paddingHorizontal: 5,
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  tabButton: {
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 0,
    borderRadius: 8,
    backgroundColor: '#222',
    minWidth: 75,
    maxWidth: 85,
    height: 65,
    marginHorizontal: 2,
    flex: 1,
  },
  tabButtonActive: {
    backgroundColor: '#222',
  },
  tabIcon: {
    marginBottom: 4,
  },
  tabText: {
    color: '#AAA',
    fontSize: 12,
    fontWeight: '400',
    marginTop: 4,
    textAlign: 'center',
  },
  tabTextActive: {
    fontWeight: 'bold',
  },
  // Estilos de categorías ajustados según la imagen de referencia
  categoriesWrapper: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#000000',
    borderTopWidth: 1,
    borderTopColor: '#333',
    height: 65, // Altura para la barra de categorías
    paddingBottom: 15, // Aumentado para subir más los iconos
  },
  categoriesContainer: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    paddingTop: 7, // Reducido para subir los iconos
    paddingHorizontal: 20,
    height: '100%', // Ocupar toda la altura del contenedor
  },
  categoryButton: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'flex-start', // Alinear al principio para tener control sobre la distancia
    paddingTop: 0, // Eliminado para subir más los iconos
  },
  categoryText: {
    color: 'white',
    fontSize: 12,
    marginTop: 5 // Espacio entre el ícono y el texto
  },
  categoryTextActive: {
    color: '#E50914',
    fontWeight: 'bold'
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  itemContainer: {
    flexDirection: 'row',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  imageContainer: {
    position: 'relative',
    width: 80,
    height: 120,
  },
  itemImage: {
    width: 80,
    height: 120,
    borderRadius: 6,
  },
  categoryBadgeOverlay: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    borderRadius: 3,
    paddingHorizontal: 3,
    paddingVertical: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  categoryText: {
    color: '#fff',
    fontSize: 7,
    fontWeight: 'bold',
    marginLeft: 2,
  },
  itemInfo: {
    flex: 1,
    marginLeft: 12,
    justifyContent: 'center',
  },
  contentContainer: {
    flex: 1,
    justifyContent: 'space-between',
    height: 120,
  },
  titleSection: {
    flex: 1,
  },
  itemTitle: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  metadataContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  itemYear: {
    color: '#666',
    fontSize: 12,
  },
  itemDot: {
    color: '#666',
    fontSize: 12,
    marginHorizontal: 4,
  },
  ratingText: {
    color: '#666',
    fontSize: 12,
  },
  itemDescription: {
    color: '#999',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 0,
    marginBottom: 16,
  },
  statusAndRatingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 10,
    alignSelf: 'flex-start',
  },
  statusText: {
    fontSize: 10,
    fontWeight: 'bold',
    marginLeft: 3,
  },
  addedDate: {
    color: '#666',
    fontSize: 12,
  },
  userRatingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 215, 0, 0.15)',
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 6,
  },
  userRatingText: {
    color: '#FFD700',
    fontSize: 10,
    fontWeight: 'bold',
    marginLeft: 2,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1a1a1a',
    margin: 16,
    marginBottom: 0,
    padding: 8,
    borderRadius: 8,
  },
  searchInput: {
    flex: 1,
    color: '#fff',
    fontSize: 16,
    marginLeft: 8,
    marginRight: 8,
    padding: 4,
  },
  section: {
    padding: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  sectionTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    marginLeft: 8,
  },
  itemCount: {
    color: '#999',
    fontSize: 12,
    marginLeft: 'auto',
  },
  emptyText: {
    color: '#999',
    fontSize: 14,
    textAlign: 'center',
  },
  listContainer: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 16,
  },
  statusContainer: {
    flexDirection: 'row',
    marginLeft: 'auto',
  },
  statusItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
  },
  statusCount: {
    color: '#999',
    fontSize: 12,
    marginLeft: 4,
  },
  image: {
    width: 100,
    height: 150,
    borderRadius: 8,
  },
  infoContainer: {
    flex: 1,
    marginLeft: 16,
  },
  title: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  rating: {
    color: '#999',
    fontSize: 14,
  },
  headerButton: {
    marginRight: 16,
    padding: 8,
    backgroundColor: '#222',
    borderRadius: 8,
  },
  headerButtonContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerButtonText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
    textAlign: 'center',
  },
  statusIconContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  statusText: {
    color: '#999',
    fontSize: 14,
    marginLeft: 4,
  },
  noContentContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  noContentText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    marginTop: 16,
    marginBottom: 8,
  },
  noContentSubtext: {
    color: '#999',
    fontSize: 14,
    textAlign: 'center',
    maxWidth: '80%',
    marginTop: 8,
  },

  // Estilos para listas personalizadas
  customListsContainer: {
    flex: 1,
    backgroundColor: '#000',
  },

  scrollView: {
    flex: 1,
  },
  scrollContentContainer: {
    paddingBottom: 20,
  },
  createButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E50914',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    marginHorizontal: 16,
    marginTop: 16,
  },
  createButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
    paddingHorizontal: 16,
  },
  emptyStateTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
    marginTop: 16,
    marginBottom: 8,
  },
  emptyStateSubtitle: {
    color: '#666',
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 32,
  },
  listCard: {
    backgroundColor: '#111',
    borderRadius: 12,
    marginBottom: 8,
    marginHorizontal: 16,
    borderWidth: 1,
    borderColor: '#333',
  },
  listCardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
  },
  listInfo: {
    flex: 1,
  },
  listName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  listItemCount: {
    color: '#666',
    fontSize: 14,
  },
  listActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionButton: {
    padding: 8,
    marginLeft: 8,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#111',
    borderRadius: 16,
    padding: 24,
    width: '80%',
    maxWidth: 400,
  },
  modalTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 20,
    textAlign: 'center',
  },
  input: {
    backgroundColor: '#222',
    borderRadius: 8,
    padding: 12,
    color: '#fff',
    fontSize: 16,
    marginBottom: 20,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  modalButton: {
    flex: 1,
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginHorizontal: 8,
  },
  cancelButton: {
    backgroundColor: '#333',
  },
  cancelButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  confirmButton: {
    backgroundColor: '#E50914',
  },
  confirmButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});

export default MyListsScreen; 