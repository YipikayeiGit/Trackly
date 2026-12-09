import React, { useState, useRef, useEffect } from 'react';
import { View, TouchableOpacity, StyleSheet, Dimensions, PanResponder } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

const StarRating = ({ rating, onRate, interactive = true }) => {
  const [tempRating, setTempRating] = useState(rating || 0);
  const [isDragging, setIsDragging] = useState(false);
  const starSize = 24;
  const totalStars = 10;
  const starSpacing = 2;
  const containerRef = useRef();
  const finalRatingRef = useRef(rating || 0);
  
  useEffect(() => {
    setTempRating(rating || 0);
    finalRatingRef.current = rating || 0;
  }, [rating]);
  
  const handlePress = (value) => {
    if (interactive && !isDragging) {
      const newRating = value === tempRating ? 0 : value;
      setTempRating(newRating);
      finalRatingRef.current = newRating;
      onRate && onRate(newRating);
    }
  };

  const handleMove = (evt) => {
    if (!interactive || !containerRef.current) return;
    
    containerRef.current.measure((x, y, width, height, pageX, pageY) => {
      const touchX = evt.nativeEvent.pageX - pageX;
      
      const totalWidth = width;
      const starWidth = totalWidth / totalStars;
      
      const newRating = Math.min(
        totalStars,
        Math.max(0, Math.ceil(touchX / starWidth))
      );
      
      if (newRating !== tempRating && newRating > 0) {
        setTempRating(newRating);
        finalRatingRef.current = newRating;
      }
    });
  };

  const panResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => interactive,
    onMoveShouldSetPanResponder: () => interactive,
    onPanResponderGrant: (evt) => {
      setIsDragging(true);
      handleMove(evt);
    },
    onPanResponderMove: handleMove,
    onPanResponderRelease: () => {
      setIsDragging(false);
      if (onRate && finalRatingRef.current !== undefined) {
        onRate(finalRatingRef.current);
      }
    },
  });

  return (
    <View 
      ref={containerRef}
      style={styles.container} 
      {...(interactive ? panResponder.panHandlers : {})}
    >
      {[...Array(totalStars)].map((_, index) => {
        const value = index + 1;
        return (
          <TouchableOpacity 
            key={value} 
            onPress={() => handlePress(value)}
            activeOpacity={0.7}
            style={[styles.starButton, { marginRight: index < 9 ? starSpacing : 0 }]}
            disabled={!interactive}
          >
            <MaterialIcons
              name={value <= tempRating ? 'star' : 'star-border'}
              size={starSize}
              color={value <= tempRating ? '#FFD700' : '#666'}
            />
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginVertical: 15,
    paddingHorizontal: 10,
  },
  starButton: {
    padding: 2,
    minWidth: 28,
    minHeight: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default StarRating; 