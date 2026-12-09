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
import { DEFAULT_GAME_IMAGE } from '../../assets/images/placeholder';
import RatingPopup from '../RatingPopup';
import StatusIndicator from '../home/StatusIndicator';
import { useGlobalCounts } from '../../contexts/GlobalCountsContext';

/**
 * Componente que representa una tarjeta de juego en la pantalla principal
 * @param {Object} item - Datos del juego a mostrar
 * @param {Function} onPress - Función a ejecutar al pulsar la tarjeta
 */
const GameCard = ({ item, onPress }) => {
  const [status, setStatus] = useState(null);
  const [userRating, setUserRating] = useState(null);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [tempStatus, setTempStatus] = useState(null);
  const { getCounts } = useGlobalCounts();
  const totalCounts = getCounts('game', item.id, status);

  useEffect(() => {
    checkGameStatus();
  }, [item.id]);

  useFocusEffect(
    React.useCallback(() => {
      checkGameStatus();
    }, [item.id])
  );

  /**
   * Comprueba el estado actual del juego en el almacenamiento local
   */
  const checkGameStatus = async () => {
    try {
      const gamesList = await getCachedLocalList('myGames');
      const savedGame = gamesList.find(g => g.id === item.id);
      if (savedGame) {
        setStatus(savedGame.status);
        setUserRating(savedGame.userRating);
      } else {
        setStatus(null);
        setUserRating(null);
      }
    } catch (error) {
      console.error('Error checking game status:', error);
      setStatus(null);
      setUserRating(null);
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
      case ITEM_STATUS.GAME.WATCHLIST:
        return <MaterialIcons name="bookmark" {...iconProps} color="#FFD700" />;
      case ITEM_STATUS.GAME.PLAYING:
        return <MaterialIcons name="sports-esports" {...iconProps} color="#2196F3" />;
      case ITEM_STATUS.GAME.COMPLETED:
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
        await updateStatus(null);
        return;
      }

      // Si el nuevo estado es "completado", mostramos el popup de calificación
      if (statusType === ITEM_STATUS.GAME.COMPLETED) {
        setTempStatus(statusType);
        setShowRatingModal(true);
        return;
      }

      // Si no es "completado", actualizamos el estado directamente
      await updateStatus(statusType);
    } catch (error) {
      console.error('Error handling status press:', error);
    }
  };

  /**
   * Actualiza el estado del juego en el almacenamiento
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
        // Obtener todos los juegos
        const allGamesJson = await AsyncStorage.getItem('myGames');
        const allGames = allGamesJson ? JSON.parse(allGamesJson) : [];
        
        // Encontrar y actualizar el juego actual
        const gameIndex = allGames.findIndex(g => g.id === item.id);
        if (gameIndex >= 0) {
          // Guardar el estado anterior para poder eliminarlo de su lista específica
          const previousStatus = allGames[gameIndex].status;
          
          // Eliminar el estado
          allGames.splice(gameIndex, 1);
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
        setStatus(null);
        setUserRating(null);
        return;
      }
      
      // Si llegamos aquí, estamos añadiendo o actualizando el estado
      const updatedItem = buildSavedItem(item, status, rating);
      
      // Obtener el estado anterior para poder eliminarlo si es necesario
      const allGamesJson = await AsyncStorage.getItem('myGames');
      const allGames = allGamesJson ? JSON.parse(allGamesJson) : [];
      const gameIndex = allGames.findIndex(g => g.id === updatedItem.id);
      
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
      setStatus(status);
      setUserRating(rating);
    } catch (error) {
      console.error('Error al actualizar estado del juego:', error);
    }
  };

  const imageSource = item.background_image 
    ? { uri: item.background_image }
    : require('../../assets/images/default_game.png');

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
        </View>
      </View>
      <View style={styles.cardFooter}>
        {/* Estados */}
        <View style={styles.statusContainer}>
          <StatusIndicator 
            iconName="bookmark" 
            count={totalCounts.watchlist} 
            color="#FFD700"
            active={status === ITEM_STATUS.GAME.WATCHLIST}
            onPress={() => handleStatusPress(
              status === ITEM_STATUS.GAME.WATCHLIST ? 
                null : 
                ITEM_STATUS.GAME.WATCHLIST
            )}
          />
          <StatusIndicator 
            iconName="sports-esports" 
            count={totalCounts.playing} 
            color="#2196F3"
            active={status === ITEM_STATUS.GAME.PLAYING}
            onPress={() => handleStatusPress(
              status === ITEM_STATUS.GAME.PLAYING ? 
                null : 
                ITEM_STATUS.GAME.PLAYING
            )}
          />
          <StatusIndicator 
            iconName="check-circle" 
            count={totalCounts.completed}
            color="#4CAF50"
            active={status === ITEM_STATUS.GAME.COMPLETED}
            onPress={() => handleStatusPress(
              status === ITEM_STATUS.GAME.COMPLETED ? 
                null : 
                ITEM_STATUS.GAME.COMPLETED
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
});

export default memo(GameCard); 