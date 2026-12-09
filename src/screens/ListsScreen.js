import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, SectionList, TouchableOpacity, Image, ActivityIndicator, TextInput, ScrollView, Alert, Modal, Platform } from 'react-native';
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

const ListsScreen = ({ navigation, route }) => {
  console.log('=== LISTSSCREEN INICIANDO ===');
  console.log('ListsScreen - Componente renderizado');
  console.log('ListsScreen - route.params:', route.params);
  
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
  // Agrupación temporal del timeline (solo aplica a las pestañas "en curso"
  // y "completado" - en Todos/Pendiente no hay una fecha con sentido cronológico)
  const [granularity, setGranularity] = useState('month');
  const [selectedCategories, setSelectedCategories] = useState({
    [CATEGORIES.GAMES]: true,
    [CATEGORIES.MOVIES]: true,
    [CATEGORIES.TV]: true,
    [CATEGORIES.BOOKS]: true,
    [CATEGORIES.MUSIC]: true
  });

  const categories = [
    { id: 'game', label: t('categories.games'), icon: 'videogame-asset' },
    { id: 'movie', label: t('categories.movies'), icon: 'movie' },
    { id: 'tv', label: t('categories.tv'), icon: 'tv' },
    { id: 'book', label: t('categories.books'), icon: 'menu-book' },
    { id: 'music', label: t('categories.music'), icon: 'music-note' },
  ];

  // Configurar el header con el botón "Mis Listas"
  useEffect(() => {
    navigation.setOptions({
      title: t('myLists.title'), // "Listas"
      headerRight: () => (
        <TouchableOpacity
          style={styles.headerButton}
          onPress={() => navigation.navigate('MyCustomLists')}
        >
          <BookmarkStackIcon size={24} color="#fff" />
          <Text style={styles.headerButtonText}>My Lists</Text>
        </TouchableOpacity>
      ),
    });
  }, [navigation, t]);

  // Establecer manualmente las categorías según lo que viene de AsyncStorage
  useFocusEffect(
    React.useCallback(() => {
      console.log('ListsScreen - useFocusEffect ejecutándose');
      const loadData = async () => {
        setIsLoading(true);
        console.log("========== CARGANDO DATOS DE LISTS ==========");
        try {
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
            let finalType = selectedType;
            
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
              finalType = selectedType;
            }
            // Si el tipo actual no está activo, usar el primer tipo activo
            else if (activeKeys.length > 0) {
              finalType = CATEGORY_TO_TYPE[activeKeys[0]];
              console.log(`Cambiando a primer tipo activo: ${finalType}`);
              setSelectedType(finalType);
            }
            
            // 4. CARGAR LISTAS CON EL TIPO DETERMINADO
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
        console.log("Saliendo de ListsScreen");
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

  const loadLists = async (typeToLoad = selectedType) => {
    setIsLoading(true);
    try {
      console.log(`ListsScreen: Cargando listas para tipo: ${typeToLoad}, estado: ${selectedStatus}`);
      
      // Obtener primero los datos locales
      const userLists = await getUserLists(typeToLoad);
      
      console.log(`Listas cargadas para ${typeToLoad}:`, 
        Object.keys(userLists).map(key => `${key}: ${userLists[key].length} items`)
      );
      
      setLists(userLists);
      console.log('loadLists completado - userLists:', userLists);
    } catch (error) {
      console.error('Error loading lists:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleItemPress = (item) => {
    // Asegurarnos de que el item tiene todos los campos necesarios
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
    
    // Filtrar por búsqueda si existe
    if (searchQuery.trim()) {
      return filteredItems.filter(item => 
        item.name.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }
    
    return filteredItems;
  };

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
                 {formatUpdatedDate(item.updatedAt || item.timestamp || item.addedAt, t)}
               </Text>
            </View>
            
            <Text style={styles.itemDescription} numberOfLines={2}>
              {getTruncatedDescription(description, 80, t)}
            </Text>
            
            {/* Estado del elemento - solo mostrar el que tiene el usuario */}
            <View style={styles.statusAndRatingContainer}>
                             {isInWatchlist && (
                 <View style={[styles.statusBadge, { backgroundColor: 'rgba(255, 215, 0, 0.15)' }]}>
                   <MaterialIcons name="bookmark" size={12} color="#FFD700" />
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
                     size={12} 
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
                   <MaterialIcons name="check-circle" size={12} color="#4CAF50" />
                   <Text style={[styles.statusText, { color: '#4CAF50' }]}>
                     {t('status.watched')}
                   </Text>
                 </View>
               )}
               
               {/* Puntuación del usuario */}
               {userScore && (
                 <View style={styles.userRatingContainer}>
                   <MaterialIcons name="star" size={12} color="#FFD700" />
                   <Text style={styles.userRatingText}>{userScore}</Text>
                 </View>
               )}
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  // ---- Timeline: agrupar por semana/mes/año (solo para "en curso"/"completado") ----
  const TIMELINE_MONTHS = [
    'ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'
  ];

  const getItemDate = (item) => {
    const raw = item.updatedAt || item.timestamp || item.addedAt || item.date;
    if (!raw) return null;
    const parsed = new Date(raw);
    return isNaN(parsed.getTime()) ? null : parsed;
  };

  const startOfWeek = (d) => {
    const x = new Date(d);
    const day = (x.getDay() + 6) % 7; // lunes = 0
    x.setHours(0, 0, 0, 0);
    x.setDate(x.getDate() - day);
    return x;
  };

  const getPeriodInfo = (date, mode) => {
    const now = new Date();
    if (mode === 'week') {
      const ws = startOfWeek(date);
      const diffWeeks = Math.round((startOfWeek(now) - ws) / (7 * 24 * 60 * 60 * 1000));
      let label;
      if (diffWeeks === 0) label = t('myLists.thisWeek');
      else if (diffWeeks === 1) label = t('myLists.lastWeek');
      else label = t('myLists.weekOf', { date: `${ws.getDate()} ${TIMELINE_MONTHS[ws.getMonth()]}` });
      return { key: ws.getTime(), label, isCurrent: diffWeeks === 0 };
    }
    if (mode === 'year') {
      const key = date.getFullYear();
      const isCurrent = key === now.getFullYear();
      return { key, label: isCurrent ? t('myLists.thisYear') : String(key), isCurrent };
    }
    // month
    const key = date.getFullYear() * 12 + date.getMonth();
    const diff = (now.getFullYear() * 12 + now.getMonth()) - key;
    let label;
    if (diff === 0) label = t('myLists.thisMonth');
    else if (diff === 1) label = t('myLists.lastMonth');
    else label = `${TIMELINE_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
    return { key, label, isCurrent: diff === 0 };
  };

  const groupItemsByPeriod = (items, mode) => {
    const groups = new Map();
    items.forEach(item => {
      const date = getItemDate(item) || new Date(0);
      const info = getPeriodInfo(date, mode);
      if (!groups.has(info.key)) {
        groups.set(info.key, { key: String(info.key), title: info.label, isCurrent: info.isCurrent, data: [] });
      }
      groups.get(info.key).data.push(item);
    });
    return Array.from(groups.values()).sort((a, b) => Number(b.key) - Number(a.key));
  };

  const renderSection = (title, items, type) => {
    const isTimeline = selectedStatus === 'playing' || selectedStatus === 'completed';

    if (isTimeline) {
      const sections = items.length > 0 ? groupItemsByPeriod(items, granularity) : [];
      return (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{title}</Text>
            <Text style={styles.itemCount}>{items.length}</Text>
          </View>
          {items.length > 0 ? (
            <SectionList
              sections={sections}
              keyExtractor={(item, index) => `${item.id}-${index}-${selectedType}-${selectedStatus}`}
              renderItem={({ item }) => renderItem(item, type)}
              renderSectionHeader={({ section }) => (
                <View style={styles.periodHeader}>
                  <View style={[styles.periodDot, section.isCurrent && styles.periodDotCurrent]} />
                  <Text style={[styles.periodLabel, section.isCurrent && styles.periodLabelCurrent]}>
                    {section.title}
                  </Text>
                  <Text style={styles.periodCount}>{section.data.length}</Text>
                </View>
              )}
              contentContainerStyle={styles.listContent}
              initialNumToRender={50}
              maxToRenderPerBatch={20}
              windowSize={10}
              extraData={[searchQuery, granularity]}
              removeClippedSubviews={false}
              showsVerticalScrollIndicator={true}
              stickySectionHeadersEnabled={false}
            />
          ) : (
            <Text style={styles.emptyText}>{t('myLists.noItemsInList')}</Text>
          )}
        </View>
      );
    }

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

  console.log('=== LISTSSCREEN RENDERIZANDO ===');
  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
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

      {/* Agrupación del timeline - solo tiene sentido con fechas reales
          de progreso (en curso / completado), no en Todos/Pendiente */}
      {(selectedStatus === 'playing' || selectedStatus === 'completed') && (
        <View style={styles.granularityBar}>
          {[
            { id: 'week', label: t('myLists.groupByWeek') },
            { id: 'month', label: t('myLists.groupByMonth') },
            { id: 'year', label: t('myLists.groupByYear') }
          ].map(opt => (
            <TouchableOpacity
              key={opt.id}
              style={[styles.granularityButton, granularity === opt.id && styles.granularityButtonActive]}
              onPress={() => setGranularity(opt.id)}
            >
              <Text style={[styles.granularityText, granularity === opt.id && styles.granularityTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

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
                  <Text style={{
                    color: selectedType === category.id ? '#E50914' : 'white',
                    fontSize: 12,
                    marginTop: 5,
                    fontWeight: selectedType === category.id ? 'bold' : 'normal'
                  }}>
                    {category.label}
                  </Text>
                </TouchableOpacity>
              );
            }
            return null;
          })}
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
    position: 'relative',
  },
  headerButton: {
    marginRight: 16,
    padding: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerButtonText: {
    color: '#fff',
    fontSize: 12,
    marginLeft: 4,
    fontWeight: 'bold',
  },
  contentContainer: {
    flex: 1,
    paddingBottom: 120,
  },
  bottomSpacer: {
    height: 30,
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
  // Barra de agrupación del timeline (Semana/Mes/Año)
  granularityBar: {
    flexDirection: 'row',
    backgroundColor: '#0A0A0A',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  granularityButton: {
    flex: 1,
    backgroundColor: '#222',
    borderRadius: 8,
    paddingVertical: 7,
    alignItems: 'center',
  },
  granularityButtonActive: {
    backgroundColor: '#E50914',
  },
  granularityText: {
    color: '#888',
    fontSize: 12,
    fontWeight: 'bold',
  },
  granularityTextActive: {
    color: '#fff',
  },
  // Cabecera de cada periodo del timeline
  periodHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 14,
    paddingBottom: 8,
    paddingHorizontal: 4,
  },
  periodDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#444',
    marginRight: 8,
  },
  periodDotCurrent: {
    backgroundColor: '#E50914',
  },
  periodLabel: {
    flex: 1,
    color: '#fff',
    fontSize: 15,
    fontWeight: 'bold',
  },
  periodLabelCurrent: {
    color: '#E50914',
  },
  periodCount: {
    color: '#666',
    fontSize: 12,
    fontWeight: 'bold',
  },
  categoriesWrapper: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#000000',
    borderTopWidth: 1,
    borderTopColor: '#333',
    height: 65,
    paddingBottom: 15,
  },
  categoriesContainer: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    paddingTop: 7,
    paddingHorizontal: 20,
    height: '100%',
  },
  categoryButton: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'flex-start',
    paddingTop: 0,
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
    fontSize: 12,
    fontWeight: 'bold',
    marginLeft: 3,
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
    fontSize: 12,
    fontWeight: 'bold',
    marginLeft: 2,
  },
  addedDate: {
    color: '#666',
    fontSize: 12,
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
});

export default ListsScreen; 