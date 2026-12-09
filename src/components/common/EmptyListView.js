import React, { useRef, useEffect } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

/**
 * Componente que muestra un mensaje cuando una lista está vacía
 * 
 * @param {string} message - Mensaje personalizado a mostrar
 * @param {string} icon - Nombre del icono de MaterialIcons a mostrar
 * @param {string} description - Descripción adicional (opcional)
 */
const EmptyListView = ({ 
  message = '', 
  icon = 'sentiment-dissatisfied',
  description = 'Intenta cambiar los filtros o realizar una nueva búsqueda'
}) => {
  const bounceAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Animar la entrada
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(200),
        Animated.spring(bounceAnim, {
          toValue: 1,
          friction: 4,
          tension: 40,
          useNativeDriver: true,
        }),
      ])
    ]).start();

    // Iniciar una animación de pulso suave
    const pulseAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(bounceAnim, {
          toValue: 1.05,
          duration: 1500,
          useNativeDriver: true,
        }),
        Animated.timing(bounceAnim, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: true,
        }),
      ])
    );
    
    // Iniciar después de la animación de entrada
    setTimeout(() => {
      pulseAnimation.start();
    }, 1000);
    
    return () => {
      pulseAnimation.stop();
    };
  }, []);

  return (
    <Animated.View style={[styles.container, { opacity: fadeAnim }]}>
      <Animated.View 
        style={[
          styles.iconContainer, 
          { 
            transform: [{ 
              scale: bounceAnim 
            }] 
          }
        ]}
      >
        <MaterialIcons name={icon} size={70} color="#666" />
      </Animated.View>
      
      <Text style={styles.emptyText}>
        {message}
      </Text>
      
      <Text style={styles.descriptionText}>
        {description}
      </Text>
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
    minHeight: 300,
  },
  iconContainer: {
    backgroundColor: 'rgba(102, 102, 102, 0.1)',
    borderRadius: 60,
    padding: 20,
    marginBottom: 20,
  },
  emptyText: {
    color: '#ddd',
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 10,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  descriptionText: {
    color: '#888',
    fontSize: 14,
    textAlign: 'center',
    maxWidth: '85%',
    lineHeight: 20,
  }
});

export default EmptyListView; 