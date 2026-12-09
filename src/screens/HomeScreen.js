import React, { useEffect, useState, useRef, useCallback, memo } from 'react';
import { View, FlatList, StyleSheet, Text, Image, TouchableOpacity, Dimensions, TextInput, ScrollView, Animated, Easing, ActivityIndicator, RefreshControl, Platform, Modal, Alert, Switch, StatusBar, InteractionManager } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { getGames as getIGDBGames, searchGames as searchIGDBGames } from '../api/igdbApi';
import { getMovies, searchMovies, getTVShows, getMoviesByProvider, getTVShowsByProvider, searchTVShows, searchPeople, getTopRatedMovies, getTopRatedTVShows, getMoviesByGenre, getTVShowsByGenre, PROVIDERS } from '../api/tmdbApi';
import { getBooks, searchBooks } from '../api/googleBooksApi';
import { getBestsellers, searchBestsellers, testNYTConfiguration, testNYTAPI, NYT_LISTS } from '../api/nytimesApi';
import { getMusic, searchMusic, getMusicGenres } from '../api/spotifyApi';
import { MaterialIcons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetflixIcon from '../assets/icons/netflix.png';
import PrimeIcon from '../assets/icons/prime.png';
import DisneyIcon from '../assets/icons/disney.png';
import BookmarkStackIcon from '../components/common/BookmarkStackIcon';
import { ITEM_STATUS } from '../services/storageService';
import RatingPopup from '../components/RatingPopup';
import VersionUpdateModal from '../components/VersionUpdateModal';
import GenreFilterModal from '../components/GenreFilterModal';
import PlatformFilter from '../components/home/PlatformFilter';
import { DEFAULT_GAME_IMAGE, DEFAULT_MOVIE_IMAGE, DEFAULT_TV_IMAGE, DEFAULT_BOOK_IMAGE, DEFAULT_MUSIC_IMAGE } from '../assets/images/placeholder';
import {
  addToGameList, addToMovieList, addToTVList, addToBookList, addToMusicList,
  getGameLists, getMovieLists, getTVLists, getBookLists, getMusicLists,
  buildSavedItem, getCachedLocalList, invalidateLocalListCache
} from '../services/storageService';
import { auth } from '../config/firebase';
import { signOut, sendEmailVerification } from 'firebase/auth';
import { handleLogout } from '../services/storageService';
import { getUserPreferences, saveUserPreferences, clearUserPreferences } from '../services/storageService';
import { onAuthStateChanged } from 'firebase/auth';
import { getUserLists, clearAllStorage } from '../services/storageService';
import { collection, getDocs, doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { checkForNewVersion } from '../services/versionService';
import { getVersionString } from '../config/appVersion';
import { CATEGORIES } from '../constants/categories';
import { genreMapping, unifiedGenreMapping } from '../constants/genreMappings';
import LanguageSelector from '../components/LanguageSelector';
import { useTranslation } from '../i18n/useTranslation';
import { changeLanguage } from '../i18n/i18n'; // 🔥 IMPORTAR changeLanguage para sincronización
import { navigateToDetails } from '../utils/navigationUtils';
import { useGlobalCounts } from '../contexts/GlobalCountsContext';
import { markStartupMilestone } from '../utils/startupTiming';
import StartupTimingOverlay from '../components/StartupTimingOverlay';

const SCREEN_WIDTH = Dimensions.get('window').width;
const GRID_PADDING = 16; // Incrementado para mejor centrado
const CARD_MARGIN = 6;   // Ajustado para balance perfecto
const CARD_WIDTH = (SCREEN_WIDTH - (GRID_PADDING * 2) - (CARD_MARGIN * 4)) / 2; // 4 márgenes: 2 cards x 2 lados

// Icono de cada categoría para la insignia que se muestra en los resultados
// de búsqueda global (misma iconografía que los botones de categoría)
const SEARCH_CATEGORY_ICONS = {
  [CATEGORIES.GAMES]: 'videogame-asset',
  [CATEGORIES.MOVIES]: 'movie',
  [CATEGORIES.TV]: 'tv',
  [CATEGORIES.BOOKS]: 'menu-book',
  [CATEGORIES.MUSIC]: 'music-note',
};

// Cuánto se parece un título a lo buscado, de 0 a 1. No basta con "lo
// contiene" (la propia API ya solo devuelve coincidencias): un título que
// es casi exactamente lo buscado ("Furious", "The Furious") debe puntuar
// mucho más que uno donde lo buscado es solo una palabra suelta dentro de
// un título mucho más largo ("Fast & Furious 6"). Se mide como la
// proporción del título que ocupa la búsqueda.
const normalizeForMatch = (text) => (text || '')
  .toLowerCase()
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .trim();

const computeTitleRelevance = (title, query) => {
  const t = normalizeForMatch(title);
  const q = normalizeForMatch(query);
  if (!t || !q) return 0;
  if (t === q) return 1;
  if (!t.includes(q)) return 0;
  return Math.min(1, q.length / t.length);
};

// Da a cada resultado de un mismo array una puntuación de fama relativa
// (0-1) según la métrica disponible en su fuente (popularidad actual de
// TMDB/Spotify, valoración de IGDB, nº de valoraciones de Google Books...).
// Al combinar categorías tan distintas no hay una escala común, así que se
// normaliza cada lista contra su propio máximo: el resultado más popular
// de cada categoría queda cerca de 1. Se combina con la relevancia del
// título para que un título casi idéntico a la búsqueda pese tanto como
// ser lo más popular de su categoría.
const tagWithFameScore = (items, category, metricFn, query) => {
  const metrics = items.map(metricFn);
  const max = Math.max(0, ...metrics);
  return items.map((item, i) => {
    const fameScore = max > 0 ? metrics[i] / max : 0;
    const relevanceScore = computeTitleRelevance(item.name, query);
    return {
      ...item,
      _searchCategory: category,
      _fameScore: fameScore,
      _matchScore: relevanceScore * 0.5 + fameScore * 0.5,
    };
  });
};

const StatusIndicator = ({ iconName, count, color = '#666', active = false, onPress }) => {
  return (
    <TouchableOpacity 
      style={styles.statusItem} 
      onPress={onPress}
      activeOpacity={0.7}
    >
      <MaterialIcons 
        name={iconName} 
        size={16} 
        color={active ? color : '#666'} 
      />
      <Text style={[styles.statusCount, { color: active ? color : '#666', marginLeft: 6 }]}>
        {count}
      </Text>
    </TouchableOpacity>
  );
};

const GameCard = memo(({ item, onPress }) => {
  const [gameStatus, setGameStatus] = useState(null);
  const [userRating, setUserRating] = useState(null);
  const { getCounts } = useGlobalCounts();
  const totalCounts = getCounts('game', item.id, gameStatus);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [tempStatus, setTempStatus] = useState(null);

  useEffect(() => {
    checkGameStatus();
  }, [item.id]);

  useFocusEffect(
    React.useCallback(() => {
      checkGameStatus();
    }, [item.id])
  );

  const checkGameStatus = async () => {
    try {
      const gamesList = await getCachedLocalList('myGames');
      const savedGame = gamesList.find(g => g.id === item.id);
      if (savedGame) {
        setGameStatus(savedGame.status);
        setUserRating(savedGame.userRating);
      } else {
        setGameStatus(null);
        setUserRating(null);
      }
    } catch (error) {
      console.error('Error checking game status:', error);
      setGameStatus(null);
      setUserRating(null);
    }
  };

  const getStatusIcon = () => {
    if (!gameStatus) return null;

    const iconProps = {
      size: 24,
      style: styles.statusIcon
    };

    switch (gameStatus) {
      case ITEM_STATUS.GAME.WATCHLIST:
        return <MaterialIcons name="bookmark" {...iconProps} color="#FFD700" />;
      case ITEM_STATUS.GAME.PLAYING:
        return <MaterialIcons name="play-circle-filled" {...iconProps} color="#2196F3" />;
      case ITEM_STATUS.GAME.PLAYED:
        return (
          <View style={styles.completedContainer}>
            <MaterialIcons name="check-circle" {...iconProps} color="#4CAF50" />
            {userRating && (
              <View style={styles.userRatingBadge}>
                <MaterialIcons name="star" size={12} color="#FFD700" />
                <Text style={styles.userRatingText}>{userRating}</Text>
              </View>
            )}
          </View>
        );
      default:
        return null;
    }
  };

  const handleStatusPress = async (newStatus) => {
    try {
      if (newStatus === gameStatus) {
        await updateStatus(null);
        return;
      }

      if (newStatus === ITEM_STATUS.GAME.PLAYED) {
        setTempStatus(newStatus);
        setShowRatingModal(true);
      } else {
        await updateStatus(newStatus);
      }
    } catch (error) {
      console.error('Error updating status:', error);
    }
  };

  const updateStatus = async (status, rating = null) => {
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        console.error('No hay usuario autenticado');
        return;
      }

      // Si status es null, estamos eliminando el estado actual
      if (status === null) {
        // Obtener todos los juegos
        const allGamesJson = await AsyncStorage.getItem('myGames');
        const allGames = allGamesJson ? JSON.parse(allGamesJson) : [];
        
        // Encontrar y actualizar el juego actual
        const gameIndex = allGames.findIndex(g => g.id === item.id);
        if (gameIndex >= 0) {
          // Guardar el estado anterior para poder eliminarlo de su lista específica
          const previousStatus = allGames[gameIndex].status;
          
          // Eliminar el estado
          allGames[gameIndex] = {
            ...allGames[gameIndex],
            status: null,
            userRating: null
          };
          
          await AsyncStorage.setItem('myGames', JSON.stringify(allGames));
          invalidateLocalListCache('myGames');

          // Eliminar de la lista específica (watchlist, playing o completed)
          if (previousStatus) {
            const key = `game_${previousStatus.toLowerCase()}`;
            const statusListJson = await AsyncStorage.getItem(key);
            if (statusListJson) {
              const statusList = JSON.parse(statusListJson);
              const filteredList = statusList.filter(g => g.id !== item.id);
              await AsyncStorage.setItem(key, JSON.stringify(filteredList));
            }
          }

          // Actualizar en Firestore
          const userRef = doc(db, 'users', currentUser.uid);
          const userDoc = await getDoc(userRef);
          
          if (userDoc.exists()) {
            const userData = userDoc.data();
            const playedGames = userData.playedGames || [];
            
            // Encontrar y actualizar el juego en Firestore
            const updatedGames = playedGames.filter(g => g.id !== item.id);
            
            await updateDoc(userRef, {
              playedGames: updatedGames
            });
          }
        }
        
        // Actualizar el estado en la UI
        setGameStatus(null);
        setUserRating(null);
        return;
      }
      
      // Si llegamos aquí, estamos añadiendo o actualizando el estado
      const updatedItem = buildSavedItem(item, status, rating);
      
      // Obtener el estado anterior para poder eliminarlo si es necesario
      const allGamesJson = await AsyncStorage.getItem('myGames');
      const allGames = allGamesJson ? JSON.parse(allGamesJson) : [];
      const gameIndex = allGames.findIndex(g => g.id === updatedItem.id);
      const previousStatus = gameIndex >= 0 ? allGames[gameIndex].status : null;
      
      // Guardar en la lista específica del nuevo estado
      const key = `game_${status.toLowerCase()}`;
      const existingListJson = await AsyncStorage.getItem(key);
      const existingList = existingListJson ? JSON.parse(existingListJson) : [];
      
      const existingIndex = existingList.findIndex(i => i.id === updatedItem.id);
      if (existingIndex >= 0) {
        existingList[existingIndex] = updatedItem;
      } else {
        existingList.push(updatedItem);
      }
      
      await AsyncStorage.setItem(key, JSON.stringify(existingList));
      
      // Actualizar en la lista general
      if (gameIndex >= 0) {
        allGames[gameIndex] = updatedItem;
      } else {
        allGames.push(updatedItem);
      }
      await AsyncStorage.setItem('myGames', JSON.stringify(allGames));
      invalidateLocalListCache('myGames');

      // Actualizar en Firestore
      const userRef = doc(db, 'users', currentUser.uid);
      const userDoc = await getDoc(userRef);
      
      if (userDoc.exists()) {
        const userData = userDoc.data();
        const playedGames = userData.playedGames || [];
        
        // Encontrar y actualizar el juego en Firestore
        const gameFirestoreIndex = playedGames.findIndex(g => g.id === item.id);
        if (gameFirestoreIndex >= 0) {
          playedGames[gameFirestoreIndex] = updatedItem;
        } else {
          playedGames.push(updatedItem);
        }
        
        await updateDoc(userRef, {
          playedGames: playedGames
        });
      }

      // Actualizar el estado en la UI
      setGameStatus(status);
      setUserRating(rating);
    } catch (error) {
      console.error('Error al actualizar estado:', error);
    }
  };

  return (
    <TouchableOpacity style={styles.card} onPress={onPress}>
      <View style={styles.imageContainer}>
        <ExpoImage
          source={{ uri: item.background_image || DEFAULT_GAME_IMAGE }}
          style={styles.image}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={150}
        />
        {gameStatus && (
          <View style={styles.statusIconContainer}>
            {getStatusIcon()}
          </View>
        )}
        <View style={styles.titleGradient}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {item.name}
            </Text>
            <Text style={[
              styles.metacriticScore,
              {
                backgroundColor: 
                  item.rating > 80 ? '#6DC849' :
                  item.rating > 60 ? '#FDCA52' :
                  item.rating > 40 ? '#FFA500' : '#FF0000'
              }
            ]}>
              {item.rating ? `${Math.round(item.rating)}` : 'N/A'}
            </Text>
          </View>
        </View>
      </View>
      <View style={styles.cardFooter}>
        <View style={styles.statusContainer}>
          <StatusIndicator 
            iconName="bookmark" 
            count={totalCounts.watchlist} 
            color="#FFD700"
            active={gameStatus === ITEM_STATUS.GAME.WATCHLIST}
            onPress={() => handleStatusPress(
              gameStatus === ITEM_STATUS.GAME.WATCHLIST ? 
                null : 
                ITEM_STATUS.GAME.WATCHLIST
            )}
          />
          <StatusIndicator 
            iconName="play-circle-filled" 
            count={totalCounts.playing} 
            color="#2196F3"
            active={gameStatus === ITEM_STATUS.GAME.PLAYING}
            onPress={() => handleStatusPress(
              gameStatus === ITEM_STATUS.GAME.PLAYING ? 
                null : 
                ITEM_STATUS.GAME.PLAYING
            )}
          />
          <StatusIndicator 
            iconName="check-circle" 
            count={totalCounts.completed} 
            color="#4CAF50"
            active={gameStatus === ITEM_STATUS.GAME.PLAYED}
            onPress={() => handleStatusPress(
              gameStatus === ITEM_STATUS.GAME.PLAYED ? 
                null : 
                ITEM_STATUS.GAME.PLAYED
            )}
          />
        </View>
      </View>

      <RatingPopup
        visible={showRatingModal}
        onClose={() => setShowRatingModal(false)}
        onRate={(rating) => updateStatus(tempStatus, rating)}
      />
    </TouchableOpacity>
  );
});

const MovieCard = memo(({ item, onPress }) => {
  const [movieStatus, setMovieStatus] = useState(null);
  const [userRating, setUserRating] = useState(null);
  const { getCounts } = useGlobalCounts();
  const totalCounts = getCounts('movie', item.id, movieStatus);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [tempStatus, setTempStatus] = useState(null);

  useFocusEffect(
    React.useCallback(() => {
      checkMovieStatus();
    }, [item.id])
  );

  useEffect(() => {
    checkMovieStatus();
  }, [item.id]);

  const checkMovieStatus = async () => {
    try {
      const moviesList = await getCachedLocalList('myMovies');

      // Normalizar el ID del elemento actual para comparar
      let normalizedItemId = item.id;

      // Buscar la película con el ID exacto o el ID normalizado
      const savedMovie = moviesList.find(m => {
        // Si el ID de la película guardada coincide exactamente
        if (m.id === item.id) return true;

        // Si el ID del elemento actual es un ID de actividad social (fb-movie-X)
        if (typeof normalizedItemId === 'string' && normalizedItemId.startsWith('fb-movie-')) {
          const extractedId = normalizedItemId.substring(9); // Eliminar 'fb-movie-'
          if (m.id === extractedId) return true;
        }

        // Si el ID de la película guardada es un ID de actividad social
        if (typeof m.id === 'string' && m.id.startsWith('fb-movie-')) {
          const extractedId = m.id.substring(9); // Eliminar 'fb-movie-'
          if (extractedId === item.id) return true;
        }

        return false;
      });

      if (savedMovie) {
        setMovieStatus(savedMovie.status);
        setUserRating(savedMovie.userRating);
      } else {
        setMovieStatus(null);
        setUserRating(null);
      }
    } catch (error) {
      console.error('Error checking movie status:', error);
      setMovieStatus(null);
      setUserRating(null);
    }
  };

  const getStatusIcon = () => {
    if (!movieStatus) return null;

    const iconProps = {
      size: 24,
      style: styles.statusIcon
    };

    switch (movieStatus) {
      case ITEM_STATUS.MOVIE.WATCHLIST:
        return <MaterialIcons name="bookmark" {...iconProps} color="#FFD700" />;
      case ITEM_STATUS.MOVIE.WATCHED:
        return (
          <View style={styles.completedContainer}>
            <MaterialIcons name="check-circle" {...iconProps} color="#4CAF50" />
            {userRating && (
              <View style={styles.userRatingBadge}>
                <MaterialIcons name="star" size={12} color="#FFD700" />
                <Text style={styles.userRatingText}>{userRating}</Text>
              </View>
            )}
          </View>
        );
      default:
        return null;
    }
  };

  const getImdbRating = () => {
    const rating = item.vote_average || item.imdb_rating || item.rating;
    if (!rating) return 'N/A';
    return parseFloat(rating).toFixed(1);
  };

  const getImdbColor = (rating) => {
    if (!rating || rating === 'N/A') return '#666';
    const score = parseFloat(rating) * 10; // Convertir a escala 0-100
    if (score >= 75) return '#6DC849';  // Verde
    if (score >= 50) return '#FDCA52';  // Amarillo
    return '#FF0000';  // Rojo
  };

  const renderGenres = (genres) => {
    return genres.map(genreId => genreMapping[genreId] || 'Desconocido').join(', ');
  };

  const handleStatusPress = async (statusType) => {
    try {
      // Si estamos quitando un estado (toggle)
      if (statusType === movieStatus) {
        await updateStatus(null);
        return;
      }

      // Si el nuevo estado es 'watched', mostramos el modal de calificación
      if (statusType === ITEM_STATUS.MOVIE.WATCHED) {
        setTempStatus(statusType);
        setShowRatingModal(true);
        return;
      }

      // Si no es 'watched', actualizamos el estado directamente
      await updateStatus(statusType);
    } catch (error) {
      console.error('Error handling status press:', error);
    }
  };

  const updateStatus = async (status, rating = null) => {
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        console.error('No hay usuario autenticado');
        return;
      }

      // Si status es null, estamos eliminando el estado actual
      if (status === null) {
        // Obtener todas las películas
        const allMoviesJson = await AsyncStorage.getItem('myMovies');
        const allMovies = allMoviesJson ? JSON.parse(allMoviesJson) : [];
        
        // Encontrar y actualizar la película actual
        const movieIndex = allMovies.findIndex(m => m.id === item.id);
        if (movieIndex >= 0) {
          // Guardar el estado anterior para poder eliminarlo de su lista específica
          const previousStatus = allMovies[movieIndex].status;
          
          // Eliminar el estado
          allMovies[movieIndex] = {
            ...allMovies[movieIndex],
            status: null,
            userRating: null
          };
          
          await AsyncStorage.setItem('myMovies', JSON.stringify(allMovies));
          invalidateLocalListCache('myMovies');

          // Eliminar de la lista específica (watchlist o watched)
          if (previousStatus) {
            const key = `movie_${previousStatus.toLowerCase()}`;
            const statusListJson = await AsyncStorage.getItem(key);
            if (statusListJson) {
              const statusList = JSON.parse(statusListJson);
              const filteredList = statusList.filter(m => m.id !== item.id);
              await AsyncStorage.setItem(key, JSON.stringify(filteredList));
            }
          }

          // Actualizar en Firestore
          const userRef = doc(db, 'users', currentUser.uid);
          const userDoc = await getDoc(userRef);
          
          if (userDoc.exists()) {
            const userData = userDoc.data();
            const watchedMovies = userData.watchedMovies || [];
            
            // Encontrar y actualizar la película en Firestore
            const updatedMovies = watchedMovies.filter(m => m.id !== item.id);
            
            await updateDoc(userRef, {
              watchedMovies: updatedMovies
            });
          }
        }
        
        // Actualizar el estado en la UI
        setMovieStatus(null);
        setUserRating(null);
        return;
      }
      
      // Si llegamos aquí, estamos añadiendo o actualizando el estado
      const updatedItem = buildSavedItem(item, status, rating);
      
      // Obtener el estado anterior para poder eliminarlo si es necesario
      const allMoviesJson = await AsyncStorage.getItem('myMovies');
      const allMovies = allMoviesJson ? JSON.parse(allMoviesJson) : [];
      const movieIndex = allMovies.findIndex(m => m.id === updatedItem.id);
      const previousStatus = movieIndex >= 0 ? allMovies[movieIndex].status : null;
      
      // Guardar en la lista específica del nuevo estado
      const key = `movie_${status.toLowerCase()}`;
      const existingListJson = await AsyncStorage.getItem(key);
      const existingList = existingListJson ? JSON.parse(existingListJson) : [];
      
      const existingIndex = existingList.findIndex(i => i.id === updatedItem.id);
      if (existingIndex >= 0) {
        existingList[existingIndex] = updatedItem;
      } else {
        existingList.push(updatedItem);
      }
      
      await AsyncStorage.setItem(key, JSON.stringify(existingList));
      
      // Actualizar en la lista general
      if (movieIndex >= 0) {
        allMovies[movieIndex] = updatedItem;
      } else {
        allMovies.push(updatedItem);
      }
      await AsyncStorage.setItem('myMovies', JSON.stringify(allMovies));
      invalidateLocalListCache('myMovies');

      // Actualizar en Firestore
      const userRef = doc(db, 'users', currentUser.uid);
      const userDoc = await getDoc(userRef);
      
      if (userDoc.exists()) {
        const userData = userDoc.data();
        const watchedMovies = userData.watchedMovies || [];
        
        // Encontrar y actualizar la película en Firestore
        const movieIndex = watchedMovies.findIndex(m => m.id === item.id);
        if (movieIndex >= 0) {
          watchedMovies[movieIndex] = updatedItem;
        } else {
          watchedMovies.push(updatedItem);
        }
        
        // Asegurarse de que todos los elementos en watchedMovies sean válidos
        const validMovies = watchedMovies.map(movie => ({
          id: movie.id || '',
          title: movie.title || '',
          poster_path: movie.poster_path || '',
          overview: movie.overview || movie.description || '',
          vote_average: movie.vote_average || movie.imdb_rating || movie.rating || 0,
          imdb_rating: movie.imdb_rating || movie.vote_average || movie.rating || 0,
          description: movie.description || movie.overview || '',
          status: movie.status || null,
          userRating: movie.userRating || null,
          addedAt: movie.addedAt || Date.now(),
          background_image: movie.background_image || '',
          genres: movie.genres || movie.genre_ids || [],
          release_date: movie.release_date || '',
          original_title: movie.original_title || '',
          name: movie.name || '',
        }));
        
        await updateDoc(userRef, {
          watchedMovies: validMovies
        });
      }

      // Actualizar el estado en la UI
      setMovieStatus(status);
      setUserRating(rating);
    } catch (error) {
      console.error('Error updating status:', error);
    }
  };

  return (
    <TouchableOpacity style={styles.card} onPress={onPress}>
      <View style={styles.imageContainer}>
        <ExpoImage
          source={{ uri: item.background_image || item.poster_path || DEFAULT_MOVIE_IMAGE }}
          style={styles.image}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={150}
        />
        {movieStatus && (
          <View style={styles.statusIconContainer}>
            {getStatusIcon()}
          </View>
        )}
        <View style={styles.titleGradient}>
          <View style={styles.titleRow}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {item.title || item.name}
            </Text>
            <View style={styles.imdbRatingContainer}>
              <Image 
                source={require('../assets/icons/imdb.png')} 
                style={styles.imdbIcon} 
              />
              <Text style={styles.imdbRatingText}>
                {item.vote_average ? item.vote_average.toFixed(1) : (item.rating ? item.rating.toFixed(1) : 'N/A')}
              </Text>
            </View>
          </View>
          {item.is_from_person && (
            <View style={styles.personInfoContainer}>
              <Text style={styles.personName}>
                <MaterialIcons name="person" size={10} color="#E50914" /> {item.person_name}
              </Text>
              {item.person_role && (
                <Text style={[
                  styles.personRole, 
                  item.is_documentary || item.is_self_role ? styles.secondaryRole : 
                  item.is_narrator_role ? styles.secondaryRole : null
                ]} numberOfLines={1}>
                  • {item.person_role}
                  {item.is_documentary || item.is_self_role ? " 📺" : 
                   item.is_narrator_role ? " 🎙️" : ""}
                </Text>
              )}
            </View>
          )}
        </View>
      </View>
      
      {/* Nuevo footer para los estados */}
      <View style={styles.cardFooter}>
        <View style={styles.statusContainer}>
          <StatusIndicator 
            iconName="bookmark" 
            count={totalCounts.watchlist} 
            color="#FFD700"
            active={movieStatus === ITEM_STATUS.MOVIE.WATCHLIST}
            onPress={() => handleStatusPress(
              movieStatus === ITEM_STATUS.MOVIE.WATCHLIST ? 
                null : 
                ITEM_STATUS.MOVIE.WATCHLIST
            )}
          />
          <StatusIndicator 
            iconName="check-circle" 
            count={totalCounts.completed} 
            color="#4CAF50"
            active={movieStatus === ITEM_STATUS.MOVIE.WATCHED}
            onPress={() => handleStatusPress(
              movieStatus === ITEM_STATUS.MOVIE.WATCHED ? 
                null : 
                ITEM_STATUS.MOVIE.WATCHED
            )}
          />
        </View>
      </View>

      <RatingPopup
        visible={showRatingModal}
        onClose={() => setShowRatingModal(false)}
        onRate={(rating) => updateStatus(tempStatus, rating)}
      />
    </TouchableOpacity>
  );
});

const TVCard = memo(({ item, onPress }) => {
  const [showStatus, setShowStatus] = useState(null);
  const [userRating, setUserRating] = useState(null);
  const { getCounts } = useGlobalCounts();
  const totalCounts = getCounts('tv', item.id, showStatus);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [tempStatus, setTempStatus] = useState(null);

  useFocusEffect(
    React.useCallback(() => {
      checkShowStatus();
    }, [item.id])
  );

  useEffect(() => {
    checkShowStatus();
  }, [item.id]);

  const checkShowStatus = async () => {
    try {
      const tvShowsList = await getCachedLocalList('myTVShows');
      const savedShow = tvShowsList.find(s => s.id === item.id);
      if (savedShow) {
        setShowStatus(savedShow.status);
        setUserRating(savedShow.userRating);
      } else {
        setShowStatus(null);
        setUserRating(null);
      }
    } catch (error) {
      setShowStatus(null);
      setUserRating(null);
    }
  };

  const getImdbRating = () => {
    const rating = item.vote_average || item.imdb_rating || item.rating;
    if (!rating) return 'N/A';
    return parseFloat(rating).toFixed(1);
  };

  const getImdbColor = (rating) => {
    if (!rating || rating === 'N/A') return '#666';
    const score = parseFloat(rating) * 10; // Convertir a escala 0-100
    if (score >= 75) return '#6DC849';  // Verde
    if (score >= 50) return '#FDCA52';  // Amarillo
    return '#FF0000';  // Rojo
  };

  const getStatusIcon = () => {
    if (!showStatus) return null;

    const iconProps = {
      size: 24,
      style: styles.statusIcon
    };

    switch (showStatus) {
      case ITEM_STATUS.TV.WATCHLIST:
        return <MaterialIcons name="bookmark" {...iconProps} color="#FFD700" />;
      case ITEM_STATUS.TV.WATCHING:
        return (
          <View style={styles.completedContainer}>
            <MaterialIcons name="play-circle-filled" {...iconProps} color="#2196F3" />
            {userRating ? (
              <View style={styles.userRatingBadge}>
                <MaterialIcons name="star" size={12} color="#FFD700" />
                <Text style={styles.userRatingText}>{userRating}</Text>
              </View>
            ) : null}
          </View>
        );
      case ITEM_STATUS.TV.WATCHED:
        return (
          <View style={styles.completedContainer}>
            <MaterialIcons name="check-circle" {...iconProps} color="#4CAF50" />
            {userRating ? (
              <View style={styles.userRatingBadge}>
                <MaterialIcons name="star" size={12} color="#FFD700" />
                <Text style={styles.userRatingText}>{userRating}</Text>
              </View>
            ) : null}
          </View>
        );
      default:
        return null;
    }
  };

  const renderGenres = (genres) => {
    return genres.map(genreId => genreMapping[genreId] || 'Desconocido').join(', ');
  };

  const handleStatusPress = async (statusType) => {
    try {
      if (statusType === showStatus) {
        await updateStatus(null);
        return;
      }

      if (statusType === ITEM_STATUS.TV.WATCHED) {
        setTempStatus(statusType);
        setShowRatingModal(true);
        return;
      }

      await updateStatus(statusType);
    } catch (error) {
      console.error('Error handling status press:', error);
    }
  };

  const updateStatus = async (status, rating = null) => {
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        console.error('No hay usuario autenticado');
        return;
      }

      // Si status es null, estamos eliminando el estado
      if (status === null) {
        // Obtener todas las series
        const allShowsJson = await AsyncStorage.getItem('myTVShows');
        const allShows = allShowsJson ? JSON.parse(allShowsJson) : [];
        
        // Encontrar y actualizar la serie actual
        const showIndex = allShows.findIndex(s => s.id === item.id);
        if (showIndex >= 0) {
          // Determinar el estado anterior
          const prevStatus = allShows[showIndex].status;
          if (prevStatus) {
            // Eliminar de la lista específica
            const prevKey = `tv_${prevStatus.toLowerCase()}`;
            const prevListJson = await AsyncStorage.getItem(prevKey);
            if (prevListJson) {
              const prevList = JSON.parse(prevListJson);
              const filteredList = prevList.filter(s => s.id !== item.id);
              await AsyncStorage.setItem(prevKey, JSON.stringify(filteredList));
            }
          }
          
          // Eliminar de la lista general
          allShows.splice(showIndex, 1);
          await AsyncStorage.setItem('myTVShows', JSON.stringify(allShows));
          invalidateLocalListCache('myTVShows');

          // Actualizar en Firestore
          const userRef = doc(db, 'users', currentUser.uid);
          const userDoc = await getDoc(userRef);
          
          if (userDoc.exists()) {
            const userData = userDoc.data();
            const watchedTVShows = userData.watchedTVShows || [];
            
            // Filtrar para eliminar la serie actual
            const updatedShows = watchedTVShows.filter(show => show.id !== item.id);
            
            // Actualizar en Firestore
            await updateDoc(userRef, {
              watchedTVShows: updatedShows
            });
          }
        }
        
        // Actualizar el estado en la UI
        setShowStatus(null);
        setUserRating(null);
        
        // No recargamos los contadores porque ya los actualizamos en handleStatusPress
        return;
      }
      
      const updatedItem = buildSavedItem(item, status, rating);
      
      const key = `tv_${status.toLowerCase()}`;
      const existingListJson = await AsyncStorage.getItem(key);
      const existingList = existingListJson ? JSON.parse(existingListJson) : [];
      
      const existingIndex = existingList.findIndex(i => i.id === updatedItem.id);
      if (existingIndex >= 0) {
        existingList[existingIndex] = updatedItem;
      } else {
        existingList.push(updatedItem);
      }
      
      await AsyncStorage.setItem(key, JSON.stringify(existingList));
      
      const allShowsJson = await AsyncStorage.getItem('myTVShows');
      const allShows = allShowsJson ? JSON.parse(allShowsJson) : [];
      
      const showIndex = allShows.findIndex(s => s.id === updatedItem.id);
      if (showIndex >= 0) {
        allShows[showIndex] = updatedItem;
      } else {
        allShows.push(updatedItem);
      }
      
      await AsyncStorage.setItem('myTVShows', JSON.stringify(allShows));
      invalidateLocalListCache('myTVShows');

      // Actualizar en Firestore
      const userRef = doc(db, 'users', currentUser.uid);
      const userDoc = await getDoc(userRef);

      if (userDoc.exists()) {
        const userData = userDoc.data();
        const watchedTVShows = userData.watchedTVShows || [];

        // Encontrar y actualizar la serie en Firestore
        const showFirestoreIndex = watchedTVShows.findIndex(s => s.id === item.id);
        if (showFirestoreIndex >= 0) {
          watchedTVShows[showFirestoreIndex] = updatedItem;
        } else {
          watchedTVShows.push(updatedItem);
        }
        
        // Actualizar en Firestore
        await updateDoc(userRef, {
          watchedTVShows: watchedTVShows
        });
      }
      
      setShowStatus(status);
      if (rating) setUserRating(rating);
      
      // Eliminar el incremento adicional del contador
      // No recargamos los contadores porque ya los actualizamos en handleStatusPress
      
    } catch (error) {
      console.error('Error updating TV show status:', error);
    }
  };

  return (
    <TouchableOpacity style={styles.card} onPress={onPress}>
      <View style={styles.imageContainer}>
        <ExpoImage
          source={{ uri: item.background_image || item.poster_path || DEFAULT_TV_IMAGE }}
          style={styles.image}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={150}
        />
        {showStatus && (
          <View style={styles.statusIconContainer}>
            {getStatusIcon()}
          </View>
        )}
        <View style={styles.titleGradient}>
          <View style={styles.titleRow}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {item.name || item.title}
            </Text>
            <View style={styles.imdbRatingContainer}>
              <Image 
                source={require('../assets/icons/imdb.png')} 
                style={styles.imdbIcon} 
              />
              <Text style={styles.imdbRatingText}>
                {item.vote_average ? item.vote_average.toFixed(1) : (item.rating ? item.rating.toFixed(1) : 'N/A')}
              </Text>
            </View>
          </View>
          {item.is_from_person && (
            <View style={styles.personInfoContainer}>
              <Text style={styles.personName}>
                <MaterialIcons name="person" size={10} color="#E50914" /> {item.person_name}
              </Text>
              {item.person_role && (
                <Text style={[
                  styles.personRole, 
                  item.is_documentary || item.is_self_role ? styles.secondaryRole : 
                  item.is_narrator_role ? styles.secondaryRole : null
                ]} numberOfLines={1}>
                  • {item.person_role}
                  {item.is_documentary || item.is_self_role ? " 📺" : 
                   item.is_narrator_role ? " 🎙️" : ""}
                </Text>
              )}
            </View>
          )}
        </View>
      </View>
      
      {/* Nuevo footer para los estados */}
      <View style={styles.cardFooter}>
        <View style={styles.statusContainer}>
          <StatusIndicator 
            iconName="bookmark" 
            count={totalCounts.watchlist} 
            color="#FFD700"
            active={showStatus === ITEM_STATUS.TV.WATCHLIST}
            onPress={() => handleStatusPress(
              showStatus === ITEM_STATUS.TV.WATCHLIST ? 
                null : 
                ITEM_STATUS.TV.WATCHLIST
            )}
          />
          <StatusIndicator 
            iconName="play-circle-filled" 
            count={totalCounts.playing} 
            color="#2196F3"
            active={showStatus === ITEM_STATUS.TV.WATCHING}
            onPress={() => handleStatusPress(
              showStatus === ITEM_STATUS.TV.WATCHING ? 
                null : 
                ITEM_STATUS.TV.WATCHING
            )}
          />
          <StatusIndicator 
            iconName="check-circle" 
            count={totalCounts.completed} 
            color="#4CAF50"
            active={showStatus === ITEM_STATUS.TV.WATCHED}
            onPress={() => handleStatusPress(
              showStatus === ITEM_STATUS.TV.WATCHED ? 
                null : 
                ITEM_STATUS.TV.WATCHED
            )}
          />
        </View>
      </View>

      <RatingPopup
        visible={showRatingModal}
        onClose={() => setShowRatingModal(false)}
        onRate={(rating) => updateStatus(tempStatus, rating)}
      />
    </TouchableOpacity>
  );
});

const BookCard = memo(({ item, onPress }) => {
  const [status, setStatus] = useState(null);
  const [userRating, setUserRating] = useState(null);
  const { getCounts } = useGlobalCounts();
  const totalCounts = getCounts('book', item.id, status);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [tempStatus, setTempStatus] = useState(null);

  useEffect(() => {
    checkBookStatus();
  }, [item.id]);

  useFocusEffect(
    React.useCallback(() => {
      checkBookStatus();
    }, [item.id])
  );

  const checkBookStatus = async () => {
    try {
      const booksList = await getCachedLocalList('myBooks');
      const savedBook = booksList.find(b => b.id === item.id);
      if (savedBook) {
        setStatus(savedBook.status);
        setUserRating(savedBook.userRating);
      } else {
        setStatus(null);
        setUserRating(null);
      }
    } catch (error) {
      console.error('Error checking book status:', error);
      setStatus(null);
      setUserRating(null);
    }
  };

  const getStatusIcon = () => {
    if (!status) return null;

    const iconProps = {
      size: 24,
      style: styles.statusIcon
    };

    switch (status) {
      case ITEM_STATUS.BOOK.WATCHLIST:
        return <MaterialIcons name="bookmark" {...iconProps} color="#FFD700" />;
      case ITEM_STATUS.BOOK.READING:
        return <MaterialIcons name="book" {...iconProps} color="#2196F3" />;
      case ITEM_STATUS.BOOK.READ:
        return (
          <View style={styles.completedContainer}>
            <MaterialIcons name="check-circle" {...iconProps} color="#4CAF50" />
            {userRating && (
              <View style={styles.userRatingBadge}>
                <MaterialIcons name="star" size={12} color="#FFD700" />
                <Text style={styles.userRatingText}>{userRating}</Text>
              </View>
            )}
          </View>
        );
      default:
        return null;
    }
  };

  const handleStatusPress = async (statusType) => {
    try {
      if (statusType === status) {
        await updateStatus(null);
        return;
      }

      if (statusType === ITEM_STATUS.BOOK.READ) {
        setTempStatus(statusType);
        setShowRatingModal(true);
        return;
      }

      await updateStatus(statusType);
    } catch (error) {
      console.error('Error handling status press:', error);
    }
  };

  const updateStatus = async (status, rating = null) => {
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        console.error('No hay usuario autenticado');
        return;
      }

      // Si status es null, estamos eliminando el estado actual
      if (status === null) {
        // Obtener todos los libros
        const allBooksJson = await AsyncStorage.getItem('myBooks');
        const allBooks = allBooksJson ? JSON.parse(allBooksJson) : [];
        
        // Encontrar y actualizar el libro actual
        const bookIndex = allBooks.findIndex(b => b.id === item.id);
        if (bookIndex >= 0) {
          // Guardar el estado anterior para poder eliminarlo de su lista específica
          const previousStatus = allBooks[bookIndex].status;
          
          // Eliminar el estado
          allBooks.splice(bookIndex, 1);
          await AsyncStorage.setItem('myBooks', JSON.stringify(allBooks));
          invalidateLocalListCache('myBooks');

          // Eliminar de la lista específica (watchlist, reading o read)
          if (previousStatus) {
            const key = `book_${previousStatus.toLowerCase()}`;
            const statusListJson = await AsyncStorage.getItem(key);
            if (statusListJson) {
              const statusList = JSON.parse(statusListJson);
              const filteredList = statusList.filter(b => b.id !== item.id);
              await AsyncStorage.setItem(key, JSON.stringify(filteredList));
            }
          }

          // Actualizar en Firestore
          const userRef = doc(db, 'users', currentUser.uid);
          const userDoc = await getDoc(userRef);
          
          if (userDoc.exists()) {
            const userData = userDoc.data();
            const readBooks = userData.readBooks || [];
            
            // Encontrar y actualizar el libro en Firestore
            const updatedBooks = readBooks.filter(b => b.id !== item.id);
            
            await updateDoc(userRef, {
              readBooks: updatedBooks
            });
          }
        }
        
        // Actualizar el estado en la UI
        setStatus(null);
        setUserRating(null);
        return;
      }
      
      // Si llegamos aquí, estamos añadiendo o actualizando el estado
      const updatedItem = buildSavedItem(item, status, rating);
      
      // Obtener el estado anterior para poder eliminarlo si es necesario
      const allBooksJson = await AsyncStorage.getItem('myBooks');
      const allBooks = allBooksJson ? JSON.parse(allBooksJson) : [];
      const bookIndex = allBooks.findIndex(b => b.id === updatedItem.id);
      
      // Guardar en la lista específica del nuevo estado
      const key = `book_${status.toLowerCase()}`;
      const existingListJson = await AsyncStorage.getItem(key);
      const existingList = existingListJson ? JSON.parse(existingListJson) : [];
      
      const existingIndex = existingList.findIndex(i => i.id === updatedItem.id);
      if (existingIndex >= 0) {
        existingList[existingIndex] = updatedItem;
      } else {
        existingList.push(updatedItem);
      }
      
      await AsyncStorage.setItem(key, JSON.stringify(existingList));
      
      // Actualizar en la lista general
      if (bookIndex >= 0) {
        allBooks[bookIndex] = updatedItem;
      } else {
        allBooks.push(updatedItem);
      }
      await AsyncStorage.setItem('myBooks', JSON.stringify(allBooks));
      invalidateLocalListCache('myBooks');

      // Actualizar en Firestore
      const userRef = doc(db, 'users', currentUser.uid);
      const userDoc = await getDoc(userRef);

      if (userDoc.exists()) {
        const userData = userDoc.data();
        const readBooks = userData.readBooks || [];
        
        // Encontrar y actualizar el libro en Firestore
        const bookFirestoreIndex = readBooks.findIndex(b => b.id === item.id);
        if (bookFirestoreIndex >= 0) {
          readBooks[bookFirestoreIndex] = updatedItem;
        } else {
          readBooks.push(updatedItem);
        }
        
        await updateDoc(userRef, {
          readBooks: readBooks
        });
      }

      // Actualizar el estado en la UI
      setStatus(status);
      setUserRating(rating);
    } catch (error) {
      console.error('Error al actualizar estado del libro:', error);
    }
  };

  const imageSource = item.background_image 
    ? { uri: item.background_image }
    : { uri: DEFAULT_BOOK_IMAGE };

  // Renderizado con verificación explícita de estados
  return (
    <TouchableOpacity 
      style={styles.card} 
      onPress={onPress}
    >
      <View style={styles.imageContainer}>
        <ExpoImage
          source={imageSource}
          style={styles.image}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={150}
        />
        {status && (
          <View style={styles.statusIconContainer}>
            {getStatusIcon()}
          </View>
        )}
        <View style={styles.titleGradient}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {item.name}
          </Text>
          <Text style={styles.cardAuthor} numberOfLines={1}>
            {item.authors ? item.authors.join(', ') : 'Autor desconocido'}
          </Text>
        </View>
      </View>
      <View style={styles.cardFooter}>
        {/* Estados */}
        <View style={styles.statusContainer}>
          <StatusIndicator 
            iconName="bookmark" 
            count={totalCounts.watchlist} 
            color="#FFD700"
            active={status === ITEM_STATUS.BOOK.WATCHLIST}
            onPress={() => handleStatusPress(
              status === ITEM_STATUS.BOOK.WATCHLIST ? 
                null : 
                ITEM_STATUS.BOOK.WATCHLIST
            )}
          />
          <StatusIndicator 
            iconName="book" 
            count={totalCounts.playing} 
            color="#2196F3"
            active={status === ITEM_STATUS.BOOK.READING}
            onPress={() => handleStatusPress(
              status === ITEM_STATUS.BOOK.READING ? 
                null : 
                ITEM_STATUS.BOOK.READING
            )}
          />
          <StatusIndicator 
            iconName="check-circle" 
            count={totalCounts.completed} 
            color="#4CAF50"
            active={status === ITEM_STATUS.BOOK.READ}
            onPress={() => handleStatusPress(
              status === ITEM_STATUS.BOOK.READ ? 
                null : 
                ITEM_STATUS.BOOK.READ
            )}
          />
        </View>
      </View>

      <RatingPopup
        visible={showRatingModal}
        onClose={() => setShowRatingModal(false)}
        onRate={(rating) => updateStatus(tempStatus, rating)}
      />
    </TouchableOpacity>
  );
});

const MusicCard = memo(({ item, onPress, activeCategory }) => {
  const [musicStatus, setMusicStatus] = useState(null);
  const [userRating, setUserRating] = useState(null);
  const { getCounts } = useGlobalCounts();
  const totalCounts = getCounts('music', item.id, musicStatus);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [tempStatus, setTempStatus] = useState(null);
  const [musicGenres, setMusicGenres] = useState([]);
  const [activeMusicGenre, setActiveMusicGenre] = useState(null);

  useEffect(() => {
    checkMusicStatus();
  }, [item.id]);

  useFocusEffect(
    React.useCallback(() => {
      checkMusicStatus();
    }, [item.id])
  );

  useEffect(() => {
    const fetchGenres = async () => {
      if (activeCategory === CATEGORIES.MUSIC) {
        try {
          const genres = await getMusicGenres();
          setMusicGenres(genres);
        } catch (error) {
          console.error('Error obteniendo géneros musicales:', error);
        }
      }
    };
    
    fetchGenres();
  }, [activeCategory]);

  const checkMusicStatus = async () => {
    try {
      const musicList = await getCachedLocalList('myMusic');
      const savedMusic = musicList.find(m => m.id === item.id);
      if (savedMusic) {
        setMusicStatus(savedMusic.status);
        setUserRating(savedMusic.userRating);
      } else {
        setMusicStatus(null);
        setUserRating(null);
      }
    } catch (error) {
      console.error('Error checking music status:', error);
      setMusicStatus(null);
      setUserRating(null);
    }
  };

  const getStatusIcon = () => {
    if (!musicStatus) return null;

    const iconProps = {
      size: 24,
      style: styles.statusIcon
    };

    switch (musicStatus) {
      case ITEM_STATUS.MUSIC.WATCHLIST:
        return <MaterialIcons name="bookmark" {...iconProps} color="#FFD700" />;
      case ITEM_STATUS.MUSIC.LISTENING:
        return <MaterialIcons name="headset" {...iconProps} color="#2196F3" />;
      case ITEM_STATUS.MUSIC.LISTENED:
        return (
          <View style={styles.completedContainer}>
            <MaterialIcons name="check-circle" {...iconProps} color="#4CAF50" />
            {userRating && (
              <View style={styles.userRatingBadge}>
                <MaterialIcons name="star" size={12} color="#FFD700" />
                <Text style={styles.userRatingText}>{userRating}</Text>
              </View>
            )}
          </View>
        );
      default:
        return null;
    }
  };

  const handleStatusPress = async (statusType) => {
    try {
      if (statusType === musicStatus) {
        await updateStatus(null);
        return;
      }

      if (statusType === ITEM_STATUS.MUSIC.LISTENED) {
        setTempStatus(statusType);
        setShowRatingModal(true);
        return;
      }

      await updateStatus(statusType);
    } catch (error) {
      console.error('Error handling status press:', error);
    }
  };

  const updateStatus = async (status, rating = null) => {
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        console.error('No hay usuario autenticado');
        return;
      }

      // Si status es null, estamos eliminando el estado
      if (status === null) {
        // Obtener toda la música
        const allMusicJson = await AsyncStorage.getItem('myMusic');
        const allMusic = allMusicJson ? JSON.parse(allMusicJson) : [];
        
        // Encontrar y actualizar la música actual
        const musicIndex = allMusic.findIndex(m => m.id === item.id);
        if (musicIndex >= 0) {
          // Guardar el estado anterior para poder eliminarlo de su lista específica
          const previousStatus = allMusic[musicIndex].status;
          
          // Eliminar el estado
          allMusic.splice(musicIndex, 1);
          await AsyncStorage.setItem('myMusic', JSON.stringify(allMusic));
          invalidateLocalListCache('myMusic');

          // Eliminar de la lista específica (watchlist, listening o listened)
          if (previousStatus) {
            const key = `music_${previousStatus.toLowerCase()}`;
            const statusListJson = await AsyncStorage.getItem(key);
            if (statusListJson) {
              const statusList = JSON.parse(statusListJson);
              const filteredList = statusList.filter(m => m.id !== item.id);
              await AsyncStorage.setItem(key, JSON.stringify(filteredList));
            }
          }

          // Actualizar en Firestore
          const userRef = doc(db, 'users', currentUser.uid);
          const userDoc = await getDoc(userRef);
          
          if (userDoc.exists()) {
            const userData = userDoc.data();
            const listenedMusic = userData.listenedMusic || [];
            
            // Encontrar y actualizar la música en Firestore
            const updatedMusic = listenedMusic.filter(m => m.id !== item.id);
            
            await updateDoc(userRef, {
              listenedMusic: updatedMusic
            });
          }
        }
        
        // Actualizar el estado en la UI
        setMusicStatus(null);
        setUserRating(null);
        return;
      }
      
      // Si llegamos aquí, estamos añadiendo o actualizando el estado
      const updatedItem = buildSavedItem(item, status, rating);
      
      // Obtener el estado anterior para poder eliminarlo si es necesario
      const allMusicJson = await AsyncStorage.getItem('myMusic');
      const allMusic = allMusicJson ? JSON.parse(allMusicJson) : [];
      const musicIndex = allMusic.findIndex(m => m.id === updatedItem.id);
      
      // Guardar en la lista específica del nuevo estado
      const key = `music_${status.toLowerCase()}`;
      const existingListJson = await AsyncStorage.getItem(key);
      const existingList = existingListJson ? JSON.parse(existingListJson) : [];
      
      const existingIndex = existingList.findIndex(i => i.id === updatedItem.id);
      if (existingIndex >= 0) {
        existingList[existingIndex] = updatedItem;
      } else {
        existingList.push(updatedItem);
      }
      
      await AsyncStorage.setItem(key, JSON.stringify(existingList));
      
      // Actualizar en la lista general
      if (musicIndex >= 0) {
        allMusic[musicIndex] = updatedItem;
      } else {
        allMusic.push(updatedItem);
      }
      await AsyncStorage.setItem('myMusic', JSON.stringify(allMusic));
      invalidateLocalListCache('myMusic');

      // Actualizar en Firestore
      const userRef = doc(db, 'users', currentUser.uid);
      const userDoc = await getDoc(userRef);

      if (userDoc.exists()) {
        const userData = userDoc.data();
        const listenedMusic = userData.listenedMusic || [];
        
        // Encontrar y actualizar la música en Firestore
        const musicFirestoreIndex = listenedMusic.findIndex(m => m.id === item.id);
        if (musicFirestoreIndex >= 0) {
          listenedMusic[musicFirestoreIndex] = updatedItem;
        } else {
          listenedMusic.push(updatedItem);
        }
        
        await updateDoc(userRef, {
          listenedMusic: listenedMusic
        });
      }

      // Actualizar el estado en la UI
      setMusicStatus(status);
      setUserRating(rating);
    } catch (error) {
      console.error('Error al actualizar estado de la música:', error);
    }
  };

  return (
    <TouchableOpacity style={styles.card} onPress={onPress}>
      <View style={styles.imageContainer}>
        <ExpoImage
          source={{
            uri: item.background_image || item.cover_image || DEFAULT_MUSIC_IMAGE
          }}
          style={styles.image}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={150}
        />
        {musicStatus && (
          <View style={styles.statusIconContainer}>
            {getStatusIcon()}
          </View>
        )}
        <View style={styles.titleGradient}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {item.name || item.title}
          </Text>
          <Text style={styles.cardAuthor} numberOfLines={1}>
            {item.artist}
          </Text>
        </View>
      </View>
      <View style={styles.cardFooter}>
        <View style={styles.statusContainer}>
          <StatusIndicator 
            iconName="bookmark" 
            count={totalCounts.watchlist} 
            color="#FFD700"
            active={musicStatus === ITEM_STATUS.MUSIC.WATCHLIST}
            onPress={() => handleStatusPress(
              musicStatus === ITEM_STATUS.MUSIC.WATCHLIST ? 
                null : 
                ITEM_STATUS.MUSIC.WATCHLIST
            )}
          />
          <StatusIndicator
            iconName="headset"
            count={totalCounts.listening}
            color="#2196F3"
            active={musicStatus === ITEM_STATUS.MUSIC.LISTENING}
            onPress={() => handleStatusPress(
              musicStatus === ITEM_STATUS.MUSIC.LISTENING ? 
                null : 
                ITEM_STATUS.MUSIC.LISTENING
            )}
          />
          <StatusIndicator 
            iconName="check-circle" 
            count={totalCounts.completed} 
            color="#4CAF50"
            active={musicStatus === ITEM_STATUS.MUSIC.LISTENED}
            onPress={() => handleStatusPress(
              musicStatus === ITEM_STATUS.MUSIC.LISTENED ? 
                null : 
                ITEM_STATUS.MUSIC.LISTENED
            )}
          />
        </View>
      </View>

      <RatingPopup
        visible={showRatingModal}
        onClose={() => setShowRatingModal(false)}
        onRate={(rating) => updateStatus(tempStatus, rating)}
      />
    </TouchableOpacity>
  );
});



const HomeScreen = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [activeCategory, setActiveCategory] = useState(CATEGORIES.GAMES);
  // Siempre contiene la categoría activa más reciente, incluso dentro de closures
  // de peticiones async ya en marcha - se usa para descartar respuestas obsoletas
  // (p.ej. si el usuario cambia de Películas a TV antes de que responda la API,
  // la respuesta de Películas no debe pisar el contenido de TV al llegar tarde).
  const flatListRef = useRef(null);
  const searchInputRef = useRef(null);
  const activeCategoryRef = useRef(CATEGORIES.GAMES);
  // TRAZA TEMPORAL: mide cuánto tarda en confirmarse en pantalla el cambio
  // de categoría desde que se toca el botón. Quitar cuando ya no haga falta.
  const lastCategoryTapRef = useRef(0);
  useEffect(() => {
    activeCategoryRef.current = activeCategory;
    if (lastCategoryTapRef.current) {
      const delta = Date.now() - lastCategoryTapRef.current;
      console.log(`⏱️ [TRACE] Categoría ${activeCategory} confirmada en render a los ${delta}ms del toque`);
      lastCategoryTapRef.current = 0;
    }
  }, [activeCategory]);
  // Debounce de la carga de red al cambiar de categoría: si el usuario
  // encadena varios toques rápidos, solo se dispara la petición de red del
  // último - las intermedias se cancelan antes de llegar a pedirse. Sin
  // esto, cada toque intermedio lanzaba su propia petición y aunque su
  // resultado se descartase al llegar tarde, seguía consumiendo CPU/red
  // mientras tanto, y con toques muy rápidos se iban acumulando cada vez
  // más peticiones en vuelo compitiendo entre sí.
  const loadDebounceRef = useRef(null);
  // La primera carga de contenido en el arranque no tiene ningún toque
  // previo que debounced - aplicar los mismos 250ms ahí solo suma tiempo
  // muerto al arranque sin evitar nada. El debounce solo aporta a partir
  // del segundo disparo de este efecto (cambios de categoría/filtros).
  const isFirstContentLoadRef = useRef(true);
  // Categoría "dueña" de la petición página=1 que está en curso ahora mismo
  // (o null si no hay ninguna). Sirve para no bloquear la carga de una
  // categoría nueva por culpa de isLoading seguir en true de la categoría
  // anterior, y para que solo la petición que sigue siendo la vigente
  // pueda tocar isLoading en su finally.
  const inFlightLoadCategoryRef = useRef(null);
  const [content, setContent] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [activePlatform, setActivePlatform] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [categoryChangeMessage, setCategoryChangeMessage] = useState('');
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const navigation = useNavigation();
  const [musicGenres, setMusicGenres] = useState([]);
  const [activeMusicGenre, setActiveMusicGenre] = useState(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const drawerAnimation = useRef(new Animated.Value(-300)).current;
  const [selectedCategories, setSelectedCategories] = useState({
    [CATEGORIES.GAMES]: true,
    [CATEGORIES.MOVIES]: true,
    [CATEGORIES.TV]: true,
    [CATEGORIES.BOOKS]: true,
    [CATEGORIES.MUSIC]: true
  });
  const [favoriteCategory, setFavoriteCategory] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);
  const [isGuestUser, setIsGuestUser] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);
  const previousUserRef = useRef(null);
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [favCategory, setFavCategory] = useState(null);
  const [loading, setLoading] = useState(true);
  // Nuevo estado para el modal de primera configuración
  const [showOnboardingModal, setShowOnboardingModal] = useState(false);
  const [isOnboardingComplete, setIsOnboardingComplete] = useState(false);

  const [newUserPreferences, setNewUserPreferences] = useState({
    favoriteCategories: ['movie', 'tv', 'game'], // Solo activadas por defecto: películas, series y juegos
    mainCategory: 'movie'
  });

  // Estados para el filtro de géneros
  const [showGenreModal, setShowGenreModal] = useState(false);
  const [selectedGenres, setSelectedGenres] = useState([]);
  const [tempSelectedGenres, setTempSelectedGenres] = useState([]);

  // Estados para la ordenación y filtros adicionales
  const [sortBy, setSortBy] = useState('popularity'); // 'popularity' o 'rating'
  const [hideCompleted, setHideCompleted] = useState(false);
  const [tempHideCompleted, setTempHideCompleted] = useState(false);
  const [filtersLoaded, setFiltersLoaded] = useState(false);
  const { refreshCounts } = useGlobalCounts();
  
  // Estado para controlar si mostrar libros más vendidos de NYT
  const [showNYTBestsellers, setShowNYTBestsellers] = useState(true); // Cambiado a true por defecto

  // Estados para notificación de versión
  const [showVersionModal, setShowVersionModal] = useState(false);
  const [versionData, setVersionData] = useState(null);

  // Ref para optimizar navegación
  const isScreenFocused = useRef(true);

  // Optimizar comportamiento de pantalla en foco
  useFocusEffect(
    useCallback(() => {
      // La pantalla está en foco
      isScreenFocused.current = true;
      
      // Configurar comportamiento optimizado para volver de pantallas de detalles
      const interactionPromise = InteractionManager.runAfterInteractions(() => {
        // Asegurar que el contenido esté listo sin recargar innecesariamente
        if (content.length === 0 && categoriesLoaded) {
          loadContent(1);
        }
      });

      return () => {
        // La pantalla perdió el foco
        isScreenFocused.current = false;
        interactionPromise?.cancel?.();
      };
    }, [content.length, categoriesLoaded])
  );

  // Obtener información del usuario actual
  useEffect(() => {
    const user = auth.currentUser;
    setCurrentUser(user);
    
    // Verificar si es usuario invitado
    const checkGuestUser = async () => {
      try {
        const isGuestStr = await AsyncStorage.getItem('isGuestUser');
        const currentUserStr = await AsyncStorage.getItem('currentUser');
        const isGuest = isGuestStr ? JSON.parse(isGuestStr) : false;
        
        console.log('[HOME-DEBUG] Estado del usuario:');
        console.log('[HOME-DEBUG] - Firebase user:', user ? user.uid : 'null');
        console.log('[HOME-DEBUG] - Firebase email:', user ? user.email : 'null');
        console.log('[HOME-DEBUG] - Firebase isAnonymous:', user ? user.isAnonymous : 'null');
        console.log('[HOME-DEBUG] - AsyncStorage currentUser:', currentUserStr);
        console.log('[HOME-DEBUG] - AsyncStorage isGuestUser:', isGuestStr);
        console.log('[HOME-DEBUG] - isGuest calculado:', isGuest);
        
        setIsGuestUser(isGuest);
      } catch (error) {
        console.error('Error checking guest user status:', error);
        setIsGuestUser(false);
      }
    };
    
    checkGuestUser();
    
    // Cargar filtros guardados
    loadSavedFilters();
  }, []);

  // Función para cargar los filtros guardados localmente
  const loadSavedFilters = async () => {
    try {
      console.log('🔍 [LOAD] INICIANDO CARGA DE FILTROS...');
      
      const savedFilters = await AsyncStorage.getItem('userFilters');
      console.log('🔍 [LOAD] Raw data desde AsyncStorage:', savedFilters);
      
      if (savedFilters) {
        const parsedFilters = JSON.parse(savedFilters);
        console.log('🔍 [LOAD] Filtros parseados:', JSON.stringify(parsedFilters, null, 2));
        
        // Aplicar filtros guardados
        if (parsedFilters.selectedGenres && Array.isArray(parsedFilters.selectedGenres)) {
          console.log('🎯 [LOAD] Aplicando géneros guardados:', parsedFilters.selectedGenres);
          console.log('🎯 [LOAD] Antes - selectedGenres:', selectedGenres);
          
          setSelectedGenres([...parsedFilters.selectedGenres]);
          setTempSelectedGenres([...parsedFilters.selectedGenres]);
          
          console.log('✅ [LOAD] Géneros aplicados exitosamente');
        } else {
          console.log('⚠️ [LOAD] No hay géneros guardados o formato inválido:', parsedFilters.selectedGenres);
        }
        
        if (parsedFilters.sortBy) {
          console.log('🎯 [LOAD] Aplicando ordenación guardada:', parsedFilters.sortBy);
          setSortBy(parsedFilters.sortBy);
        }
        
        if (parsedFilters.hideCompleted !== undefined) {
          console.log('🎯 [LOAD] Aplicando ocultar completados:', parsedFilters.hideCompleted);
          setHideCompleted(parsedFilters.hideCompleted);
          setTempHideCompleted(parsedFilters.hideCompleted);
        }
        
        console.log('✅ [LOAD] CARGA COMPLETADA EXITOSAMENTE');
        setFiltersLoaded(true);
      } else {
        console.log('⚠️ [LOAD] No hay filtros guardados en AsyncStorage');
        setFiltersLoaded(true);
      }
    } catch (error) {
      console.error('❌ [LOAD] ERROR cargando filtros guardados:', error);
      setFiltersLoaded(true);
    }
  };

  // Función para guardar los filtros localmente
  const saveFilters = async (filters) => {
    try {
      console.log('🚀 [SAVE] INICIANDO GUARDADO DE FILTROS:');
      console.log('🚀 [SAVE] Filtros a guardar:', JSON.stringify(filters, null, 2));
      
      const jsonString = JSON.stringify(filters);
      console.log('🚀 [SAVE] JSON string:', jsonString);
      
      await AsyncStorage.setItem('userFilters', jsonString);
      
      // Verificar inmediatamente que se guardó
      const saved = await AsyncStorage.getItem('userFilters');
      console.log('✅ [SAVE] VERIFICACIÓN - Lo que se guardó realmente:', saved);
      console.log('✅ [SAVE] GUARDADO EXITOSO');
    } catch (error) {
      console.error('❌ [SAVE] ERROR guardando filtros:', error);
    }
  };

  // Función para filtrar elementos completados
  const filterCompletedItems = async (items, category, shouldHideCompleted = null) => {
    const hideCompletedFlag = shouldHideCompleted !== null ? shouldHideCompleted : hideCompleted;
    if (!hideCompletedFlag || !items || items.length === 0) {
      return items;
    }

    try {
      let completedItems = [];
      
      // Obtener elementos completados según la categoría
      switch (category) {
        case CATEGORIES.MOVIES:
          const savedMovies = await AsyncStorage.getItem('myMovies');
          if (savedMovies) {
            const moviesList = JSON.parse(savedMovies);
            completedItems = moviesList.filter(movie => movie.status === ITEM_STATUS.MOVIE.WATCHED);
          }
          break;
          
        case CATEGORIES.TV:
          const savedTV = await AsyncStorage.getItem('myTVShows');
          if (savedTV) {
            const tvList = JSON.parse(savedTV);
            completedItems = tvList.filter(show => show.status === ITEM_STATUS.TV.WATCHED);
          }
          break;
          
        case CATEGORIES.GAMES:
          const savedGames = await AsyncStorage.getItem('myGames');
          if (savedGames) {
            const gamesList = JSON.parse(savedGames);
            completedItems = gamesList.filter(game => game.status === ITEM_STATUS.GAME.PLAYED);
          }
          break;
          
        case CATEGORIES.BOOKS:
          const savedBooks = await AsyncStorage.getItem('myBooks');
          if (savedBooks) {
            const booksList = JSON.parse(savedBooks);
            completedItems = booksList.filter(book => book.status === ITEM_STATUS.BOOK.READ);
          }
          break;
          
        case CATEGORIES.MUSIC:
          const savedMusic = await AsyncStorage.getItem('myMusic');
          if (savedMusic) {
            const musicList = JSON.parse(savedMusic);
            completedItems = musicList.filter(music => music.status === ITEM_STATUS.MUSIC.LISTENED);
          }
          break;
      }

      // Crear Set de IDs completados para búsqueda rápida
      const completedIds = new Set(completedItems.map(item => item.id?.toString()));
      
      // Filtrar elementos que no estén completados
      const filteredItems = items.filter(item => !completedIds.has(item.id?.toString()));
      
      console.log(`[FILTER_COMPLETED] ${category}: ${items.length} -> ${filteredItems.length} (${items.length - filteredItems.length} ocultados)`);
      
      return filteredItems;
    } catch (error) {
      console.error('[FILTER_COMPLETED] Error filtrando elementos completados:', error);
      return items; // En caso de error, devolver la lista original
    }
  };

  // Verificar nueva versión disponible
  useEffect(() => {
    const checkAppVersion = async () => {
      try {
        const versionInfo = await checkForNewVersion();
        if (versionInfo) {
          setVersionData(versionInfo);
          setShowVersionModal(true);
        }
      } catch (error) {
        console.error('Error verificando nueva versión:', error);
      }
    };

    // Verificar versión solo si hay un usuario autenticado
    if (currentUser) {
      checkAppVersion();
    }
  }, [currentUser]);

  // Función para cerrar sesión
  const handleLogout = async () => {
    try {
      console.log('[HOME-LOGOUT] Iniciando logout...');
      setLogoutLoading(true);
      
      console.log('[HOME-LOGOUT] Cerrando sesión de Firebase Auth...');
      await signOut(auth);
      console.log('[HOME-LOGOUT] SignOut completado exitosamente');
      
      // Forzar limpieza inmediata y verificar estado
      setTimeout(() => {
        console.log('[HOME-LOGOUT] Verificando estado después de logout...');
        const currentUser = auth.currentUser;
        console.log('[HOME-LOGOUT] Usuario actual después del logout:', currentUser);
        
        if (!currentUser) {
          console.log('[HOME-LOGOUT] Logout exitoso, forzando navegación a login...');
          // Forzar navegación directa si React Navigation está disponible
          if (navigation && navigation.reset) {
            navigation.reset({
              index: 0,
              routes: [{ name: 'Login' }],
            });
          }
        }
      }, 500);
      
    } catch (error) {
      console.error('[HOME-LOGOUT] Error al cerrar sesión:', error);
      Alert.alert('Error', 'No se pudo cerrar sesión. Inténtalo de nuevo.');
    } finally {
      console.log('[HOME-LOGOUT] Finalizando proceso de logout');
      setLogoutLoading(false);
    }
  };

  const toggleDrawer = () => {
    const toValue = isDrawerOpen ? -300 : 0;
    Animated.timing(drawerAnimation, {
      toValue,
      duration: 300,
      useNativeDriver: true,
    }).start();
    setIsDrawerOpen(!isDrawerOpen);
  };

  const closeDrawer = () => {
    Animated.timing(drawerAnimation, {
      toValue: -300,
      duration: 300,
      useNativeDriver: true,
    }).start();
    setIsDrawerOpen(false);
  };

  // Animación para el icono de carga
  const spinValue = useRef(new Animated.Value(0)).current;
  
  // Iniciar la animación cuando isLoadingMore cambia
  useEffect(() => {
    if (isLoadingMore) {
      Animated.loop(
        Animated.timing(spinValue, {
          toValue: 1,
          duration: 1000,
          easing: Easing.linear,
          useNativeDriver: true,
        })
      ).start();
    } else {
      spinValue.setValue(0);
    }
  }, [isLoadingMore]);
  
  // Mapear el valor de spinValue a una rotación
  const spin = spinValue.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  // Obtener géneros musicales cuando la categoría activa es Música
  useEffect(() => {
    const fetchGenres = async () => {
      if (activeCategory === CATEGORIES.MUSIC) {
        try {
          const genres = await getMusicGenres();
          setMusicGenres(genres);
        } catch (error) {
          console.error('Error obteniendo géneros musicales:', error);
        }
      }
    };
    
    fetchGenres();
  }, [activeCategory]);

  // Reiniciar el género activo cuando cambiamos de categoría
  useEffect(() => {
    // Si cambiamos a una categoría diferente de música, reiniciar el género activo
    if (activeCategory !== CATEGORIES.MUSIC) {
      setActiveMusicGenre(null);
    }
  }, [activeCategory]);

  // Efecto para cargar el contenido cuando cambian categorías, plataformas, etc.
  useEffect(() => {
    // Solo cargar contenido si las categorías y filtros ya se han cargado
    // Y si el onboarding está completo (para usuarios nuevos)
    if (categoriesLoaded && filtersLoaded && isOnboardingComplete) {
      // Reiniciamos la paginación cuando cambia la categoría o plataforma
      // (si viene de un toque de categoría, handleCategoryChange ya lo hizo
      // de forma síncrona; repetirlo aquí es inofensivo y sigue haciendo
      // falta para el resto de disparadores de este efecto)
      setCurrentPage(1);
      setContent([]);
      setTotalPages(1);
      setErrorMessage('');
      setIsLoading(true);

      // Cancelar cualquier carga todavía no disparada de un cambio anterior.
      // Si el usuario encadena varios toques rápidos, solo la última llega
      // a pedir red - las intermedias ni se disparan, evitando que se
      // acumulen peticiones en vuelo compitiendo entre sí.
      if (loadDebounceRef.current) {
        clearTimeout(loadDebounceRef.current);
      }

      const runLoad = () => {
        loadDebounceRef.current = null;
        console.log(`🎯 [CATEGORY] Categoría activa: ${activeCategory}`);

        // Verificar si hay filtros guardados para aplicar automáticamente
        const hasSpecificGenreFilter = selectedGenres.length > 0 && selectedGenres.length < 20;
        if (hasSpecificGenreFilter && [CATEGORIES.MOVIES, CATEGORIES.TV].includes(activeCategory)) {
          loadContentWithGenres(1, selectedGenres, false);
        } else {
          loadContent(1);
        }
      };

      if (isFirstContentLoadRef.current) {
        isFirstContentLoadRef.current = false;
        runLoad();
      } else {
        loadDebounceRef.current = setTimeout(runLoad, 250);
      }
    }

    return () => {
      if (loadDebounceRef.current) {
        clearTimeout(loadDebounceRef.current);
        loadDebounceRef.current = null;
      }
    };
  }, [activeCategory, activePlatform, selectedCategories, categoriesLoaded, filtersLoaded, hideCompleted, isOnboardingComplete]);

  // Detectar cambios en el usuario actual y recargar categorías
  useEffect(() => {
    const handleAuthStateChanged = (user) => {
      // Verificar si ha cambiado el usuario
      if (previousUserRef.current !== user?.uid) {
        console.log(`[HOME-AUTH] Usuario cambió de ${previousUserRef.current} a: ${user?.uid || 'null'}`);
        
        // Si hay cambio de usuario, limpiar preferencias
        if (previousUserRef.current && previousUserRef.current !== user?.uid) {
          console.log(`[HOME-AUTH] Limpiando preferencias del usuario anterior`);
          clearUserPreferences();
        }
        
        // Actualizar referencia del usuario actual
        previousUserRef.current = user?.uid;
        
        // Limpiar explícitamente el estado cuando cambiamos de usuario
        setSelectedCategory(null);
        setFavoriteCategory(null);
        setCategoriesLoaded(false);
        
        // Si no hay usuario (logout), mantener categoriesLoaded en false
        if (!user) {
          console.log(`[HOME-AUTH] Usuario desconectado, manteniendo categoriesLoaded=false`);
          return;
        }
        
        // Solo recargar categorías si hay un usuario autenticado
        loadSelectedCategories();
      }
    };
    
    // Cargar categorías seleccionadas al inicio o cuando cambia el usuario
    const loadSelectedCategories = async () => {
      try {
        setLoading(true);
        const userID = auth.currentUser ? auth.currentUser.uid : 'no-user';
        console.log(`[HOME-LOAD] Cargando categorías para usuario: ${userID}`);
        
        // Obtener preferencias de usuario
        const userPreferences = await getUserPreferences();
        console.log(`[HOME-LOAD] Preferencias cargadas:`, JSON.stringify(userPreferences));
        
        // 🔥 SINCRONIZAR IDIOMA GLOBAL con las preferencias del usuario
        if (userPreferences.language) {
          console.log(`[HOME-SYNC] Sincronizando idioma global a: ${userPreferences.language}`);
          try {
            await changeLanguage(userPreferences.language);
            console.log(`[HOME-SYNC] ✅ Idioma global actualizado exitosamente`);
          } catch (languageError) {
            console.error(`[HOME-SYNC] ❌ Error sincronizando idioma:`, languageError);
          }
        }
        
        // Verificar si es un usuario nuevo que necesita onboarding
        // Consideramos que es nuevo si no tiene favoriteCategories definidas, es un array vacío o su valor es el predeterminado
        const isDefaultPrefs = 
          JSON.stringify(userPreferences.favoriteCategories) === JSON.stringify(['movie', 'tv', 'game']) && 
          userPreferences.mainCategory === null;
        
        const isNewUser = !userPreferences || 
                        !userPreferences.favoriteCategories || 
                        userPreferences.favoriteCategories.length === 0 ||
                        isDefaultPrefs;
        
        // Inicializar newUserPreferences con solo algunas categorías activadas y película como favorita
        setNewUserPreferences({
          favoriteCategories: ['movie', 'tv', 'game'], // Solo activadas por defecto: películas, series y juegos
          mainCategory: 'movie'
        });
        
        if (isNewUser) {
          console.log(`[HOME-LOAD] Usuario nuevo detectado, mostrando onboarding`);
          // Para usuarios nuevos, el onboarding NO está completo hasta que seleccionen categorías
          setIsOnboardingComplete(false);
          // Forzar mostrar el modal de onboarding
          setTimeout(() => {
            setShowOnboardingModal(true);
          }, 500); // Pequeño retraso para asegurar que se renderiza después de que se carga la pantalla
        } else if (userPreferences && userPreferences.favoriteCategories) {
          // Para usuarios existentes, el onboarding ya está completo
          setIsOnboardingComplete(true);
          
          // Convertir el array de categorías favoritas a un objeto
          const categoriesObject = {};
          Object.keys(CATEGORIES).forEach(key => {
            categoriesObject[CATEGORIES[key]] = userPreferences.favoriteCategories.includes(CATEGORIES[key]);
          });
          
          setSelectedCategories(categoriesObject);
          
          // Guardar también en AsyncStorage para que esté disponible para MyListsScreen
          await AsyncStorage.setItem('selectedCategories', JSON.stringify(categoriesObject));
          console.log(`[HOME-LOAD] Guardando en AsyncStorage:`, JSON.stringify(categoriesObject));
          
          // Establecer categoría favorita si existe
          if (userPreferences.mainCategory) {
            console.log(`[HOME-LOAD] Estableciendo categoría favorita:`, userPreferences.mainCategory);
            setFavoriteCategory(userPreferences.mainCategory);
            setActiveCategory(userPreferences.mainCategory);
        } else {
          // Si no hay categoría favorita, verificar si la categoría activa está seleccionada
            if (!categoriesObject[activeCategory]) {
              // Cambiar a la primera categoría seleccionada
              const firstSelectedCategory = Object.keys(categoriesObject).find(
                key => categoriesObject[key]
            );
            
            if (firstSelectedCategory) {
              setActiveCategory(firstSelectedCategory);
            }
          }
        }
        } else {
          // Si no hay preferencias guardadas, guardar las predeterminadas con todas activadas
          setIsOnboardingComplete(true);
          
          const allCategories = ['GAMES', 'MOVIES', 'TV', 'BOOKS', 'MUSIC'].map(cat => CATEGORIES[cat]);
          const categoriesObject = {};
          allCategories.forEach(cat => categoriesObject[cat] = true);
          setSelectedCategories(categoriesObject);
          
          // Establecer película como categoría favorita por defecto
          setFavoriteCategory(CATEGORIES.MOVIES);
          setActiveCategory(CATEGORIES.MOVIES);
          
          try {
            await saveUserPreferences({
              favoriteCategories: allCategories,
              mainCategory: CATEGORIES.MOVIES,
              theme: 'dark'
            });
            
            // Guardar también en AsyncStorage
            await AsyncStorage.setItem('selectedCategories', JSON.stringify(categoriesObject));
            console.log(`[HOME-LOAD] Guardando categorías predeterminadas en AsyncStorage:`, 
              JSON.stringify(categoriesObject));
          } catch (saveError) {
            console.error(`[HOME-LOAD] Error guardando categorías predeterminadas:`, saveError);
          }
        }
        
        setCategoriesLoaded(true);
      } catch (error) {
        console.error('[HOME-LOAD] Error cargando categorías seleccionadas:', error);
        setCategoriesLoaded(true);
      } finally {
        setLoading(false);
      }
    };
    
    // Suscribirse a cambios de autenticación
    const unsubscribe = onAuthStateChanged(auth, handleAuthStateChanged);
    
    // Al montar el componente, cargar categorías si no se han cargado
    if (!categoriesLoaded) {
    loadSelectedCategories();
    }
    
    // Limpiar la suscripción al desmontar
    return () => unsubscribe();
  }, []);

  // Función para manejar la selección de categorías en el onboarding
  const handleOnboardingCategoryToggle = (category) => {
    setNewUserPreferences(prev => {
      const updatedCategories = [...prev.favoriteCategories];
      const categoryIndex = updatedCategories.indexOf(category);
      
      if (categoryIndex >= 0) {
        // No permitir deseleccionar la última categoría ni la categoría favorita
        if (updatedCategories.length > 1 && prev.mainCategory !== category) {
          updatedCategories.splice(categoryIndex, 1);
        }
      } else {
        updatedCategories.push(category);
      }
      
      return {
        ...prev,
        favoriteCategories: updatedCategories
      };
    });
  };
  
  // Función para manejar la selección de categoría favorita en el onboarding
  const handleOnboardingFavoriteSelect = (category) => {
    setNewUserPreferences(prev => {
      // Asegurar que la categoría favorita también esté seleccionada
      const updatedCategories = [...prev.favoriteCategories];
      if (!updatedCategories.includes(category)) {
        updatedCategories.push(category);
      }
      
      return {
        ...prev,
        favoriteCategories: updatedCategories,
        mainCategory: category
      };
    });
  };
  
  // Función para guardar las preferencias del onboarding
  const saveOnboardingPreferences = async () => {
    try {
      // Asegurar que siempre haya una categoría favorita
      if (!newUserPreferences.mainCategory && newUserPreferences.favoriteCategories.length > 0) {
        // Si no hay categoría favorita pero hay categorías seleccionadas, usar la primera
        setNewUserPreferences(prev => ({
          ...prev,
          mainCategory: prev.favoriteCategories[0]
        }));
      }
      
      console.log('[ONBOARDING] Guardando preferencias:', JSON.stringify(newUserPreferences));
      
      // Mapear categorías a formato de CATEGORIES
      const formatCategoryToSystem = (category) => {
        switch(category) {
          case 'game': return CATEGORIES.GAMES;
          case 'movie': return CATEGORIES.MOVIES;
          case 'tv': return CATEGORIES.TV;
          case 'book': return CATEGORIES.BOOKS;
          case 'music': return CATEGORIES.MUSIC;
          default: return category;
        }
      };
      
      // Convertir las categorías al formato del sistema
      const formattedCategories = newUserPreferences.favoriteCategories.map(formatCategoryToSystem);
      const formattedMainCategory = formatCategoryToSystem(newUserPreferences.mainCategory);
      
      // Crear objeto de categorías para el estado
      const categoriesObject = {};
      Object.keys(CATEGORIES).forEach(key => {
        const catValue = CATEGORIES[key];
        categoriesObject[catValue] = formattedCategories.includes(catValue);
      });
      
      // Guardar en AsyncStorage antes de Firebase para respuesta inmediata
      await AsyncStorage.setItem('selectedCategories', JSON.stringify(categoriesObject));
      console.log(`[ONBOARDING] Guardando en AsyncStorage:`, JSON.stringify(categoriesObject));
      
      // Actualizar el estado de la aplicación inmediatamente
      setSelectedCategories(categoriesObject);
      setFavoriteCategory(formattedMainCategory);
      setActiveCategory(formattedMainCategory);
      
      // ✅ MARCAR ONBOARDING COMO COMPLETO después de establecer la categoría correcta
      setIsOnboardingComplete(true);
      console.log('[ONBOARDING] ✅ Onboarding marcado como completo');
      
      // Guardar en Firebase (incluyendo el idioma del usuario)
      const savedPreferences = {
        favoriteCategories: formattedCategories,
        mainCategory: formattedMainCategory,
        theme: 'dark'
        // Nota: El idioma ya está guardado desde el registro, no lo sobrescribimos
      };
      
      await saveUserPreferences(savedPreferences);
      
      // Verificar preferencias guardadas
      const verifyPrefs = await getUserPreferences();
      console.log(`[ONBOARDING] Verificación tras guardar:`, JSON.stringify(verifyPrefs));
      
      // 🔥 SINCRONIZAR IDIOMA GLOBAL después de guardar onboarding
      if (verifyPrefs.language) {
        console.log(`[ONBOARDING-SYNC] Sincronizando idioma global a: ${verifyPrefs.language}`);
        try {
          await changeLanguage(verifyPrefs.language);
          console.log(`[ONBOARDING-SYNC] ✅ Idioma global actualizado exitosamente`);
        } catch (languageError) {
          console.error(`[ONBOARDING-SYNC] ❌ Error sincronizando idioma:`, languageError);
        }
      }
      
      // Cerrar el modal
      setShowOnboardingModal(false);
      
      // El contenido se cargará automáticamente por el useEffect cuando isOnboardingComplete se vuelva true
      
    } catch (error) {
      console.error('[ONBOARDING] Error guardando preferencias:', error);
      Alert.alert(
        "Error",
        "No se pudieron guardar tus preferencias. Por favor, inténtalo más tarde."
      );
    }
  };

  const handleFavoriteCategoryChange = async (category) => {
    const userID = auth.currentUser ? auth.currentUser.uid : 'no-user';
    console.log(`[HOME-FAV] Cambiando categoría favorita para ${userID}:`, category);
    
    // Intentar guardar con reintentos en caso de error
    const saveWithRetries = async (preferences, maxRetries = 3) => {
      let retries = 0;
      let success = false;
      
      while (!success && retries < maxRetries) {
        try {
          await saveUserPreferences(preferences);
          success = true;
          console.log(`[HOME-FAV] Guardado exitoso en intento ${retries + 1}`);
        } catch (error) {
          retries++;
          console.error(`[HOME-FAV] Error al guardar (intento ${retries}):`, error);
          
          if (retries >= maxRetries) {
            Alert.alert(
              "Error al guardar preferencias",
              "No se pudieron guardar tus preferencias. Por favor, inténtalo de nuevo más tarde."
            );
            return false;
          }
          
          // Esperar antes de reintentar
          await new Promise(resolve => setTimeout(resolve, 500 * retries));
        }
      }
      
      return success;
    };
    
    try {
      // Si ya es la favorita, quitarla
      if (favoriteCategory === category) {
        setFavoriteCategory(null);
        
        const currentPreferences = await getUserPreferences();
        const success = await saveWithRetries({
          ...currentPreferences,
          mainCategory: null
        });
        
        if (success) {
          setCategoryChangeMessage("Categoría favorita eliminada");
          setTimeout(() => setCategoryChangeMessage(""), 2000);
        }
      } else {
        // Establecer como favorita
        setFavoriteCategory(category);
        handleCategoryChange(category);
        
        // Asegurarse de que esté seleccionada
        if (!selectedCategories[category]) {
          const newSelectedCategories = {
            ...selectedCategories,
            [category]: true
          };
          setSelectedCategories(newSelectedCategories);
          
          // Actualizar lista de categorías seleccionadas
          const categoriesArray = Object.keys(newSelectedCategories)
            .filter(key => newSelectedCategories[key])
            .map(key => key);
          
          const currentPreferences = await getUserPreferences();
          await saveWithRetries({
            ...currentPreferences,
            favoriteCategories: categoriesArray,
            mainCategory: category
          });
        } else {
          // Solo actualizar categoría favorita
          const currentPreferences = await getUserPreferences();
          await saveWithRetries({
            ...currentPreferences,
            mainCategory: category
          });
        }
        
        // Mostrar mensaje de confirmación
        let categoryName = '';
        switch(category) {
          case CATEGORIES.GAMES: categoryName = 'Juegos'; break;
          case CATEGORIES.MOVIES: categoryName = 'Películas'; break;
          case CATEGORIES.TV: categoryName = 'TV'; break;
          case CATEGORIES.BOOKS: categoryName = 'Libros'; break;
          case CATEGORIES.MUSIC: categoryName = 'Música'; break;
        }
        
        setCategoryChangeMessage(`${categoryName} establecida como favorita`);
        setTimeout(() => setCategoryChangeMessage(""), 2000);
      }
    } catch (error) {
      console.error(`[HOME-FAV] Error general cambiando categoría favorita:`, error);
      Alert.alert(
        "Error",
        "Ocurrió un error al actualizar tus preferencias. Por favor, inténtalo de nuevo."
      );
    }
  };

  // Asegurarse de que la categoría activa siempre sea una que esté seleccionada
  useEffect(() => {
    if (!selectedCategories[activeCategory]) {
      // Si la categoría activa no está seleccionada, cambiar a la primera que sí lo esté
      const firstSelectedCategory = Object.keys(selectedCategories).find(
        key => selectedCategories[key]
      );
      
      if (firstSelectedCategory) {
        handleCategoryChange(firstSelectedCategory);
      }
    }
  }, [selectedCategories, activeCategory]);

  // Cuando se establece una categoría favorita, establecerla como activa
  useEffect(() => {
    if (favoriteCategory) {
      handleCategoryChange(favoriteCategory);
    }
  }, [favoriteCategory, handleCategoryChange]);

  // Búsquedas por categoría, cada una devuelve resultados ya etiquetados
  // con su categoría y puntuados (relevancia de título + popularidad
  // actual). Películas y TV comparten mucho contenido (una película puede
  // tener su serie animada, un actor aparece en ambas...) así que se
  // buscan siempre juntas; el resto de categorías solo se consulta si es
  // la que está activa - evita, entre otras cosas, disparar Google Books
  // en cada búsqueda cuando el usuario ni siquiera está mirando Libros.
  const searchMoviesTagged = async (query) => {
    try {
      const movieResults = await searchMovies(query);
      const peopleResults = await searchPeople(query);
      const personMovies = peopleResults.credits ?
        peopleResults.credits.filter(item => item.media_type === 'movie') : [];
      const combined = [...movieResults];
      personMovies.forEach(personMovie => {
        if (!combined.some(movie => movie.id === personMovie.id)) {
          combined.push(personMovie);
        }
      });
      return tagWithFameScore(combined, CATEGORIES.MOVIES, m => m.popularity || 0, query);
    } catch (error) {
      console.error('Error buscando películas:', error);
      return [];
    }
  };

  const searchTVTagged = async (query) => {
    try {
      const tvResults = await searchTVShows(query);
      const peopleResults = await searchPeople(query);
      const personShows = peopleResults.credits ?
        peopleResults.credits.filter(item => item.media_type === 'tv') : [];
      const combined = [...tvResults];
      personShows.forEach(personShow => {
        if (!combined.some(show => show.id === personShow.id)) {
          combined.push(personShow);
        }
      });
      return tagWithFameScore(combined, CATEGORIES.TV, s => s.popularity || 0, query);
    } catch (error) {
      console.error('Error buscando series:', error);
      return [];
    }
  };

  const searchGamesTagged = async (query) => {
    try {
      const results = await searchIGDBGames(query);
      return tagWithFameScore(results, CATEGORIES.GAMES, g => g.rating || g.aggregated_rating || 0, query);
    } catch (error) {
      console.error('Error buscando juegos:', error);
      return [];
    }
  };

  const searchBooksTagged = async (query) => {
    try {
      const results = await searchBooks(query);
      return tagWithFameScore(results, CATEGORIES.BOOKS, b => b.ratings_count || 0, query);
    } catch (error) {
      console.error('Error buscando libros:', error);
      return [];
    }
  };

  const searchMusicTagged = async (query) => {
    try {
      const results = await searchMusic(query);
      return tagWithFameScore(results, CATEGORIES.MUSIC, m => m.rating || 0, query);
    } catch (error) {
      console.error('Error buscando música:', error);
      return [];
    }
  };

  // Función de búsqueda con debounce: la categoría activa decide qué se
  // busca. Películas y TV se buscan juntas en ambos casos; Juegos, Libros
  // y Música se buscan solas.
  useEffect(() => {
    const searchTimer = setTimeout(async () => {
      if (searchQuery.trim()) {
        setIsSearching(true);
        try {
          let searches;
          if (activeCategory === CATEGORIES.MOVIES || activeCategory === CATEGORIES.TV) {
            searches = [searchMoviesTagged(searchQuery), searchTVTagged(searchQuery)];
          } else if (activeCategory === CATEGORIES.GAMES) {
            searches = [searchGamesTagged(searchQuery)];
          } else if (activeCategory === CATEGORIES.BOOKS) {
            searches = [searchBooksTagged(searchQuery)];
          } else {
            searches = [searchMusicTagged(searchQuery)];
          }

          const resultGroups = await Promise.all(searches);
          const combinedResults = resultGroups.flat().sort((a, b) => b._matchScore - a._matchScore);

          setSearchResults(combinedResults);
        } catch (error) {
          console.error('Error searching:', error);
        }
        setIsSearching(false);
      } else {
        setSearchResults([]);
      }
    }, 500); // Esperar 500ms después de que el usuario deje de escribir

    return () => clearTimeout(searchTimer);
  }, [searchQuery, activeCategory]);



  // Función optimizada para cargar contenido con géneros específicos (FILTRADO DIRECTO EN API)
  const loadContentWithGenres = async (page = 1, genresToFilter = [], shouldAppend = false, hideCompletedOverride = null) => {
    console.log('🎯 CARGANDO CONTENIDO CON FILTRADO DIRECTO EN API:', genresToFilter);

    // Categoría para la que se pide este contenido - si el usuario cambia de
    // categoría antes de que la API responda, se descarta la respuesta más abajo
    const requestedCategory = activeCategory;

    // Prevenir llamadas concurrentes PARA LA MISMA categoría (ver loadContent
    // para la explicación de por qué no basta con mirar isLoading a secas)
    if (page === 1) {
      if (isLoading && inFlightLoadCategoryRef.current === requestedCategory) {
        console.log('⚠️ Ya hay una carga en progreso para esta categoría, ignorando llamada duplicada');
        return;
      }
      inFlightLoadCategoryRef.current = requestedCategory;
      setIsLoading(true);
    } else {
      if (isLoadingMore) {
        console.log('⚠️ Ya hay una carga en progreso, ignorando llamada duplicada');
        return;
      }
      setIsLoadingMore(true);
    }

    try {
      let response;
      
      // Convertir géneros seleccionados según la categoría actual
      const targetGenres = getGenresForCategory(genresToFilter, activeCategory);
      console.log(`🎯 Géneros objetivo para ${activeCategory}:`, targetGenres);
      
      // USAR NUEVAS FUNCIONES QUE FILTRAN DIRECTAMENTE EN LA API
      switch (activeCategory) {
        case CATEGORIES.MOVIES:
          if (activePlatform) {
            // COMBINACIÓN PLATAFORMA + GÉNERO: Obtener de plataforma y filtrar por género después
            const providerId = 
              activePlatform === 'netflix' ? PROVIDERS.NETFLIX :
              activePlatform === 'prime' ? PROVIDERS.PRIME :
              activePlatform === 'disney' ? PROVIDERS.DISNEY :
              PROVIDERS.APPLE_TV;
            console.log(`🎬 Cargando de plataforma ${activePlatform} con géneros:`, targetGenres);
            response = await getMoviesByProvider(providerId, page, sortBy);
            
            // Si hay géneros específicos, filtrar los resultados de la plataforma
            if (targetGenres.length > 0 && response && response.results) {
              console.log(`🔄 Filtrando ${response.results.length} películas de ${activePlatform} por géneros`);
              const originalCount = response.results.length;
              response.results = response.results.filter(movie => {
                if (!movie.genres || !Array.isArray(movie.genres)) return false;
                return targetGenres.some(genreId => movie.genres.includes(genreId));
              });
              console.log(`✅ Filtro combinado: ${response.results.length}/${originalCount} películas`);
            }
          } else {
            // ✅ FILTRADO DIRECTO EN API - NO FILTRADO LOCAL
            response = await getMoviesByGenre(targetGenres, page, sortBy);
          }
          break;
          
        case CATEGORIES.TV:
          if (activePlatform) {
            // COMBINACIÓN PLATAFORMA + GÉNERO: Obtener de plataforma y filtrar por género después
            const providerId = 
              activePlatform === 'netflix' ? PROVIDERS.NETFLIX :
              activePlatform === 'prime' ? PROVIDERS.PRIME :
              activePlatform === 'disney' ? PROVIDERS.DISNEY :
              PROVIDERS.APPLE_TV;
            console.log(`📺 Cargando de plataforma ${activePlatform} con géneros:`, targetGenres);
            response = await getTVShowsByProvider(providerId, page, sortBy);
            
            // Si hay géneros específicos, filtrar los resultados de la plataforma
            if (targetGenres.length > 0 && response && response.results) {
              console.log(`🔄 Filtrando ${response.results.length} series de ${activePlatform} por géneros`);
              const originalCount = response.results.length;
              response.results = response.results.filter(show => {
                if (!show.genres || !Array.isArray(show.genres)) return false;
                return targetGenres.some(genreId => show.genres.includes(genreId));
              });
              console.log(`✅ Filtro combinado: ${response.results.length}/${originalCount} series`);
            }
          } else {
            // ✅ FILTRADO DIRECTO EN API - NO FILTRADO LOCAL
            response = await getTVShowsByGenre(targetGenres, page, sortBy);
          }
          break;
          
        default:
          response = { results: [], page: 1, total_pages: 0 };
      }
      
      if (!response || !response.results) {
        console.log('❌ No se obtuvo respuesta válida de la API');
        return;
      }

      // Si el usuario ya cambió de categoría mientras esperábamos la respuesta,
      // descartarla para no pisar el contenido de la categoría actual
      if (activeCategoryRef.current !== requestedCategory) {
        console.log(`⏭️ Descartando respuesta obsoleta de ${requestedCategory} (categoría activa ahora: ${activeCategoryRef.current})`);
        return;
      }

      console.log(`✅ API DIRECTA: ${response.results.length} elementos en página ${page} de ${response.total_pages}`);

      // Aplicar filtro de elementos completados si está activo
      let finalResults = response.results;
      const shouldHideCompleted = hideCompletedOverride !== null ? hideCompletedOverride : hideCompleted;
      if (shouldHideCompleted) {
        finalResults = await filterCompletedItems(response.results, activeCategory, shouldHideCompleted);
        console.log(`🔍 Filtro completados: ${finalResults.length} de ${response.results.length} elementos`);
      }
      
              // Actualizar el estado con los nuevos resultados
      if (page === 1 || !shouldAppend) {
        // Primera carga - reemplazar contenido
        const sortedResults = sortContent(finalResults, sortBy);
        console.log(`📊 Primera carga API directa: ${sortedResults.length} elementos`);
        setContent(sortedResults);
        
        // 🚀 CARGA AUTOMÁTICA: Si hay muy pocos resultados y estamos filtrando plataforma+género, cargar más páginas automáticamente
        if (activePlatform && targetGenres.length > 0 && sortedResults.length < 10 && page < response.total_pages) {
          console.log(`🚀 AUTO-LOAD: Solo ${sortedResults.length} elementos, cargando página ${page + 1} automáticamente...`);
          setTimeout(() => {
            const nextPage = page + 1;
            setCurrentPage(nextPage);
            loadContentWithGenres(nextPage, genresToFilter, true);
          }, 100);
        }
      } else {
        // Carga adicional - añadir al contenido existente
        const existingIds = new Set(content.map(item => item.id));
        const uniqueNewContent = finalResults.filter(item => !existingIds.has(item.id));
        
        if (uniqueNewContent.length === 0) {
          console.log('❌ No hay contenido nuevo unique.');
          // Si hay plataforma activa, seguir intentando con más páginas
          if (activePlatform && page < response.total_pages) {
            console.log(`🔄 Plataforma ${activePlatform}: Intentando página ${page + 1} para más contenido filtrado`);
            // NO establecer fin del scroll, permitir que siga cargando
          } else {
            console.log('🛑 Fin del scroll infinito - no más páginas disponibles');
            setTotalPages(page);
          }
        } else {
          setContent(prevContent => {
            const allContent = [...prevContent, ...uniqueNewContent];
            console.log(`📊 Scroll infinito: ${allContent.length} elementos totales (+${uniqueNewContent.length} nuevos)`);
            
            // 🚀 CARGA AUTOMÁTICA CONTINUA: Si agregamos muy pocos elementos nuevos y hay más páginas, seguir cargando
            if (activePlatform && targetGenres.length > 0 && uniqueNewContent.length < 5 && page < response.total_pages && allContent.length < 50) {
              console.log(`🚀 AUTO-CONTINUE: Solo ${uniqueNewContent.length} nuevos elementos, cargando página ${page + 1} automáticamente...`);
              setTimeout(() => {
                const nextPage = page + 1;
                setCurrentPage(nextPage);
                loadContentWithGenres(nextPage, genresToFilter, true);
              }, 200);
            }
            
            return sortContent(allContent, sortBy);
          });
        }
      }
      
      // Establecer páginas totales para scroll infinito
      if (response.total_pages > 0) {
        // Si hay plataforma + género, permitir scroll infinito extendido para obtener más contenido filtrado
        if (activePlatform && targetGenres.length > 0) {
          // Permitir scroll infinito hasta obtener suficiente contenido filtrado
          setTotalPages(Math.min(response.total_pages, 50)); // Límite razonable pero generoso
          console.log(`🎯📺 Scroll infinito PLATAFORMA+GÉNERO: Página ${page}/${Math.min(response.total_pages, 50)} (contenido filtrado: ${finalResults.length})`);
        } else {
          setTotalPages(response.total_pages); // ✅ SIN LÍMITE ARTIFICIAL - SCROLL INFINITO REAL
          console.log(`📜 Scroll infinito: Página ${page} de ${response.total_pages} disponibles`);
        }
      }
      
    } catch (error) {
      console.error('Error loading content with direct genre filtering:', error.message);
      if (page === 1 && activeCategoryRef.current === requestedCategory) {
        setContent([]);
      }
      setErrorMessage('Ocurrió un error al cargar el contenido. Por favor, inténtalo de nuevo más tarde.');
    } finally {
      // Solo la petición que sigue siendo la "dueña" de la categoría puede
      // tocar isLoading - si el usuario ya cambió de categoría y hay una
      // carga más nueva en curso, no la interfiramos
      if (page === 1) {
        if (inFlightLoadCategoryRef.current === requestedCategory) {
          inFlightLoadCategoryRef.current = null;
          setIsLoading(false);
        }
      } else if (activeCategoryRef.current === requestedCategory) {
        setIsLoadingMore(false);
      }
    }
  };

  const handleLoadMore = () => {
    // Solo cargar más si no estamos ya cargando y hay más páginas disponibles
    if (isLoadingMore || currentPage >= totalPages) {
      console.log(`📜 No cargando más: página ${currentPage}/${totalPages}`);
      return;
    }

    // Verificar si hay filtros de género específicos activos
    const hasSpecificGenreFilter = selectedGenres.length > 0 && selectedGenres.length < 20;
    
    // Con filtrado directo en API, NO hay límite artificial de páginas
    if (!hasSpecificGenreFilter && currentPage >= 20) {
      console.log(`⚠️ Límite de paginación alcanzado para contenido general (20 páginas)`);
      return;
    }

    // Incrementar la página actual antes de cargar
    const nextPage = currentPage + 1;
    setCurrentPage(nextPage);
    setIsLoadingMore(true);
    
    // DETECTAR CORRECTAMENTE EL TIPO DE CARGA
    if (hasSpecificGenreFilter && [CATEGORIES.MOVIES, CATEGORIES.TV].includes(activeCategory)) {
      if (activePlatform) {
        // PLATAFORMA + GÉNERO: usar loadContentWithGenres para scroll infinito correcto
        console.log(`🎯📺 Scroll infinito PLATAFORMA+GÉNERO: ${activePlatform} + géneros`);
        loadContentWithGenres(nextPage, selectedGenres, true);
      } else {
        // SOLO GÉNERO: usar loadContentWithGenres 
        console.log('🎯 Scroll infinito SOLO GÉNEROS...');
        loadContentWithGenres(nextPage, selectedGenres, true);
      }
    } else {
      console.log('📺 Scroll infinito contenido general...');
      loadContent(nextPage, true);
    }
  };

  const loadContent = async (page = 1, shouldAppend = false, hideCompletedOverride = null) => {
    // Categoría para la que se pide este contenido - si el usuario cambia de
    // categoría antes de que la API responda, se descarta la respuesta más abajo
    const requestedCategory = activeCategory;

    // Prevenir llamadas concurrentes PARA LA MISMA categoría. Importante:
    // no usar isLoading a secas aquí - si el usuario cambió de categoría
    // mientras la anterior seguía cargando, isLoading puede seguir en true
    // por culpa de esa carga vieja, y no debe bloquear la carga de la
    // categoría nueva.
    if (page === 1) {
      if (isLoading && inFlightLoadCategoryRef.current === requestedCategory) {
        console.log('⚠️ Ya hay una carga normal en progreso para esta categoría, ignorando llamada duplicada');
        return;
      }
      inFlightLoadCategoryRef.current = requestedCategory;
    } else if (isLoadingMore) {
      console.log('⚠️ Ya hay una carga normal en progreso, ignorando llamada duplicada');
      return;
    }

    try {
      if (page === 1) {
        setIsLoading(true);
      }

      let response;

      // Verificar si ya hemos alcanzado el límite de páginas
      if (page > 20) {
        console.log(`Límite de paginación alcanzado`);
        setIsLoadingMore(false);
        return;
      }

      switch (activeCategory) {
        case CATEGORIES.GAMES:
          // Usar la API de IGDB
          response = await getIGDBGames(page);
          break;
          
        case CATEGORIES.MOVIES:
          if (activePlatform) {
            const providerId = 
              activePlatform === 'netflix' ? PROVIDERS.NETFLIX :
              activePlatform === 'prime' ? PROVIDERS.PRIME :
              activePlatform === 'disney' ? PROVIDERS.DISNEY :
              PROVIDERS.APPLE_TV;
            response = await getMoviesByProvider(providerId, page, sortBy);
          } else {
            // Usar función correcta según criterio de ordenación
            if (sortBy === 'rating') {
              response = await getTopRatedMovies(page);
            } else {
              response = await getMovies(page);
            }
          }
          
          // Aplicar filtro de géneros solo si hay géneros específicos seleccionados
          const hasSpecificGenreFilter = selectedGenres.length > 0 && selectedGenres.length < 20;
          if (hasSpecificGenreFilter && response && response.results) {
            console.log('🎬 FILTRADO DE PELÍCULAS (específico):');
            console.log('Géneros seleccionados:', selectedGenres);
            
            // Convertir géneros seleccionados para películas
            const targetGenres = getGenresForCategory(selectedGenres, CATEGORIES.MOVIES);
            console.log('🎯 Géneros objetivo para películas:', targetGenres);
            console.log('Películas antes del filtro:', response.results.length);
            console.log('Primera película genres:', response.results[0]?.genres);
            console.log('Primera película name:', response.results[0]?.name);
            
            const originalResults = response.results;
            response.results = response.results.filter(movie => {
              if (!movie.genres || !Array.isArray(movie.genres)) {
                console.log(`Película sin géneros: ${movie.name}`);
                return false;
              }
              // Usar some() para OR lógico: debe tener AL MENOS UNO de los géneros objetivo
              const hasTargetGenres = targetGenres.some(genreId => movie.genres.includes(genreId));
              if (hasTargetGenres) {
                console.log(`✅ Película incluida: ${movie.name}, géneros: ${movie.genres}`);
              }
              return hasTargetGenres;
            });
            
            console.log('Películas después del filtro:', response.results.length);
          }
          break;
          
        case CATEGORIES.TV:
          if (activePlatform) {
            const providerId = 
              activePlatform === 'netflix' ? PROVIDERS.NETFLIX :
              activePlatform === 'prime' ? PROVIDERS.PRIME :
              activePlatform === 'disney' ? PROVIDERS.DISNEY :
              PROVIDERS.APPLE_TV;
            response = await getTVShowsByProvider(providerId, page, sortBy);
          } else {
            // Usar función correcta según criterio de ordenación
            if (sortBy === 'rating') {
              response = await getTopRatedTVShows(page);
            } else {
              response = await getTVShows(page);
            }
          }
          
          // Aplicar filtro de géneros solo si hay géneros específicos seleccionados
          const hasSpecificGenreFilterTV = selectedGenres.length > 0 && selectedGenres.length < 20;
          if (hasSpecificGenreFilterTV && response && response.results) {
            console.log('📺 FILTRADO DE SERIES (específico):');
            console.log('Géneros seleccionados:', selectedGenres);
            
            // Convertir géneros seleccionados para series de TV
            const targetGenres = getGenresForCategory(selectedGenres, CATEGORIES.TV);
            console.log('🎯 Géneros objetivo para TV:', targetGenres);
            console.log('Series antes del filtro:', response.results.length);
            console.log('Primera serie genres:', response.results[0]?.genres);
            console.log('Primera serie name:', response.results[0]?.name);
            
            response.results = response.results.filter(show => {
              if (!show.genres || !Array.isArray(show.genres)) {
                console.log(`Serie sin géneros: ${show.name}`);
                return false;
              }
              // Usar some() para OR lógico: debe tener AL MENOS UNO de los géneros objetivo
              const hasTargetGenres = targetGenres.some(genreId => show.genres.includes(genreId));
              if (hasTargetGenres) {
                console.log(`✅ Serie incluida: ${show.name}, géneros: ${show.genres}`);
              }
              return hasTargetGenres;
            });
            
            console.log('Series después del filtro:', response.results.length);
          }
          break;
          
        case CATEGORIES.BOOKS:
                  if (showNYTBestsellers) {
          // Usar NYT Bestsellers con paginación - v2.0 actualizado con datos históricos
          console.log(`[HOME] Cargando NYT Bestsellers v2.0 - página ${page}`);
          console.log(`[HOME] ⚡ Nueva versión con scroll infinito real + localización - Build ${Date.now()}`);
          
          // Detectar idioma para mostrar información relevante
          const currentLang = require('../i18n/i18n').getCurrentLanguage();
          console.log(`[HOME] 🌍 Idioma actual: ${currentLang} - ${currentLang === 'es' ? 'Se aplicará localización de títulos' : 'Títulos en inglés original'}`);
          
          // Prueba directa para diagnosticar
          if (page === 2) {
            console.log('[HOME] Ejecutando prueba directa para página 2...');
            const testResult = await testNYTAPI();
            console.log('[HOME] Resultado de prueba directa:', testResult);
          }
            
            const bestsellers = await getBestsellers(NYT_LISTS.ALL, page, 20);
            console.log(`[HOME] NYT respuesta completa:`, bestsellers);
            console.log(`[HOME] NYT respuesta:`, {
              resultsCount: bestsellers.results?.length || 0,
              page: bestsellers.page,
              totalPages: bestsellers.total_pages,
              hasNextPage: bestsellers.has_next_page,
              firstBook: bestsellers.results?.[0]?.name || 'No hay libros'
            });
            
            if (bestsellers.results && bestsellers.results.length > 0) {
              response = { 
                results: bestsellers.results, 
                page: bestsellers.page || page, 
                total_pages: bestsellers.total_pages || 1,
                has_next_page: bestsellers.has_next_page || false
              };
              console.log(`[HOME] NYT configurado para scroll infinito: página ${response.page}/${response.total_pages}`);
            } else {
              // Fallback a Google Books si NYT no funciona
              console.log('[HOME] NYT no disponible, usando Google Books como fallback');
              const books = await getBooks();
              response = { results: books, page: 1, total_pages: 1 };
            }
          } else {
            // Usar Google Books API (comportamiento por defecto)
            const books = await getBooks();
            response = { results: books, page: 1, total_pages: 1 };
          }
          break;
        
        case CATEGORIES.MUSIC:
          console.log(`Cargando música: género=${activeMusicGenre}, página=${page}`);
          // Cargar música con el género activo
          const music = await getMusic(activeMusicGenre);
          
          if (music && music.results) {
            console.log(`Música cargada: ${music.results.length} elementos`);
            response = {
              results: music.results,
              page: 1,
              total_pages: 1
            };
          } else {
            console.log("No se encontraron resultados de música");
            response = { results: [], page: 1, total_pages: 0 };
          }
          break;
        
        default:
          response = { results: [], page: 1, total_pages: 0 };
      }
      
      // Verificar si la respuesta es válida
      if (!response || !response.results || !Array.isArray(response.results)) {
        console.error('Respuesta inválida:', response);
        throw new Error('La respuesta no tiene el formato esperado');
      }

      // Si el usuario ya cambió de categoría mientras esperábamos la respuesta,
      // descartarla para no pisar el contenido de la categoría actual
      if (activeCategoryRef.current !== requestedCategory) {
        console.log(`⏭️ Descartando respuesta obsoleta de ${requestedCategory} (categoría activa ahora: ${activeCategoryRef.current})`);
        return;
      }

      // Aplicar filtro de elementos completados si está activo
      let finalResults = response.results;
      const shouldHideCompleted = hideCompletedOverride !== null ? hideCompletedOverride : hideCompleted;
      if (shouldHideCompleted) {
        finalResults = await filterCompletedItems(response.results, activeCategory, shouldHideCompleted);
      }
      
      // Actualizar el estado con los nuevos resultados
      if (page === 1 || !shouldAppend) {
        // Para la primera carga, ordenar (sortContent ya elimina duplicados)
        const sortedResults = sortContent(finalResults, sortBy);
        console.log(`📊 Primera carga normal: ${sortedResults.length} elementos`);
        markStartupMilestone(`home_content_ready (${requestedCategory}, ${sortedResults.length} items)`);
        setContent(sortedResults);
      } else {
        const existingIds = new Set(content.map(item => item.id));
        const uniqueNewContent = finalResults.filter(item => !existingIds.has(item.id));
        
        // Si no hay contenido nuevo, detener la carga infinita
        if (uniqueNewContent.length === 0) {
          console.log('No hay contenido nuevo. Deteniendo carga.');
          setTotalPages(page); // Establecer la página actual como la última
        } else {
          // Para contenido adicional, añadirlo y reordenar todo
          setContent(prevContent => {
            const allContent = [...prevContent, ...uniqueNewContent];
            console.log(`📊 Carga adicional normal: ${allContent.length} elementos antes de ordenar`);
            return sortContent(allContent, sortBy);
          });
        }
      }
      
      // Actualizar el total de páginas
      if (response.total_pages > 0) {
        // Limitar el total de páginas a un máximo de 20 para evitar bucles infinitos
        setTotalPages(Math.min(response.total_pages, 20));
      }
      
    } catch (error) {
      console.error('Error loading content:', error.message);
      if (page === 1 && activeCategoryRef.current === requestedCategory) {
        setContent([]);
      }
      setErrorMessage('Ocurrió un error al cargar el contenido. Por favor, inténtalo de nuevo más tarde.');
    } finally {
      // Solo la petición que sigue siendo la "dueña" de la categoría puede
      // tocar isLoading - si el usuario ya cambió de categoría y hay una
      // carga más nueva en curso, no la interfiramos
      if (page === 1) {
        if (inFlightLoadCategoryRef.current === requestedCategory) {
          inFlightLoadCategoryRef.current = null;
          setIsLoading(false);
        }
      } else if (activeCategoryRef.current === requestedCategory) {
        setIsLoadingMore(false);
      }
    }
  };

  const renderFooter = () => {
    if (!isLoadingMore) return null;

    return (
      <View style={styles.loadingFooter}>
        <ActivityIndicator size="large" color="#FF6B6B" style={styles.loadingIcon} />
        <Text style={styles.loadingText}>
          {activeCategory === CATEGORIES.GAMES ? 'Cargando más juegos...' : 'Cargando más contenido...'}
        </Text>
      </View>
    );
  };

  // Función para cambiar categoría y limpiar búsqueda.
  // Todo lo que afecta a lo que se ve en pantalla se hace aquí mismo, en el
  // mismo gesto de tocar el botón (no en un useEffect aparte que se dispara
  // en un ciclo de render posterior) para que el cambio sea instantáneo:
  // el icono se resalta y el contenido de la categoría anterior desaparece
  // en el mismo instante, sin esperar a que responda ninguna API.
  const handleCategoryChange = useCallback((newCategory) => {
    const tapTime = Date.now();
    console.log(`⏱️ [TRACE] Toque en categoría ${newCategory} recibido (onPress ejecutándose)`);
    if (newCategory !== activeCategory) {
      lastCategoryTapRef.current = tapTime;
      // Actualizar la referencia inmediatamente (no esperar al useEffect
      // que la sincroniza) para que cualquier carga en curso de la
      // categoría anterior se descarte desde ya
      activeCategoryRef.current = newCategory;

      // Limpiar búsqueda cuando se cambia de categoría
      setSearchQuery('');
      setSearchResults([]);
      setIsSearching(false);

      // Limpiar el contenido de la categoría anterior ya, en el mismo
      // toque - el useEffect de carga se encarga de pedir los datos nuevos
      setContent([]);
      setCurrentPage(1);
      setTotalPages(1);
      setErrorMessage('');

      // Volver al principio de la lista - si no, la nueva categoría
      // aparece con el scroll en la posición donde se dejó la anterior
      flatListRef.current?.scrollToOffset({ offset: 0, animated: false });

      // Cambiar la categoría
      setActiveCategory(newCategory);
    }
  }, [activeCategory]);

  const CategoryButton = ({ icon, label, category }) => (
    <TouchableOpacity 
      style={styles.categoryButton}
      onPress={() => handleCategoryChange(category)}
    >
      <MaterialIcons 
        name={icon} 
        size={24} 
        color={activeCategory === category ? '#E50914' : 'white'} 
      />
      <Text 
        style={{
          color: activeCategory === category ? '#E50914' : 'white',
          fontSize: 12,
          marginTop: 5,
          fontWeight: activeCategory === category ? 'bold' : 'normal'
        }}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );

  const renderTVShowItem = (show) => {
    return (
      <View style={styles.itemContainer}>
        <Image source={{ uri: show.background_image }} style={styles.image} />
        <View style={styles.infoContainer}>
          <Text style={styles.title}>{show.name}</Text>
          <Text style={styles.rating}>
            {show.userRating || 'N/A'} ({show.vote_count || 0})
          </Text>
          <MaterialIcons 
            name={show.status === ITEM_STATUS.TV.WATCHING ? 'play-circle-filled' : 'check-circle'} 
            size={24} 
            color={show.status === ITEM_STATUS.TV.WATCHED ? '#4CAF50' : '#2196F3'} 
          />
          {show.status === ITEM_STATUS.TV.WATCHING && show.userRating ? (
            <View style={styles.userRatingBadge}>
              <MaterialIcons name="star" size={12} color="#FFD700" />
              <Text style={styles.userRatingText}>{show.userRating}</Text>
            </View>
          ) : null}
        </View>
      </View>
    );
  };

  // Renderizar los filtros de género
  const renderMusicGenreFilters = () => {
    if (activeCategory !== CATEGORIES.MUSIC) return null;

    // Mapeo de géneros a iconos representativos - versión original correcta
    const getGenreIcon = (genreName) => {
      const genreLower = genreName.toLowerCase();
      
      // Iconos específicos para cada género basados en la imagen original
      if (genreLower.includes('rock')) return 'music-video';
      if (genreLower.includes('pop')) return 'radio';
      if (genreLower.includes('hip') || genreLower.includes('rap')) return 'mic';
      if (genreLower.includes('jazz')) return 'music-note';
      if (genreLower.includes('clásic') || genreLower.includes('classic')) return 'piano';
      if (genreLower.includes('electr')) return 'speaker';
      if (genreLower.includes('latin') || genreLower.includes('salsa')) return 'water-drop';
      if (genreLower.includes('reggae') || genreLower.includes('reggaeton')) return 'music-note';
      if (genreLower.includes('metal')) return 'volume-up';
      if (genreLower.includes('indie') || genreLower.includes('alternativ')) return 'album';
      if (genreLower.includes('folk') || genreLower.includes('country')) return 'music-note';
      if (genreLower.includes('blues')) return 'music-note';
      if (genreLower.includes('r&b') || genreLower.includes('soul')) return 'music-note';
      
      return 'music-note';
    };

    const handleGenreFilter = async (genreId) => {
      // Si ya está seleccionado, no hacemos nada
      if (activeMusicGenre === genreId) {
        return;
      }
      
      // PASO 1: Limpiar contenido y mostrar loading inmediatamente
      setContent([]);
      setIsLoading(true);
      
      try {
        // PASO 2: Actualizar el género activo
        setActiveMusicGenre(genreId);
        setCurrentPage(1);
        setTotalPages(1);
        
        // PASO 3: Cargar el nuevo contenido directamente
        console.log(`Cargando música con género: ${genreId || 'todos'}`);
        const musicData = await getMusic(genreId);
        
        if (musicData && musicData.results) {
          console.log(`Música cargada: ${musicData.results.length} elementos`);
          setContent(musicData.results);
        } else {
          console.log("No se encontraron resultados de música");
          setContent([]);
        }
      } catch (error) {
        console.error("Error cargando música:", error);
        setErrorMessage('Error al cargar música. Inténtalo de nuevo.');
        setContent([]);
      } finally {
        // PASO 4: Ocultar indicador de carga
        setIsLoading(false);
      }
    };

    return (
      <View style={styles.musicGenresContainer}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <TouchableOpacity
            style={[
              styles.musicGenreButton,
              activeMusicGenre === null && styles.musicGenreButtonActive
            ]}
            onPress={() => handleGenreFilter(null)}
          >
            <MaterialIcons 
              name="apps" 
              size={24} 
              color={activeMusicGenre === null ? "#E50914" : "#fff"} 
            />
            <Text style={styles.musicGenreText}>Todos</Text>
          </TouchableOpacity>
          
          {musicGenres.map(genre => (
            <TouchableOpacity
              key={genre.id}
              style={[
                styles.musicGenreButton,
                activeMusicGenre === genre.id && styles.musicGenreButtonActive
              ]}
              onPress={() => handleGenreFilter(genre.id)}
            >
              <MaterialIcons 
                name={getGenreIcon(genre.name)} 
                size={24} 
                color={activeMusicGenre === genre.id ? "#E50914" : "#fff"} 
              />
              <Text style={[
                styles.musicGenreText,
                activeMusicGenre === genre.id && styles.musicGenreTextActive
              ]}>
                {genre.name}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
    );
  };

  const toggleCategory = (category) => {
    setSelectedCategories(prev => {
      // Contar cuántas categorías están seleccionadas
      const selectedCount = Object.values(prev).filter(Boolean).length;
      
      // Si la categoría está seleccionada y es la única, no permitir deseleccionarla
      if (prev[category] && selectedCount === 1) {
        return prev;
      }
      
      // Si es la categoría favorita, no permitir deseleccionarla
      if (category === favoriteCategory && prev[category]) {
        return prev;
      }
      
      // Crear el nuevo estado con la categoría toggled
      const newSelectedCategories = {
        ...prev,
        [category]: !prev[category]
      };
      
      // Si estamos deseleccionando la categoría activa, necesitamos cambiar a otra
      if (category === activeCategory && prev[category]) {
        // Encontrar la primera categoría que sigue seleccionada
        const nextCategory = Object.keys(newSelectedCategories).find(key => 
          newSelectedCategories[key] && key !== category
        );
        
        // Cambiar a esa categoría
        if (nextCategory) {
          handleCategoryChange(nextCategory);
          
          // Mostrar mensaje de cambio de categoría
          let categoryName = '';
          switch(nextCategory) {
            case CATEGORIES.GAMES: categoryName = 'Juegos'; break;
            case CATEGORIES.MOVIES: categoryName = 'Películas'; break;
            case CATEGORIES.TV: categoryName = 'TV'; break;
            case CATEGORIES.BOOKS: categoryName = 'Libros'; break;
            case CATEGORIES.MUSIC: categoryName = 'Música'; break;
          }
          
          setCategoryChangeMessage(`Cambiado a ${categoryName}`);
          
          // Ocultar el mensaje después de 2 segundos
          setTimeout(() => {
            setCategoryChangeMessage('');
          }, 2000);
        }
      }
      
      // Guardar el estado de las categorías en Firebase usando storageService
      const categoriesArray = Object.keys(newSelectedCategories)
        .filter(key => newSelectedCategories[key])
        .map(key => key);
        
      getUserPreferences().then(currentPreferences => {
        saveUserPreferences({
          ...currentPreferences,
          favoriteCategories: categoriesArray
        }).catch(error => console.error('Error guardando categorías seleccionadas:', error));
        
        // También guardar el objeto completo en AsyncStorage
      AsyncStorage.setItem('selectedCategories', JSON.stringify(newSelectedCategories))
          .catch(error => console.error('Error guardando selectedCategories en AsyncStorage:', error));
        
        // Log para depuración
        console.log('[TOGGLE_CATEGORY] Guardando selectedCategories en AsyncStorage:', 
          JSON.stringify(newSelectedCategories));
        console.log('[TOGGLE_CATEGORY] Guardando favoriteCategories en Firebase:', 
          JSON.stringify(categoriesArray));
      }).catch(error => {
        console.error('Error obteniendo preferencias actuales:', error);
      });
      
      return newSelectedCategories;
    });
  };

  const setFavorite = (category) => {
    // Identificar el usuario actual para debug
    const currentUser = auth.currentUser;
    const userID = currentUser ? currentUser.uid : 'no-user';
    
    // Si ya es la favorita, quitarla como favorita
    if (favoriteCategory === category) {
      console.log(`[HOME-FAV] Quitando categoría favorita para ${userID}:`, category);
      setFavoriteCategory(null);
      
      // Actualizar en Firebase - hacerlo de manera inmediata
      (async () => {
        try {
          const currentPreferences = await getUserPreferences();
          const updatedPreferences = {
            ...currentPreferences,
            mainCategory: null
          };
          console.log(`[HOME-FAV] Guardando preferencias sin favorita para ${userID}:`, 
            JSON.stringify(updatedPreferences));
          
          // Guardar directamente
          const saveSuccess = await saveUserPreferences(updatedPreferences);
          console.log(`[HOME-FAV] Resultado guardado sin favorita para ${userID}:`, saveSuccess);
          
          // Verificar que se guardó correctamente
          const verifyPrefs = await getUserPreferences();
          console.log(`[HOME-FAV] Verificación tras guardar sin favorita para ${userID}:`, 
            JSON.stringify(verifyPrefs));
            
          // Verificación específica de mainCategory
          console.log(`[HOME-FAV] Valor mainCategory verificado para ${userID}:`, 
            verifyPrefs.mainCategory);
        } catch (error) {
          console.error(`[HOME-FAV] Error quitando categoría favorita para ${userID}:`, error);
        }
      })();
      
      return;
    }
    
    // Establecer como favorita
    console.log(`[HOME-FAV] Estableciendo categoría favorita para ${userID}:`, category);
    setFavoriteCategory(category);
    
    // Establecer como categoría activa inmediatamente
    setActiveCategory(category);
    
    // Asegurarse de que la categoría favorita esté seleccionada
    if (!selectedCategories[category]) {
      setSelectedCategories(prev => {
        const newSelectedCategories = {
          ...prev,
          [category]: true
        };
        
        // Guardar el estado actualizado en Firebase - hacerlo de manera inmediata
        (async () => {
          try {
            const currentPreferences = await getUserPreferences();
            const categoriesArray = Object.keys(newSelectedCategories)
              .filter(key => newSelectedCategories[key])
              .map(key => key);
              
            const updatedPreferences = {
              ...currentPreferences,
              favoriteCategories: categoriesArray
            };
            console.log(`[HOME-FAV] Guardando categorías actualizadas para ${userID}:`, 
              JSON.stringify(updatedPreferences));
            
            // Guardar directamente
            const saveSuccess = await saveUserPreferences(updatedPreferences);
            console.log(`[HOME-FAV] Resultado guardado categorías para ${userID}:`, saveSuccess);
            
            // Guardar también en AsyncStorage
            await AsyncStorage.setItem('selectedCategories', JSON.stringify(newSelectedCategories));
            console.log(`[HOME-FAV] Guardando selectedCategories en AsyncStorage:`, 
              JSON.stringify(newSelectedCategories));
            
            // Verificar que se guardó correctamente
            const verifyPrefs = await getUserPreferences();
            console.log(`[HOME-FAV] Verificación tras guardar categorías para ${userID}:`, 
              JSON.stringify(verifyPrefs));
          } catch (error) {
            console.error(`[HOME-FAV] Error guardando categorías seleccionadas para ${userID}:`, error);
          }
        })();
        
        return newSelectedCategories;
      });
    }
    
    // Guardar la categoría favorita en Firebase - hacerlo de manera inmediata
    (async () => {
      try {
        const currentPreferences = await getUserPreferences();
        const updatedPreferences = {
          ...currentPreferences,
          mainCategory: category
        };
        console.log(`[HOME-FAV] Guardando preferencias con favorita para ${userID}:`, 
          JSON.stringify(updatedPreferences));
        
        // Guardar directamente
        const saveSuccess = await saveUserPreferences(updatedPreferences);
        console.log(`[HOME-FAV] Resultado guardado favorita para ${userID}:`, saveSuccess);
        
        // Verificar que se guardó correctamente
        const verifyPrefs = await getUserPreferences();
        console.log(`[HOME-FAV] Verificación tras guardar favorita para ${userID}:`, 
          JSON.stringify(verifyPrefs));
          
        // Verificación específica de mainCategory
        console.log(`[HOME-FAV] Valor mainCategory verificado para ${userID}:`, 
          verifyPrefs.mainCategory);
      } catch (error) {
        console.error(`[HOME-FAV] Error guardando categoría favorita para ${userID}:`, error);
      }
    })();
    
    // Mostrar mensaje de confirmación
    let categoryName = '';
    switch(category) {
      case CATEGORIES.GAMES: categoryName = 'Juegos'; break;
      case CATEGORIES.MOVIES: categoryName = 'Películas'; break;
      case CATEGORIES.TV: categoryName = 'TV'; break;
      case CATEGORIES.BOOKS: categoryName = 'Libros'; break;
      case CATEGORIES.MUSIC: categoryName = 'Música'; break;
    }
    
    setCategoryChangeMessage(`${categoryName} establecida como favorita`);
    
    // Ocultar el mensaje después de 2 segundos
    setTimeout(() => {
      setCategoryChangeMessage('');
    }, 2000);
  };

  // Función para borrar todas las listas
  const handleClearStorage = async () => {
    Alert.alert(
      'Confirmar borrado',
      '¿Estás seguro que quieres borrar TODOS los datos de usuarios en Firebase? Esta acción eliminará los contadores globales y no se puede deshacer.',
      [
        {
          text: 'Cancelar',
          style: 'cancel',
        },
        {
          text: 'Borrar Todo',
          style: 'destructive',
          onPress: async () => {
            try {
              // Mostrar indicador de carga
              setIsLoading(true);
              
              // Limpiar datos locales y todos los datos en Firestore
              const { deleteAllFirestoreData } = require('../services/storageService');
              const success = await deleteAllFirestoreData();
              
              setIsLoading(false);
              
              if (success) {
                // Esperar un poco para que se completen las operaciones asíncronas
                setTimeout(() => {
                  // Recargar contenido
                  loadContent(1, false);
                  // Mostrar mensaje de éxito
                  Alert.alert('Éxito', 'Todos los datos de usuarios han sido borrados de Firebase');
                }, 300);
              } else {
                Alert.alert('Error', 'No se pudieron borrar todos los datos. Verifica tu conexión a internet e inténtalo de nuevo.');
              }
            } catch (error) {
              setIsLoading(false);
              console.error('Error clearing storage:', error);
              Alert.alert('Error', 'No se pudieron borrar los datos');
            }
          },
        },
      ],
      { cancelable: true }
    );
  };

  // Funciones para manejar el modal de versión
  const handleDownloadUpdate = (downloadUrl) => {
    setShowVersionModal(false);
    // La función del modal se encarga de abrir el enlace
  };

  // "Más tarde": solo se oculta en esta sesión; se volverá a avisar al abrir la app
  const handleDismissUpdate = () => {
    setShowVersionModal(false);
  };

  // Funciones para el filtro de géneros
  const handleGenreFilterPress = () => {
    setTempSelectedGenres([...selectedGenres]);
    setTempHideCompleted(hideCompleted);
    setShowGenreModal(true);
  };

  const handleGenreToggle = (genreId) => {
    setTempSelectedGenres(prev => {
      if (prev.includes(genreId)) {
        return prev.filter(id => id !== genreId);
      } else {
        return [...prev, genreId];
      }
    });
  };

  const handleHideCompletedToggle = () => {
    setTempHideCompleted(prev => !prev);
  };

  const handleApplyGenreFilters = async () => {
    console.log('🎯 APLICANDO FILTROS:');
    console.log('Géneros temporales seleccionados:', tempSelectedGenres);
    console.log('Ocultar completados:', tempHideCompleted);
    
    // Cerrar modal primero para mejor UX
    setShowGenreModal(false);
    
    // Mostrar loading inmediatamente
    setIsLoading(true);
    setContent([]);
    setCurrentPage(1);
    setErrorMessage('');
    
    // Aplicar filtros
    setSelectedGenres([...tempSelectedGenres]);
    setHideCompleted(tempHideCompleted);
    
    // Guardar filtros localmente
    const filtersToSave = {
      selectedGenres: tempSelectedGenres,
      sortBy: sortBy,
      hideCompleted: tempHideCompleted
    };
    saveFilters(filtersToSave);
    
    console.log('Limpiando contenido y recargando...');
    
    // Pequeña pausa para asegurar que el estado se actualiza
    await new Promise(resolve => setTimeout(resolve, 100));
    
    try {
      // Usar tempSelectedGenres y tempHideCompleted directamente ya que los setState son asíncronos
      const hasSpecificGenreFilter = tempSelectedGenres.length > 0 && tempSelectedGenres.length < 20;
      if (hasSpecificGenreFilter && [CATEGORIES.MOVIES, CATEGORIES.TV].includes(activeCategory)) {
        await loadContentWithGenres(1, tempSelectedGenres, false, tempHideCompleted);
      } else {
        await loadContent(1, false, tempHideCompleted);
      }
    } catch (error) {
      console.error('Error aplicando filtros:', error);
      setErrorMessage('Error aplicando filtros. Inténtalo de nuevo.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleClearGenreFilters = () => {
    // Restablecer todos los filtros a valores por defecto
    setTempSelectedGenres([]);
    setTempHideCompleted(false);
    // También actualizar el sortBy temporalmente para mostrarlo en el modal
    handleSortChange('popularity');
  };

  const closeGenreModal = () => {
    setShowGenreModal(false);
    setTempSelectedGenres([...selectedGenres]); // Restaurar selección original
    setTempHideCompleted(hideCompleted); // Restaurar estado original
  };

  // Función para cambiar ordenación
  const handleSortChange = async (newSortBy) => {
    console.log('🔄 Cambiando ordenación a:', newSortBy);
    setSortBy(newSortBy);
    
    // Guardar filtros con la nueva ordenación
    const filtersToSave = {
      selectedGenres: selectedGenres,
      sortBy: newSortBy,
      hideCompleted: hideCompleted
    };
    saveFilters(filtersToSave);
    
    // Si estamos en el modal, no recargar inmediatamente
    // La recarga se hará cuando se apliquen los filtros
    if (showGenreModal) {
      return;
    }
    
    // Siempre recargar contenido desde la API con el nuevo criterio
    // porque 'popularity' y 'rating' requieren endpoints diferentes
    console.log('Limpiando contenido y recargando con nueva ordenación...');
    setIsLoading(true);
    setContent([]);
    setCurrentPage(1);
    setErrorMessage('');
    
    try {
    // Determinar si usar filtros de género específicos o carga normal
    const hasSpecificGenreFilter = selectedGenres.length > 0 && selectedGenres.length < 20;
    if (hasSpecificGenreFilter && [CATEGORIES.MOVIES, CATEGORIES.TV].includes(activeCategory)) {
      console.log('🔄 Recargando con filtros de género y nueva ordenación...');
        await loadContentWithGenres(1, selectedGenres);
    } else {
      console.log('🔄 Recargando contenido normal con nueva ordenación...');
        await loadContent(1);
      }
    } catch (error) {
      console.error('Error cambiando ordenación:', error);
      setErrorMessage('Error cambiando ordenación. Inténtalo de nuevo.');
    } finally {
      setIsLoading(false);
    }
  };

  // Función para convertir géneros seleccionados según la categoría actual
  const getGenresForCategory = (selectedGenreIds, category) => {
    const genreNames = selectedGenreIds.map(id => genreMapping[id]).filter(Boolean);
    let targetGenres = [];
    
    genreNames.forEach(genreName => {
      const unifiedGenre = unifiedGenreMapping[genreName];
      if (unifiedGenre) {
        if (category === CATEGORIES.MOVIES) {
          targetGenres.push(...unifiedGenre.movies);
        } else if (category === CATEGORIES.TV) {
          targetGenres.push(...unifiedGenre.tv);
        }
      }
    });
    
    // Eliminar duplicados
    return [...new Set(targetGenres)];
  };

  // Función de utilidad para eliminar duplicados
  const removeDuplicates = (contentArray) => {
    if (!contentArray || !Array.isArray(contentArray)) return [];
    
    const uniqueContent = contentArray.filter((item, index, self) => 
      index === self.findIndex(t => t.id === item.id)
    );
    
    const duplicatesRemoved = contentArray.length - uniqueContent.length;
    if (duplicatesRemoved > 0) {
      console.log(`🔍 Eliminados ${duplicatesRemoved} duplicados de ${contentArray.length} elementos`);
    }
    
    return uniqueContent;
  };

  // Función para ordenar contenido por criterio específico
  const sortContent = (contentArray, sortCriteria) => {
    if (!contentArray || !Array.isArray(contentArray)) return [];
    
    // Primero eliminar duplicados
    const uniqueContent = removeDuplicates(contentArray);
    const sortedContent = [...uniqueContent];
    
    switch (sortCriteria) {
      case 'rating':
        console.log(`⭐ Ordenando ${sortedContent.length} elementos por puntuación IMDB...`);
        return sortedContent.sort((a, b) => {
          const ratingA = a.rating || 0;
          const ratingB = b.rating || 0;
          return ratingB - ratingA; // Orden descendente
        });
      case 'popularity':
      default:
        console.log(`📈 Ordenando ${sortedContent.length} elementos por popularidad...`);
        // Por defecto ya viene ordenado por popularidad desde la API
        return sortedContent;
    }
  };

  // Función inteligente de refresh que respeta los filtros activos
  const handleRefresh = () => {
    setCurrentPage(1);
    setContent([]);
    setErrorMessage('');
    refreshCounts();

    // Verificar si hay filtros de género específicos activos
    const hasSpecificGenreFilter = selectedGenres.length > 0 && selectedGenres.length < 20;
    
    if (hasSpecificGenreFilter && [CATEGORIES.MOVIES, CATEGORIES.TV].includes(activeCategory)) {
      loadContentWithGenres(1, selectedGenres, false, hideCompleted);
    } else {
      loadContent(1, false, hideCompleted);
    }
  };

  // Referencia estable para que FlatList no recree las tarjetas en cada render
  // del Home (p.ej. al escribir en el buscador)
  const renderCategoryCard = useCallback((category, item) => {
    switch (category) {
      case CATEGORIES.GAMES:
        return <GameCard item={item} onPress={() => navigateToDetails(navigation, item, CATEGORIES.GAMES)} />;
      case CATEGORIES.MOVIES:
        return <MovieCard item={item} onPress={() => navigateToDetails(navigation, item, CATEGORIES.MOVIES)} />;
      case CATEGORIES.TV:
        return <TVCard item={item} onPress={() => navigateToDetails(navigation, item, CATEGORIES.TV)} />;
      case CATEGORIES.BOOKS:
        return <BookCard item={item} onPress={() => navigateToDetails(navigation, item, CATEGORIES.BOOKS)} />;
      case CATEGORIES.MUSIC:
        return <MusicCard
          item={item}
          activeCategory={category}
          onPress={() => navigateToDetails(navigation, item, CATEGORIES.MUSIC)}
        />;
      default:
        return null;
    }
  }, [navigation]);

  const renderGridItem = useCallback(({ item }) => {
    // En búsqueda, cada resultado trae su propia categoría (puede haber
    // películas, series, juegos... mezclados), así que se decide tarjeta
    // por tarjeta en vez de usar la categoría activa del Home.
    if (searchQuery.trim() && item._searchCategory) {
      // La insignia de categoría solo aporta información en Películas/TV,
      // que es donde de verdad se pueden mezclar resultados de ambas. En
      // Juegos, Libros o Música la búsqueda ya está limitada a esa única
      // categoría, así que mostrarla ahí sería ruido redundante.
      const showCategoryBadge = activeCategory === CATEGORIES.MOVIES || activeCategory === CATEGORIES.TV;
      return (
        <View style={styles.searchResultWrapper}>
          {renderCategoryCard(item._searchCategory, item)}
          {showCategoryBadge && (
            <View style={styles.searchCategoryBadge} pointerEvents="none">
              <MaterialIcons
                name={SEARCH_CATEGORY_ICONS[item._searchCategory]}
                size={12}
                color="white"
              />
              <Text style={styles.searchCategoryBadgeText}>
                {t(`categories.${item._searchCategory.toLowerCase()}`)}
              </Text>
            </View>
          )}
        </View>
      );
    }
    return renderCategoryCard(activeCategory, item);
  }, [activeCategory, searchQuery, renderCategoryCard, t]);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar
        barStyle="light-content"
        backgroundColor="#000000"
        translucent={false}
        animated={true}
      />
      <StartupTimingOverlay />
      {!categoriesLoaded ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#E50914" />
          <Text style={styles.loadingText}>{t('common.loadingConfig')}</Text>
        </View>
      ) : (
        <>
          {/* Drawer Menu */}
          <Modal
            visible={isDrawerOpen}
            transparent={true}
            animationType="none"
            onRequestClose={closeDrawer}
          >
            <TouchableOpacity 
              style={styles.drawerOverlay} 
              activeOpacity={1} 
              onPress={closeDrawer}
            >
              <Animated.View 
                style={[
                  styles.drawer,
                  {
                    transform: [{translateX: drawerAnimation}]
                  }
                ]}
              >
                <View style={styles.drawerHeader}>
                  <View style={styles.userInfo}>
                    {currentUser && currentUser.photoURL ? (
                      <Image 
                        source={{ uri: currentUser.photoURL }} 
                        style={styles.userAvatar} 
                      />
                    ) : (
                      <View style={styles.userAvatar}>
                        <MaterialIcons name="person" size={40} color="#fff" />
                      </View>
                    )}
                    <Text style={styles.userName}>{isGuestUser ? t('auth.guestLogin') : (currentUser?.displayName || 'Usuario')}</Text>
                    <Text style={isGuestUser ? styles.guestWarningText : styles.userEmail}>
                      {isGuestUser ? t('auth.guestModeWarning') : (currentUser?.email || t('auth.loading') || 'Loading...')}
                    </Text>
                    {isGuestUser && (
                      <View style={styles.guestButtonsContainer}>
                        <TouchableOpacity 
                          style={styles.createAccountButton}
                          onPress={() => navigation.navigate('Register', { isLinkingAnonymous: true })}
                        >
                          <Text style={styles.createAccountText}>{t('auth.createAccount')}</Text>
                        </TouchableOpacity>
                        
                        <TouchableOpacity 
                          style={styles.loginButton}
                          onPress={() => navigation.navigate('Login')}
                        >
                          <Text style={styles.loginButtonText}>{t('auth.login')}</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                </View>
                <ScrollView style={styles.drawerContent}>
                  <View style={styles.drawerSection}>
                    <Text style={styles.drawerSectionTitle}>{t('categories.title')}</Text>
                    <TouchableOpacity 
                      style={styles.drawerCategoryItem} 
                      onPress={() => toggleCategory(CATEGORIES.GAMES)}
                    >
                      <MaterialIcons 
                        name={selectedCategories[CATEGORIES.GAMES] ? "check-box" : "check-box-outline-blank"} 
                        size={24} 
                        color={selectedCategories[CATEGORIES.GAMES] ? "#E50914" : "#666"} 
                      />
                      <MaterialIcons name="videogame-asset" size={24} color="#fff" style={styles.categoryIcon} />
                      <Text style={styles.drawerItemText}>{t('categories.games')}</Text>
                      <TouchableOpacity 
                        style={styles.favoriteButton}
                        onPress={() => setFavorite(CATEGORIES.GAMES)}
                      >
                        <MaterialIcons 
                          name={favoriteCategory === CATEGORIES.GAMES ? "star" : "star-border"} 
                          size={24} 
                          color={favoriteCategory === CATEGORIES.GAMES ? "#FFD700" : "#666"} 
                        />
                      </TouchableOpacity>
                    </TouchableOpacity>

                    <TouchableOpacity 
                      style={styles.drawerCategoryItem} 
                      onPress={() => toggleCategory(CATEGORIES.MOVIES)}
                    >
                      <MaterialIcons 
                        name={selectedCategories[CATEGORIES.MOVIES] ? "check-box" : "check-box-outline-blank"} 
                        size={24} 
                        color={selectedCategories[CATEGORIES.MOVIES] ? "#E50914" : "#666"} 
                      />
                      <MaterialIcons name="movie" size={24} color="#fff" style={styles.categoryIcon} />
                      <Text style={styles.drawerItemText}>{t('categories.movies')}</Text>
                      <TouchableOpacity 
                        style={styles.favoriteButton}
                        onPress={() => setFavorite(CATEGORIES.MOVIES)}
                      >
                        <MaterialIcons 
                          name={favoriteCategory === CATEGORIES.MOVIES ? "star" : "star-border"} 
                          size={24} 
                          color={favoriteCategory === CATEGORIES.MOVIES ? "#FFD700" : "#666"} 
                        />
                      </TouchableOpacity>
                    </TouchableOpacity>

                    <TouchableOpacity 
                      style={styles.drawerCategoryItem} 
                      onPress={() => toggleCategory(CATEGORIES.TV)}
                    >
                      <MaterialIcons 
                        name={selectedCategories[CATEGORIES.TV] ? "check-box" : "check-box-outline-blank"} 
                        size={24} 
                        color={selectedCategories[CATEGORIES.TV] ? "#E50914" : "#666"} 
                      />
                      <MaterialIcons name="tv" size={24} color="#fff" style={styles.categoryIcon} />
                      <Text style={styles.drawerItemText}>{t('categories.tv')}</Text>
                      <TouchableOpacity 
                        style={styles.favoriteButton}
                        onPress={() => setFavorite(CATEGORIES.TV)}
                      >
                        <MaterialIcons 
                          name={favoriteCategory === CATEGORIES.TV ? "star" : "star-border"} 
                          size={24} 
                          color={favoriteCategory === CATEGORIES.TV ? "#FFD700" : "#666"} 
                        />
                      </TouchableOpacity>
                    </TouchableOpacity>

                    <TouchableOpacity 
                      style={styles.drawerCategoryItem} 
                      onPress={() => toggleCategory(CATEGORIES.BOOKS)}
                    >
                      <MaterialIcons 
                        name={selectedCategories[CATEGORIES.BOOKS] ? "check-box" : "check-box-outline-blank"} 
                        size={24} 
                        color={selectedCategories[CATEGORIES.BOOKS] ? "#E50914" : "#666"} 
                      />
                      <MaterialIcons name="menu-book" size={24} color="#fff" style={styles.categoryIcon} />
                      <Text style={styles.drawerItemText}>{t('categories.books')}</Text>
                      <TouchableOpacity 
                        style={styles.favoriteButton}
                        onPress={() => setFavorite(CATEGORIES.BOOKS)}
                      >
                        <MaterialIcons 
                          name={favoriteCategory === CATEGORIES.BOOKS ? "star" : "star-border"} 
                          size={24} 
                          color={favoriteCategory === CATEGORIES.BOOKS ? "#FFD700" : "#666"} 
                        />
                      </TouchableOpacity>
                    </TouchableOpacity>

                    <TouchableOpacity 
                      style={styles.drawerCategoryItem} 
                      onPress={() => toggleCategory(CATEGORIES.MUSIC)}
                    >
                      <MaterialIcons 
                        name={selectedCategories[CATEGORIES.MUSIC] ? "check-box" : "check-box-outline-blank"} 
                        size={24} 
                        color={selectedCategories[CATEGORIES.MUSIC] ? "#E50914" : "#666"} 
                      />
                      <MaterialIcons name="music-note" size={24} color="#fff" style={styles.categoryIcon} />
                      <Text style={styles.drawerItemText}>{t('categories.music')}</Text>
                      <TouchableOpacity 
                        style={styles.favoriteButton}
                        onPress={() => setFavorite(CATEGORIES.MUSIC)}
                      >
                        <MaterialIcons 
                          name={favoriteCategory === CATEGORIES.MUSIC ? "star" : "star-border"} 
                          size={24} 
                          color={favoriteCategory === CATEGORIES.MUSIC ? "#FFD700" : "#666"} 
                        />
                      </TouchableOpacity>
                    </TouchableOpacity>
                  </View>

                  {/* Sección de Cuenta */}
                  <View style={styles.drawerSection}>
                    <Text style={styles.drawerSectionTitle}>{t('profile.account')}</Text>
                    
                    {/* Selector de idioma */}
                    <LanguageSelector style={styles.languageSelector} />
                    
                    {/* Botón para cerrar sesión - Solo para usuarios no invitados */}
                    {!isGuestUser && (
                      <TouchableOpacity 
                        style={styles.drawerCategoryItem}
                        onPress={handleLogout}
                        disabled={logoutLoading}
                      >
                        {logoutLoading ? (
                          <ActivityIndicator size="small" color="#E50914" style={{marginRight: 10}} />
                        ) : (
                          <MaterialIcons name="logout" size={24} color="#E50914" style={styles.categoryIcon} />
                        )}
                        <Text style={[styles.drawerItemText, {color: '#E50914'}]}>{t('auth.logout')}</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* Versión de la aplicación */}
                  <View style={styles.versionContainer}>
                    <Text style={styles.versionText}>{getVersionString()}</Text>
                  </View>
                </ScrollView>
              </Animated.View>
            </TouchableOpacity>
          </Modal>

          {/* Mensaje de cambio de categoría */}
          {categoryChangeMessage ? (
            <View style={styles.categoryChangeMessage}>
              <Text style={styles.categoryChangeText}>{categoryChangeMessage}</Text>
            </View>
          ) : null}

          <View style={styles.header}>
            <TouchableOpacity 
              style={styles.menuButton}
              onPress={toggleDrawer}
            >
              <MaterialIcons name="person" size={24} color="#fff" />
            </TouchableOpacity>

            <View style={styles.searchContainer}>
              <MaterialIcons name="search" size={24} color="#888" />
              <TextInput
                ref={searchInputRef}
                style={styles.searchInput}
                placeholder={t('search.placeholder')}
                placeholderTextColor="#888"
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity
                  style={styles.clearSearchButton}
                  onPress={() => {
                    setSearchQuery('');
                    searchInputRef.current?.blur();
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialIcons name="close" size={20} color="#888" />
                </TouchableOpacity>
              )}
            </View>

                <TouchableOpacity 
              style={styles.menuButton}
              onPress={() => {
                // Mapear la categoría activa a su tipo correspondiente para MyListsScreen
                const typeMap = {
                  [CATEGORIES.GAMES]: 'game',
                  [CATEGORIES.MOVIES]: 'movie',
                  [CATEGORIES.TV]: 'tv',
                  [CATEGORIES.BOOKS]: 'book',
                  [CATEGORIES.MUSIC]: 'music'
                };
                
                // Navegar a Lists como pantalla independiente usando push
                        console.log('HomeScreen - Navegando a Lists con params:', {
      initialType: typeMap[activeCategory],
      initialStatus: 'all'
    });
    navigation.navigate('Lists', {
      initialType: typeMap[activeCategory],
      initialStatus: 'all' // Por defecto, mostrar "Todos"
    });
              }}
            >
              <BookmarkStackIcon size={24} color="#fff" />
                </TouchableOpacity>

            <TouchableOpacity 
              style={styles.menuButton}
              onPress={() => {
                navigation.navigate('Social');
              }}
            >
              <MaterialIcons name="people" size={24} color="#fff" />
            </TouchableOpacity>
          </View>

          <PlatformFilter 
            activeCategory={activeCategory} 
            activePlatform={activePlatform} 
            setActivePlatform={setActivePlatform}
            onGenreFilterPress={handleGenreFilterPress}
            selectedGenres={selectedGenres}
            sortBy={sortBy}
              hideCompleted={hideCompleted}
          />



          {renderMusicGenreFilters()}

          <FlatList
            ref={flatListRef}
            contentContainerStyle={[
              styles.gridContainer,
              content.length === 0 && { flex: 1, justifyContent: 'center' }
            ]}
            data={searchQuery ? searchResults : content}
            keyExtractor={(item, index) => `${item.id || index}-${index}`}
            numColumns={2}
            renderItem={renderGridItem}
            ListEmptyComponent={
              isLoading ? (
                <View style={styles.loadingContainer}>
                  <Text style={styles.loadingText}>{t('common.loadingContent')}</Text>
                </View>
              ) : errorMessage ? (
                <View style={styles.errorContainer}>
                  <MaterialIcons name="error-outline" size={48} color="#E50914" />
                  <Text style={styles.errorText}>{errorMessage}</Text>
                  <TouchableOpacity 
                    style={styles.retryButton}
                    onPress={() => loadContent()}
                  >
                    <Text style={styles.retryButtonText}>{t('common.retry')}</Text>
                  </TouchableOpacity>
                </View>
              ) : searchQuery && !isSearching && searchResults.length === 0 ? (
                <View style={styles.noResultsContainer}>
                  <Text style={styles.noResultsText}>{t('search.noResults').replace('{{query}}', searchQuery)}</Text>
                </View>
              ) : null
            }
            onEndReached={handleLoadMore}
            onEndReachedThreshold={0.2}
            ListFooterComponent={renderFooter}
            initialNumToRender={6}
            maxToRenderPerBatch={6}
            windowSize={5}
            removeClippedSubviews={true}
            updateCellsBatchingPeriod={50}
            extraData={[isLoadingMore, currentPage, totalPages]}
            onRefresh={handleRefresh}
            refreshing={isLoading}
            refreshControl={
              <RefreshControl
                refreshing={isLoading}
                onRefresh={handleRefresh}
                colors={['#FF6B6B']}
                tintColor="#FF6B6B"
              />
            }
          />

          {/* Categorías en la parte inferior - exactamente igual que en MyListsScreen */}
          <View style={{
            position: 'absolute',
            bottom: insets.bottom,
            left: 0,
            right: 0,
            backgroundColor: '#000000',
            borderTopWidth: 1,
            borderTopColor: '#333',
            height: 65,
            paddingBottom: 15,
          }}>
            <View style={{
              flexDirection: 'row',
              justifyContent: 'space-evenly',
              paddingTop: 7,
              paddingHorizontal: 20,
              height: '100%',
            }}>
              {selectedCategories[CATEGORIES.GAMES] && (
                <TouchableOpacity 
                  style={{
                    alignItems: 'center',
                    flex: 1,
                    justifyContent: 'flex-start',
                    paddingTop: 0,
                  }}
                  onPress={() => handleCategoryChange(CATEGORIES.GAMES)}
                >
                  <MaterialIcons 
                    name="videogame-asset" 
                    size={24} 
                    color={activeCategory === CATEGORIES.GAMES ? '#E50914' : 'white'} 
                  />
                  <Text style={{
                    color: activeCategory === CATEGORIES.GAMES ? '#E50914' : 'white',
                    fontSize: 12,
                    marginTop: 5,
                    fontWeight: activeCategory === CATEGORIES.GAMES ? 'bold' : 'normal'
                  }}>
                    {t('categories.games')}
                  </Text>
                </TouchableOpacity>
              )}
              {selectedCategories[CATEGORIES.MOVIES] && (
                <TouchableOpacity 
                  style={{
                    alignItems: 'center',
                    flex: 1,
                    justifyContent: 'flex-start',
                    paddingTop: 0,
                  }}
                  onPress={() => handleCategoryChange(CATEGORIES.MOVIES)}
                >
                  <MaterialIcons 
                    name="movie" 
                    size={24} 
                    color={activeCategory === CATEGORIES.MOVIES ? '#E50914' : 'white'} 
                  />
                  <Text style={{
                    color: activeCategory === CATEGORIES.MOVIES ? '#E50914' : 'white',
                    fontSize: 12,
                    marginTop: 5,
                    fontWeight: activeCategory === CATEGORIES.MOVIES ? 'bold' : 'normal'
                  }}>
                    {t('categories.movies')}
                  </Text>
                </TouchableOpacity>
              )}
              {selectedCategories[CATEGORIES.TV] && (
                <TouchableOpacity 
                  style={{
                    alignItems: 'center',
                    flex: 1,
                    justifyContent: 'flex-start',
                    paddingTop: 0,
                  }}
                  onPress={() => handleCategoryChange(CATEGORIES.TV)}
                >
                  <MaterialIcons 
                    name="tv" 
                    size={24} 
                    color={activeCategory === CATEGORIES.TV ? '#E50914' : 'white'} 
                  />
                  <Text style={{
                    color: activeCategory === CATEGORIES.TV ? '#E50914' : 'white',
                    fontSize: 12,
                    marginTop: 5,
                    fontWeight: activeCategory === CATEGORIES.TV ? 'bold' : 'normal'
                  }}>
                    {t('categories.tv')}
                  </Text>
                </TouchableOpacity>
              )}
              {selectedCategories[CATEGORIES.BOOKS] && (
                <TouchableOpacity 
                  style={{
                    alignItems: 'center',
                    flex: 1,
                    justifyContent: 'flex-start',
                    paddingTop: 0,
                  }}
                  onPress={() => handleCategoryChange(CATEGORIES.BOOKS)}
                >
                  <MaterialIcons 
                    name="menu-book" 
                    size={24} 
                    color={activeCategory === CATEGORIES.BOOKS ? '#E50914' : 'white'} 
                  />
                  <Text style={{
                    color: activeCategory === CATEGORIES.BOOKS ? '#E50914' : 'white',
                    fontSize: 12,
                    marginTop: 5,
                    fontWeight: activeCategory === CATEGORIES.BOOKS ? 'bold' : 'normal'
                  }}>
                    {t('categories.books')}
                  </Text>
                </TouchableOpacity>
              )}
              {selectedCategories[CATEGORIES.MUSIC] && (
                <TouchableOpacity 
                  style={{
                    alignItems: 'center',
                    flex: 1,
                    justifyContent: 'flex-start',
                    paddingTop: 0,
                  }}
                  onPress={() => handleCategoryChange(CATEGORIES.MUSIC)}
                >
                  <MaterialIcons 
                    name="music-note" 
                    size={24} 
                    color={activeCategory === CATEGORIES.MUSIC ? '#E50914' : 'white'} 
                  />
                  <Text style={{
                    color: activeCategory === CATEGORIES.MUSIC ? '#E50914' : 'white',
                    fontSize: 12,
                    marginTop: 5,
                    fontWeight: activeCategory === CATEGORIES.MUSIC ? 'bold' : 'normal'
                  }}>
                    {t('categories.music')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Modal de configuración inicial para nuevos usuarios */}
          <Modal
            visible={showOnboardingModal}
            animationType="fade"
            transparent={true}
            onRequestClose={() => {}}
          >
            <View style={[styles.modalOverlay, { zIndex: 9999 }]}>
              <View style={[styles.onboardingContainer, { zIndex: 10000 }]}>
                <Text style={styles.onboardingTitle}>{t('home.welcomeNewUser')}</Text>
                <Text style={styles.onboardingSubtitle}>{t('home.selectPreferences')}</Text>
                
                <View style={styles.categoriesRow}>
                  <TouchableOpacity 
                    style={[
                      styles.categoryButton,
                      newUserPreferences.favoriteCategories.includes('game') && styles.categoryButtonActive
                    ]}
                    onPress={() => handleOnboardingCategoryToggle('game')}
                    activeOpacity={0.7}
                  >
                    <MaterialIcons 
                      name="videogame-asset" 
                      size={28} 
                      color={newUserPreferences.favoriteCategories.includes('game') ? "#E50914" : "#666"} 
                    />
                    <Text style={[
                      styles.categoryText,
                      newUserPreferences.favoriteCategories.includes('game') && styles.categoryTextActive
                    ]}>{t('categories.games')}</Text>
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation();
                        handleOnboardingFavoriteSelect('game');
                      }}
                      style={styles.starButton}
                    >
                      <MaterialIcons 
                        name={newUserPreferences.mainCategory === 'game' ? "star" : "star-border"} 
                        size={20} 
                        color={newUserPreferences.mainCategory === 'game' ? "#FFD700" : "#666"} 
                      />
                    </TouchableOpacity>
                  </TouchableOpacity>

                  <TouchableOpacity 
                    style={[
                      styles.categoryButton,
                      newUserPreferences.favoriteCategories.includes('movie') && styles.categoryButtonActive
                    ]}
                    onPress={() => handleOnboardingCategoryToggle('movie')}
                    activeOpacity={0.7}
                  >
                    <MaterialIcons 
                      name="movie" 
                      size={28} 
                      color={newUserPreferences.favoriteCategories.includes('movie') ? "#E50914" : "#666"} 
                    />
                    <Text style={[
                      styles.categoryText,
                      newUserPreferences.favoriteCategories.includes('movie') && styles.categoryTextActive
                    ]}>{t('categories.movies')}</Text>
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation();
                        handleOnboardingFavoriteSelect('movie');
                      }}
                      style={styles.starButton}
                    >
                      <MaterialIcons 
                        name={newUserPreferences.mainCategory === 'movie' ? "star" : "star-border"} 
                        size={20} 
                        color={newUserPreferences.mainCategory === 'movie' ? "#FFD700" : "#666"} 
                      />
                    </TouchableOpacity>
                  </TouchableOpacity>

                  <TouchableOpacity 
                    style={[
                      styles.categoryButton,
                      newUserPreferences.favoriteCategories.includes('tv') && styles.categoryButtonActive
                    ]}
                    onPress={() => handleOnboardingCategoryToggle('tv')}
                    activeOpacity={0.7}
                  >
                    <MaterialIcons 
                      name="tv" 
                      size={28} 
                      color={newUserPreferences.favoriteCategories.includes('tv') ? "#E50914" : "#666"} 
                    />
                    <Text style={[
                      styles.categoryText,
                      newUserPreferences.favoriteCategories.includes('tv') && styles.categoryTextActive
                    ]}>TV</Text>
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation();
                        handleOnboardingFavoriteSelect('tv');
                      }}
                      style={styles.starButton}
                    >
                      <MaterialIcons 
                        name={newUserPreferences.mainCategory === 'tv' ? "star" : "star-border"} 
                        size={20} 
                        color={newUserPreferences.mainCategory === 'tv' ? "#FFD700" : "#666"} 
                      />
                    </TouchableOpacity>
                  </TouchableOpacity>

                  <TouchableOpacity 
                    style={[
                      styles.categoryButton,
                      newUserPreferences.favoriteCategories.includes('book') && styles.categoryButtonActive
                    ]}
                    onPress={() => handleOnboardingCategoryToggle('book')}
                    activeOpacity={0.7}
                  >
                    <MaterialIcons 
                      name="menu-book" 
                      size={28} 
                      color={newUserPreferences.favoriteCategories.includes('book') ? "#E50914" : "#666"} 
                    />
                    <Text style={[
                      styles.categoryText,
                      newUserPreferences.favoriteCategories.includes('book') && styles.categoryTextActive
                    ]}>{t('categories.books')}</Text>
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation();
                        handleOnboardingFavoriteSelect('book');
                      }}
                      style={styles.starButton}
                    >
                      <MaterialIcons 
                        name={newUserPreferences.mainCategory === 'book' ? "star" : "star-border"} 
                        size={20} 
                        color={newUserPreferences.mainCategory === 'book' ? "#FFD700" : "#666"} 
                      />
                    </TouchableOpacity>
                  </TouchableOpacity>

                  <TouchableOpacity 
                    style={[
                      styles.categoryButton,
                      newUserPreferences.favoriteCategories.includes('music') && styles.categoryButtonActive
                    ]}
                    onPress={() => handleOnboardingCategoryToggle('music')}
                    activeOpacity={0.7}
                  >
                    <MaterialIcons 
                      name="music-note" 
                      size={28} 
                      color={newUserPreferences.favoriteCategories.includes('music') ? "#E50914" : "#666"} 
                    />
                    <Text style={[
                      styles.categoryText,
                      newUserPreferences.favoriteCategories.includes('music') && styles.categoryTextActive
                    ]}>{t('categories.music')}</Text>
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation();
                        handleOnboardingFavoriteSelect('music');
                      }}
                      style={styles.starButton}
                    >
                      <MaterialIcons 
                        name={newUserPreferences.mainCategory === 'music' ? "star" : "star-border"} 
                        size={20} 
                        color={newUserPreferences.mainCategory === 'music' ? "#FFD700" : "#666"} 
                      />
                    </TouchableOpacity>
                  </TouchableOpacity>
                </View>
                
                <TouchableOpacity 
                  style={styles.saveButton}
                  onPress={saveOnboardingPreferences}
                >
                  <Text style={styles.saveButtonText}>{t('common.continue')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>



          {/* Modal de Notificación de Versión */}
          <VersionUpdateModal
            visible={showVersionModal}
            versionData={versionData}
            onDownload={handleDownloadUpdate}
            onDismiss={handleDismissUpdate}
          />

          {/* Modal de Filtro de Géneros */}
          <GenreFilterModal
            visible={showGenreModal}
            onClose={closeGenreModal}
            selectedGenres={tempSelectedGenres}
            onGenreToggle={handleGenreToggle}
            onApplyFilters={handleApplyGenreFilters}
            onClearFilters={handleClearGenreFilters}
            sortBy={sortBy}
            onSortChange={handleSortChange}
            hideCompleted={tempHideCompleted}
            onHideCompletedToggle={handleHideCompletedToggle}
          />


        </>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { 
    flex: 1, 
    backgroundColor: '#000000',
    position: 'relative',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingTop: Platform.OS === 'ios' ? 35 : 10,
    paddingBottom: 8,
    backgroundColor: '#000',
  },
  menuButton: {
    padding: 12,
  },
  searchContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#333',
    borderRadius: 20,
    marginHorizontal: 8,
    paddingHorizontal: 12,
    height: 40,
  },
  searchInput: {
    flex: 1,
    color: '#fff',
    fontSize: 16,
    marginLeft: 8,
    paddingVertical: 8,
  },
  searchIconContainer: {
    padding: 8,
  },
  clearSearchButton: {
    padding: 4,
    marginLeft: 4,
  },
  categoriesButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
  },
  categoriesButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
    marginLeft: 8,
  },
  listsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
  },
  listsButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
    marginLeft: 8,
  },
  myListsButton: {
    padding: 8,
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
  categoryText: {
    color: 'white',
    fontSize: 12,
    marginTop: 5
  },
  categoryTextActive: {
    color: '#E50914',
    fontWeight: 'bold'
  },
  gridContainer: {
    paddingHorizontal: GRID_PADDING,
    paddingVertical: 8,
    justifyContent: 'center',
    alignItems: 'stretch',
  },
  card: {
    width: CARD_WIDTH,
    height: 300,
    margin: CARD_MARGIN,
    backgroundColor: '#4A4A4A',
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
  },
  imageContainer: {
    position: 'relative',
    height: CARD_WIDTH * 1.2,
    flex: 1,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  titleGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 8,
    backgroundColor: 'rgba(0,0,0,0.75)',
  },
  cardTitle: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
    textShadow: '2px 2px 4px rgba(0,0,0,0.5)',
    flex: 1,
    marginRight: 4,
  },
  cardFooter: {
    display: 'flex',
    padding: 4,
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderTopWidth: 0,
    minHeight: 32,
  },
  metacriticScore: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    minWidth: 30,
    textAlign: 'center',
  },
  statusContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  statusItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 4,
  },
  statusCount: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
    marginLeft: 6,
  },
  sectionTitle: {
    color: 'white',
    fontSize: 24,
    fontWeight: 'bold',
    marginLeft: 10,
    marginTop: 20,
    marginBottom: 10
  },
  statusIconContainer: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 12,
    padding: 4,
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchResultWrapper: {
    position: 'relative',
  },
  searchCategoryBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: 'rgba(229,9,20,0.85)',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 3,
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchCategoryBadgeText: {
    color: 'white',
    fontSize: 10,
    fontWeight: 'bold',
    marginLeft: 3,
  },
  statusIcon: {
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  completedContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  userRatingBadge: {
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderRadius: 12,
    paddingHorizontal: 4,
    paddingVertical: 2,
    marginLeft: 2,
    flexDirection: 'row',
    alignItems: 'center',
  },
  userRatingText: {
    color: '#FFD700',
    fontSize: 12,
    fontWeight: 'bold',
    marginLeft: 1,
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  ratingScore: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    minWidth: 32,
    textAlign: 'center',
  },
  noResultsContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  noResultsText: {
    color: '#666',
    fontSize: 16,
  },
  itemContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
  },
  infoContainer: {
    flex: 1,
    paddingLeft: 10,
  },
  title: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
  rating: {
    color: 'white',
    fontSize: 12,
  },
  infoValue: {
    color: 'white',
    fontSize: 12,
  },
  cardImage: {
    width: '100%',
    height: 150,
    resizeMode: 'cover',
  },
  cardContent: {
    padding: 8,
    flex: 1,
  },
  cardAuthor: {
    color: '#cccccc',
    fontSize: 12,
    marginBottom: 4,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  statusText: {
    color: 'white',
    fontSize: 12,
    marginLeft: 4,
  },
  clearButton: {
    padding: 4,
    marginLeft: 8,
  },
  platformsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#1a1a1a',
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  platformButton: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#333',
    width: 50,
    height: 50,
  },
  platformButtonActive: {
    backgroundColor: '#E50914',
  },
  platformIcon: {
    width: 30,
    height: 30,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loadingFooter: {
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.05)',
    marginVertical: 10,
    borderRadius: 10,
  },
  loadingIcon: {
    marginRight: 10,
  },
  loadingText: {
    fontSize: 16,
    color: '#555',
    fontWeight: '500',
  },
  errorContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    minHeight: 300,
  },
  errorText: {
    color: '#fff',
    fontSize: 16,
    textAlign: 'center',
    marginTop: 16,
    marginBottom: 16,
  },
  retryButton: {
    backgroundColor: '#E50914',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 5,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  loadMoreButton: {
    position: 'absolute',
    bottom: 20,
    alignSelf: 'center',
    backgroundColor: '#FF6B6B',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 30,
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
    marginLeft: 5,
  },
  statusIconsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 8,
    paddingHorizontal: 16
  },
  imdbRatingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  imdbIcon: {
    width: 20,
    height: 10,
    resizeMode: 'contain',
    marginRight: 2,
  },
  imdbRatingText: {
    color: '#F5C518',
    fontSize: 12,
    fontWeight: 'bold',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    gap: 4,
  },
  titleStatusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flex: 1,
    marginLeft: -4,
  },
  tierText: {
    color: '#fff',
    fontSize: 12,
    marginLeft: 4,
    fontWeight: 'bold'
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  personName: {
    color: '#E50914',
    fontSize: 11,
    fontWeight: 'bold',
    marginRight: 4,
  },
  personInfoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
  },
  personRole: {
    color: '#cccccc',
    fontSize: 11,
    fontStyle: 'italic',
    flexShrink: 1,
    maxWidth: '70%',
  },
  secondaryRole: {
    color: '#999999',
    fontStyle: 'italic',
  },
  drawerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  drawer: {
    width: 300,
    height: '100%',
    backgroundColor: '#121212',
    paddingTop: Platform.OS === 'ios' ? 40 : 25,
    paddingBottom: 20,
  },
  drawerHeader: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  userInfo: {
    flexDirection: 'column',
    alignItems: 'center',
    marginBottom: 10,
  },
  userAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#333',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  userName: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  userEmail: {
    color: '#aaa',
    fontSize: 14,
  },
  guestWarningText: {
    color: '#aaa',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 8,
  },
  guestButtonsContainer: {
    marginTop: 8,
    width: '100%',
  },
  createAccountButton: {
    backgroundColor: '#E50914',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    marginBottom: 8,
    alignSelf: 'center',
  },
  loginButton: {
    backgroundColor: 'transparent',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E50914',
    alignSelf: 'center',
  },
  createAccountText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  loginButtonText: {
    color: '#E50914',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  guestBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 165, 0, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#ffa500',
  },
  guestBadgeText: {
    color: '#ffa500',
    fontSize: 12,
    fontWeight: '500',
    marginLeft: 4,
  },
  drawerContent: {
    flex: 1,
  },
  drawerSection: {
    paddingTop: 10,
    paddingHorizontal: 16,
    marginBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
    paddingBottom: 10,
  },
  drawerSectionTitle: {
    color: '#aaa',
    fontSize: 14,
    marginBottom: 10,
    textTransform: 'uppercase',
  },
  drawerCategoryItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 5,
    borderRadius: 5,
  },
  categoryIcon: {
    marginRight: 10,
  },
  drawerItemText: {
    color: '#fff',
    fontSize: 16,
    flex: 1,
  },
  favoriteButton: {
    padding: 5,
  },
  languageSelector: {
    marginVertical: 8,
    backgroundColor: 'transparent',
  },
  categoryChangeMessage: {
    position: 'absolute',
    top: 50,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(229, 9, 20, 0.9)',
    padding: 10,
    zIndex: 1000,
  },
  categoryChangeText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  userInfoContainer: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
    marginBottom: 16,
  },
  userAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    marginBottom: 8,
  },
  userAvatarPlaceholder: {
    backgroundColor: '#333',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userTextContainer: {
    marginTop: 8,
  },
  userName: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
  userEmail: {
    color: '#aaa',
    fontSize: 14,
  },
  verifiedContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  verifiedText: {
    color: '#4CAF50',
    fontSize: 12,
    marginLeft: 4,
  },
  verifyContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  verifyText: {
    color: '#FFC107',
    fontSize: 12,
    marginLeft: 4,
  },
  // Estilos para el modal de onboarding
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  onboardingContainer: {
    backgroundColor: '#1A1A1A',
    borderRadius: 16,
    padding: 20,
    width: '90%',
    maxWidth: 400,
    alignItems: 'center',
    alignSelf: 'center',
    marginHorizontal: 20,
  },
  onboardingTitle: {
    fontSize: 24,
    color: '#FFF',
    fontWeight: 'bold',
    marginBottom: 10,
    textAlign: 'center',
  },
  onboardingSubtitle: {
    fontSize: 16,
    color: '#BBB',
    marginBottom: 30,
    textAlign: 'center',
    paddingHorizontal: 20,
    lineHeight: 22,
  },
  categoriesRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    marginBottom: 30,
    paddingHorizontal: 15,
  },
  categoryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2A2A2A',
    borderRadius: 12,
    padding: 8,
    width: 60,
    height: 85,
    borderWidth: 2,
    borderColor: 'transparent',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
    marginHorizontal: 4,
  },
  categoryButtonActive: {
    backgroundColor: '#3A3A3A',
    borderColor: '#E50914',
    shadowColor: '#E50914',
    shadowOpacity: 0.3,
  },
  starButton: {
    marginTop: 2,
    padding: 2,
  },
  categoryText: {
    color: '#999',
    marginVertical: 2,
    fontSize: 10,
    textAlign: 'center',
    fontWeight: '500',
    lineHeight: 12,
  },
  categoryTextActive: {
    color: '#FFF',
    fontWeight: 'bold',
  },
  saveButton: {
    backgroundColor: '#E50914',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 24,
    width: '100%',
  },
  saveButtonText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  searchIconContainer: {
    padding: 8,
    marginRight: 8,
  },
  categoriesButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    marginRight: 16,
  },
  categoriesButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  listsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    marginLeft: 16,
  },
  listsButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  versionContainer: {
    padding: 10,
    alignItems: 'center',
    marginBottom: 10,
  },
  versionText: {
    color: '#aaa',
    fontSize: 12,
  },
  // Estilos específicos para filtros de géneros musicales
  musicGenresContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#000',
  },
  musicGenreButton: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    marginHorizontal: 4,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.1)',
    minWidth: 80,
    flexDirection: 'row',
  },
  musicGenreButtonActive: {
    backgroundColor: '#E50914',
  },
  musicGenreText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 6,
    textAlign: 'center',
  },
  musicGenreTextActive: {
    color: '#fff',
    fontWeight: 'bold',
  },


});

export default HomeScreen;