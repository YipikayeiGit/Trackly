import React, { useRef, useEffect } from 'react';
import { View, ActivityIndicator, Text, StyleSheet, Animated, Easing } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

/**
 * Componente que muestra un indicador de carga en la parte inferior de una lista
 * 
 * @param {boolean} loading - Indica si se está cargando o no
 * @param {string} loadingText - Texto a mostrar mientras se carga
 * @param {string} color - Color del indicador de carga
 */
const LoadingFooter = ({ 
  loading = false, 
  loadingText = 'Cargando más contenido...',
  color = '#2196F3'
}) => {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const dotAnim1 = useRef(new Animated.Value(0)).current;
  const dotAnim2 = useRef(new Animated.Value(0)).current;
  const dotAnim3 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (loading) {
      // Animación de entrada
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }).start();
      
      // Animación de los puntos
      const createDotAnimation = (animValue, delay) => {
        return Animated.loop(
          Animated.sequence([
            Animated.delay(delay),
            Animated.timing(animValue, {
              toValue: 1,
              duration: 400,
              easing: Easing.ease,
              useNativeDriver: true,
            }),
            Animated.timing(animValue, {
              toValue: 0,
              duration: 400,
              easing: Easing.ease,
              useNativeDriver: true,
            }),
          ])
        );
      };
      
      // Iniciar las animaciones de los puntos con distintos retrasos
      createDotAnimation(dotAnim1, 0).start();
      createDotAnimation(dotAnim2, 200).start();
      createDotAnimation(dotAnim3, 400).start();
    } else {
      // Animación de salida
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }).start();
    }
  }, [loading]);

  if (!loading) return null;
  
  return (
    <Animated.View style={[styles.container, { opacity: fadeAnim }]}>
      <View style={styles.content}>
        <ActivityIndicator size="small" color={color} style={styles.indicator} />
        
        <Text style={[styles.loadingText, { color: '#ccc' }]}>
          {loadingText}
        </Text>
        
        <View style={styles.dotsContainer}>
          <Animated.View 
            style={[
              styles.dot, 
              { 
                backgroundColor: color,
                opacity: dotAnim1,
                transform: [{
                  translateY: dotAnim1.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, -5]
                  })
                }]
              }
            ]} 
          />
          <Animated.View 
            style={[
              styles.dot, 
              { 
                backgroundColor: color,
                opacity: dotAnim2,
                transform: [{
                  translateY: dotAnim2.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, -5]
                  })
                }]
              }
            ]} 
          />
          <Animated.View 
            style={[
              styles.dot, 
              { 
                backgroundColor: color,
                opacity: dotAnim3,
                transform: [{
                  translateY: dotAnim3.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, -5]
                  })
                }]
              }
            ]} 
          />
        </View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingVertical: 16,
    backgroundColor: '#1e1e1e',
    borderTopWidth: 1,
    borderTopColor: '#333',
  },
  content: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 8,
  },
  indicator: {
    marginRight: 12,
  },
  loadingText: {
    color: '#ccc',
    fontSize: 14,
    fontWeight: '500',
  },
  dotsContainer: {
    flexDirection: 'row',
    marginLeft: 10,
    alignItems: 'center',
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 5,
    marginHorizontal: 2,
  }
});

export default LoadingFooter; 