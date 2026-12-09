import React, { useState, useRef, useEffect } from 'react';
import { View, StyleSheet, TouchableOpacity, PanResponder, Animated } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

const RatingStars = ({ rating, onRatingChange, maxStars = 10, size = 24 }) => {
  const containerRef = useRef();
  
  const handleStarPress = (starValue) => {
    if (onRatingChange) {
      // Si se toca la misma estrella que ya está marcada, resetear a 0
      const newRating = starValue === rating ? 0 : starValue;
      onRatingChange(newRating);
    }
  };

  const handlePanMove = (evt) => {
    if (!containerRef.current || !onRatingChange) return;
    
    containerRef.current.measure((x, y, width, height, pageX, pageY) => {
      const touchX = evt.nativeEvent.pageX - pageX;
      
      // Cálculo mejorado: dividir el ancho total entre el número de estrellas
      const starWidth = width / maxStars;
      
      // Calcular qué estrella corresponde al toque
      const newRating = Math.min(
        maxStars,
        Math.max(0, Math.ceil(touchX / starWidth))
      );
      
      // Solo actualizar si es diferente y mayor que 0
      if (newRating !== rating && newRating > 0) {
        onRatingChange(newRating);
      }
    });
  };

  const [panResponder] = useState(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        // Manejar el toque inicial
        handlePanMove(evt);
      },
      onPanResponderMove: (evt, gestureState) => {
        handlePanMove(evt);
      },
      onPanResponderRelease: () => {},
    })
  );

  const renderStar = (index) => {
    const starValue = index + 1;
    const filled = starValue <= rating;
    
    return (
      <TouchableOpacity
        key={index}
        onPress={() => handleStarPress(starValue)}
        style={styles.starContainer}
        activeOpacity={0.7}
      >
        <MaterialIcons
          name={filled ? 'star' : 'star-border'}
          size={size}
          color={filled ? '#FFD700' : '#666'}
        />
      </TouchableOpacity>
    );
  };

  return (
    <View 
      ref={containerRef}
      style={styles.container}
      {...panResponder.panHandlers}
    >
      {[...Array(maxStars)].map((_, index) => renderStar(index))}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 10,
  },
  starContainer: {
    padding: 3,
    minWidth: 30,
    minHeight: 30,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default RatingStars; 