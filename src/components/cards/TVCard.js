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
import { DEFAULT_TV_IMAGE } from '../../assets/images/placeholder';
import RatingPopup from '../RatingPopup';
import StatusIndicator from '../home/StatusIndicator';
import { useGlobalCounts } from '../../contexts/GlobalCountsContext';

/**
 * Componente que representa una tarjeta de serie de TV en la pantalla principal
 * @param {Object} item - Datos de la serie a mostrar
 * @param {Function} onPress - Función a ejecutar al pulsar la tarjeta
 */
const TVCard = ({ item, onPress }) => {
  const [showStatus, setShowStatus] = useState(null);
  const [userRating, setUserRating] = useState(null);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [tempStatus, setTempStatus] = useState(null);
  const { getCounts } = useGlobalCounts();
  const totalCounts = getCounts('tv', item.id, showStatus);

  useFocusEffect(
    React.useCallback(() => {
      checkShowStatus();
    }, [item.id])
  );

  useEffect(() => {
    checkShowStatus();
  }, [item.id]);

  /**
   * Comprueba el estado actual de la serie en el almacenamiento local
   */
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

  /**
   * Obtiene la calificación de IMDb formateada
   */
  const getImdbRating = () => {
    const rating = item.vote_average || item.imdb_rating || item.rating;
    if (!rating) return 'N/A';
    return parseFloat(rating).toFixed(1);
  };

  /**
   * Obtiene el color para la calificación según su valor
   */
  const getImdbColor = (rating) => {
    if (!rating || rating === 'N/A') return '#666';
    const score = parseFloat(rating) * 10; // Convertir a escala 0-100
    if (score >= 75) return '#6DC849';  // Verde
    if (score >= 50) return '#FDCA52';  // Amarillo
    return '#FF0000';  // Rojo
  };

  /**
   * Obtiene el icono de estado para mostrar en la tarjeta
   */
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

  /**
   * Maneja la pulsación en un botón de estado
   */
  const handleStatusPress = async (statusType) => {
    try {
      // Si estamos quitando un estado (toggle)
      if (statusType === showStatus) {
        await updateStatus(null);
        return;
      }

      // Si el nuevo estado es 'watched', mostramos el modal de calificación
      if (statusType === ITEM_STATUS.TV.WATCHED) {
        setTempStatus(statusType);
        setShowRatingModal(true);
        return;
      }

      // Si ya tiene un estado diferente, lo actualizamos al nuevo
      await updateStatus(statusType);
    } catch (error) {
      console.error('Error handling status press:', error);
    }
  };

  /**
   * Actualiza el estado de la serie en el almacenamiento
   */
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

export default memo(TVCard); 