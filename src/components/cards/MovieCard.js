import React, { useState, useEffect, memo } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db, auth } from '../../config/firebase';
import { ITEM_STATUS } from '../../services/storageService';
import { buildSavedItem, getCachedLocalList, invalidateLocalListCache } from '../../services/storageService';
import { DEFAULT_MOVIE_IMAGE } from '../../assets/images/placeholder';
import RatingPopup from '../RatingPopup';
import StatusIndicator from '../home/StatusIndicator';

/**
 * Componente que representa una tarjeta de película en la pantalla principal
 * @param {Object} item - Datos de la película a mostrar
 * @param {Function} onPress - Función a ejecutar al pulsar la tarjeta
 */
const MovieCard = ({ item, onPress }) => {
  const [movieStatus, setMovieStatus] = useState(null);
  const [userRating, setUserRating] = useState(null);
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

  /**
   * Comprueba el estado actual de la película en el almacenamiento local
   */
  const checkMovieStatus = async () => {
    try {
      const moviesList = await getCachedLocalList('myMovies');
      const savedMovie = moviesList.find(m => m.id === item.id);
      if (savedMovie) {
        setMovieStatus(savedMovie.status);
        setUserRating(savedMovie.userRating);
      } else {
        setMovieStatus(null);
        setUserRating(null);
      }
    } catch (error) {
      setMovieStatus(null);
      setUserRating(null);
    }
  };

  /**
   * Obtiene el icono de estado para mostrar en la tarjeta
   */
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

  /**
   * Obtiene la calificación de IMDb
   */
  const getImdbRating = () => {
    const rating = item.vote_average || item.imdb_rating || item.rating;
    if (!rating) return 'N/A';
    return parseFloat(rating).toFixed(1);
  };

  /**
   * Obtiene el color de fondo según la calificación
   */
  const getImdbColor = (rating) => {
    if (!rating || rating === 'N/A') return '#666';
    const score = parseFloat(rating) * 10; // Convertir a escala 0-100
    if (score >= 75) return '#6DC849';  // Verde
    if (score >= 50) return '#FDCA52';  // Amarillo
    return '#FF0000';  // Rojo
  };

  /**
   * Maneja la pulsación en un botón de estado
   */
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

  /**
   * Actualiza el estado de la película en el almacenamiento
   */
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
                source={require('../../assets/icons/imdb.png')} 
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
      
      {/* Footer para los estados */}
      <View style={styles.cardFooter}>
        {/* Estados */}
        <View style={styles.statusContainer}>
          <StatusIndicator 
            iconName="bookmark" 
            count={null} 
            color="#FFD700"
            active={movieStatus === ITEM_STATUS.MOVIE.WATCHLIST}
            onPress={() => handleStatusPress(
              movieStatus === ITEM_STATUS.MOVIE.WATCHLIST ? 
                null : 
                ITEM_STATUS.MOVIE.WATCHLIST
            )}
            showSeparator={true}
          />
          <StatusIndicator 
            iconName="check-circle" 
            count={null}
            color="#4CAF50"
            active={movieStatus === ITEM_STATUS.MOVIE.WATCHED}
            onPress={() => handleStatusPress(
              movieStatus === ITEM_STATUS.MOVIE.WATCHED ? 
                null : 
                ITEM_STATUS.MOVIE.WATCHED
            )}
            showSeparator={false}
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
};

const styles = StyleSheet.create({
  card: {
    width: (Dimensions.get('window').width - (8 * 2) - (4 * 2)) / 2,
    height: 300,
    margin: 4,
    backgroundColor: '#4A4A4A',
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
  },
  imageContainer: {
    position: 'relative',
    height: ((Dimensions.get('window').width - (8 * 2) - (4 * 2)) / 2) * 1.2,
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
  statusContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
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
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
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
  personInfoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
  },
  personName: {
    color: '#E50914',
    fontSize: 11,
    fontWeight: 'bold',
    marginRight: 4,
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
});

export default memo(MovieCard); 