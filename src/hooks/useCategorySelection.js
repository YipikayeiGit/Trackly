import { useState, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Hook personalizado para gestionar la selección de categorías
 * Permite establecer, cambiar y persistir la categoría seleccionada
 * 
 * @param {string} defaultCategory - Categoría por defecto
 * @param {string} storageKey - Clave para almacenar la preferencia en AsyncStorage
 * @returns {Object} Estado y funciones para gestionar la selección de categorías
 */
const useCategorySelection = (
  defaultCategory = 'GAMES', 
  storageKey = 'lastSelectedCategory'
) => {
  const [selectedCategory, setSelectedCategory] = useState(defaultCategory);
  const [isChanging, setIsChanging] = useState(false);

  /**
   * Inicializa la categoría desde el almacenamiento local
   */
  const initializeCategory = useCallback(async () => {
    try {
      const storedCategory = await AsyncStorage.getItem(storageKey);
      if (storedCategory) {
        setSelectedCategory(storedCategory);
      }
    } catch (error) {
      console.error('Error al recuperar la categoría guardada:', error);
    }
  }, [storageKey]);

  /**
   * Cambia la categoría seleccionada y la guarda en el almacenamiento local
   */
  const changeCategory = useCallback(async (newCategory) => {
    try {
      setIsChanging(true);
      setSelectedCategory(newCategory);
      await AsyncStorage.setItem(storageKey, newCategory);
    } catch (error) {
      console.error('Error al guardar la categoría:', error);
    } finally {
      setIsChanging(false);
    }
  }, [storageKey]);

  return {
    selectedCategory,  // Categoría actualmente seleccionada
    isChanging,        // Estado de cambio de categoría
    initializeCategory, // Inicializa desde almacenamiento local
    changeCategory     // Cambia la categoría seleccionada
  };
};

export default useCategorySelection; 