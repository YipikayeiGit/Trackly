import React, { useRef, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated, Easing } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

/**
 * Componente que muestra un error con opción de reintentar
 * 
 * @param {string} message - Mensaje de error a mostrar
 * @param {Function} onRetry - Función a ejecutar al pulsar el botón de reintentar
 * @param {string} icon - Nombre del icono a mostrar (por defecto 'error')
 */
const ErrorView = ({ 
  message = 'Se ha producido un error inesperado', 
  onRetry,
  icon = 'error' 
}) => {
  const bounceAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Animación de entrada
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 600,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(300),
        Animated.spring(bounceAnim, {
          toValue: 1,
          friction: 4,
          tension: 10,
          useNativeDriver: true,
        }),
      ])
    ]).start();
  }, []);

  // Inicia una animación de rebote para el icono
  const startBounce = () => {
    Animated.sequence([
      Animated.timing(bounceAnim, {
        toValue: 0.8,
        duration: 150,
        easing: Easing.ease,
        useNativeDriver: true,
      }),
      Animated.spring(bounceAnim, {
        toValue: 1,
        friction: 3,
        tension: 40,
        useNativeDriver: true,
      }),
    ]).start();
  };

  return (
    <Animated.View style={[styles.container, { opacity: fadeAnim }]}>
      <Animated.View 
        style={[
          styles.iconContainer,
          { 
            transform: [{ 
              scale: bounceAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [0.5, 1],
              }) 
            }] 
          }
        ]}
      >
        <MaterialIcons 
          name={icon} 
          size={64} 
          color="#ff6b6b" 
          style={styles.icon}
        />
      </Animated.View>
      
      <Text style={styles.errorText}>
        {message}
      </Text>
      
      <Text style={styles.subText}>
        Por favor, inténtalo de nuevo más tarde o contacta con soporte.
      </Text>
      
      {onRetry && (
        <TouchableOpacity 
          style={styles.retryButtonContainer} 
          onPress={() => {
            startBounce();
            onRetry();
          }}
          activeOpacity={0.8}
        >
          <LinearGradient
            colors={['#2196F3', '#1976D2']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.retryButton}
          >
            <MaterialIcons name="refresh" size={20} color="white" />
            <Text style={styles.retryText}>Reintentar</Text>
          </LinearGradient>
        </TouchableOpacity>
      )}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 30,
    backgroundColor: '#1e1e1e',
  },
  iconContainer: {
    backgroundColor: 'rgba(255, 107, 107, 0.1)',
    borderRadius: 50,
    padding: 20,
    marginBottom: 20,
  },
  icon: {
    textShadowColor: 'rgba(255, 107, 107, 0.4)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
  },
  errorText: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 10,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  subText: {
    color: '#aaa',
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 30,
    maxWidth: '80%',
  },
  retryButtonContainer: {
    borderRadius: 8,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2196F3',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  retryText: {
    color: 'white',
    marginLeft: 8,
    fontWeight: 'bold',
    fontSize: 16,
  },
});

export default ErrorView; 