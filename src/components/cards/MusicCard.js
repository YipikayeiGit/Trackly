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
import { DEFAULT_MUSIC_IMAGE } from '../../assets/images/placeholder';
import StarRating from '../StarRating';
import StatusIndicator from '../home/StatusIndicator';
import { useGlobalCounts } from '../../contexts/GlobalCountsContext';

/**
 * Componente que representa una tarjeta de música en la pantalla principal
 * @param {Object} item - Datos del álbum musical a mostrar
 * @param {Function} onPress - Función a ejecutar al pulsar la tarjeta
 */
const MusicCard = ({ item, onPress }) => {
  const [status, setStatus] = useState(null);
  const [userRating, setUserRating] = useState(null);
  const [showRatingStars, setShowRatingStars] = useState(false);
  const { getCounts } = useGlobalCounts();
  const totalCounts = getCounts('music', item.id, status);

  useEffect(() => {
    checkMusicStatus();
  }, [item.id]);

  useFocusEffect(
    React.useCallback(() => {
      checkMusicStatus();
    }, [item.id])
  );

  /**
   * Comprueba el estado actual del álbum en el almacenamiento local
   */
  const checkMusicStatus = async () => {
    try {
      const musicList = await getCachedLocalList('myMusic');
      const savedMusic = musicList.find(m => m.id === item.id);
      if (savedMusic) {
        setStatus(savedMusic.status);
        setUserRating(savedMusic.userRating);
        setShowRatingStars(savedMusic.status === ITEM_STATUS.MUSIC.LISTENED);
      } else {
        setStatus(null);
        setUserRating(null);
        setShowRatingStars(false);
      }
    } catch (error) {
      console.error('Error checking music status:', error);
      setStatus(null);
      setUserRating(null);
      setShowRatingStars(false);
    }
  };

  /**
   * Obtiene el icono de estado para mostrar en la tarjeta
   */
  const getStatusIcon = () => {
    if (!status) return null;

    const iconProps = {
      size: 24,
      style: styles.statusIcon
    };

    switch (status) {
      case ITEM_STATUS.MUSIC.WATCHLIST:
        return <MaterialIcons name="queue-music" {...iconProps} color="#FFD700" />;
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

  /**
   * Maneja la pulsación en un botón de estado
   */
  const handleStatusPress = async (statusType) => {
    try {
      // Si estamos quitando un estado (toggle)
      if (statusType === status) {
        setShowRatingStars(false);
        await updateStatus(null);
        return;
      }

      // Si el nuevo estado es "escuchado", mostramos las estrellas para calificar
      if (statusType === ITEM_STATUS.MUSIC.LISTENED) {
        await updateStatus(statusType, userRating);
        setShowRatingStars(true);
        return;
      }
      
      // Si no es "escuchado", actualizamos el estado directamente
      setShowRatingStars(false);
      await updateStatus(statusType);
    } catch (error) {
      console.error('Error handling status press:', error);
    }
  };

  /**
   * Actualiza el estado del álbum en el almacenamiento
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
        // Obtener toda la música
        const allMusicJson = await AsyncStorage.getItem('myMusic');
        const allMusic = allMusicJson ? JSON.parse(allMusicJson) : [];
        
        // Encontrar y actualizar el álbum actual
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
            
            // Encontrar y actualizar el álbum en Firestore
            const updatedMusic = listenedMusic.filter(m => m.id !== item.id);
            
            await updateDoc(userRef, {
              listenedMusic: updatedMusic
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
        
        // Encontrar y actualizar el álbum en Firestore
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
      setStatus(status);
      setUserRating(rating);
    } catch (error) {
      console.error('Error al actualizar estado del álbum:', error);
    }
  };
  
  // Manejar el cambio de calificación
  const handleRatingChange = async (rating) => {
    setUserRating(rating);
    await updateStatus(ITEM_STATUS.MUSIC.LISTENED, rating);
  };

  const imageSource = item.background_image 
    ? { uri: item.background_image }
    : { uri: DEFAULT_MUSIC_IMAGE };

  const artistText = item.artists && item.artists.length > 0 
    ? item.artists.join(', ') 
    : 'Artista desconocido';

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
          <Text style={styles.cardArtist} numberOfLines={1}>
            {artistText}
          </Text>
        </View>
      </View>
      <View style={styles.cardFooter}>
        {/* Estados */}
        <View style={styles.statusContainer}>
          <StatusIndicator 
            iconName="queue-music" 
            count={totalCounts.watchlist} 
            color="#FFD700"
            active={status === ITEM_STATUS.MUSIC.WATCHLIST}
            onPress={() => handleStatusPress(
              status === ITEM_STATUS.MUSIC.WATCHLIST ? 
                null : 
                ITEM_STATUS.MUSIC.WATCHLIST
            )}
          />
          <StatusIndicator 
            iconName="headset" 
            count={totalCounts.listening} 
            color="#2196F3"
            active={status === ITEM_STATUS.MUSIC.LISTENING}
            onPress={() => handleStatusPress(
              status === ITEM_STATUS.MUSIC.LISTENING ? 
                null : 
                ITEM_STATUS.MUSIC.LISTENING
            )}
          />
          <StatusIndicator 
            iconName="check-circle" 
            count={totalCounts.completed}
            color="#4CAF50" 
            active={status === ITEM_STATUS.MUSIC.LISTENED}
            onPress={() => handleStatusPress(
              status === ITEM_STATUS.MUSIC.LISTENED ? 
                null : 
                ITEM_STATUS.MUSIC.LISTENED
            )}
          />
        </View>
      </View>
      
      {/* Mostrar estrellas de calificación cuando el estado es "escuchado" */}
      {showRatingStars && (
        <View style={styles.ratingContainer}>
          <StarRating
            rating={userRating || 0}
            onRate={handleRatingChange}
          />
          <Text style={styles.ratingText}>
            {userRating ? `${userRating}/10` : 'Calificar álbum'}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#4A4A4A',
    borderRadius: 8,
    marginVertical: 8,
    marginHorizontal: 16,
    overflow: 'hidden',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  imageContainer: {
    position: 'relative',
    height: 180,
    width: '100%',
  },
  image: {
    height: '100%',
    width: '100%',
  },
  titleGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0,0,0,0.7)',
    padding: 12,
  },
  cardTitle: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
  cardArtist: {
    color: '#ddd',
    fontSize: 14,
    marginTop: 4,
  },
  cardFooter: {
    padding: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusContainer: {
    flexDirection: 'row',
    gap: 8,
  },
  statusIconContainer: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 16,
    padding: 4,
  },
  statusIcon: {
    width: 24,
    height: 24,
  },
  completedContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  userRatingBadge: {
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 10,
    paddingHorizontal: 5,
    paddingVertical: 2,
    marginLeft: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userRatingText: {
    color: '#FFD700',
    fontSize: 10,
    fontWeight: 'bold',
    marginLeft: 2,
  },
  ratingContainer: {
    padding: 10,
    backgroundColor: '#2a2a2a',
    alignItems: 'center',
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
  },
  ratingText: {
    color: '#ddd',
    fontSize: 12,
    marginTop: 4,
  }
});

export default memo(MusicCard); 