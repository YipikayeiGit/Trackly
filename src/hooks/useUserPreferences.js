import { useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getUserPreferences, saveUserPreferences, clearUserPreferences } from '../services/storageService';
import { auth } from '../config/firebase';
import { CATEGORIES } from '../constants/categories';

/**
 * Hook personalizado para gestionar las preferencias del usuario
 * @returns {Object} - Objeto con las preferencias y funciones para gestionarlas
 */
export const useUserPreferences = () => {
  const [selectedCategories, setSelectedCategories] = useState({
    [CATEGORIES.GAMES]: true,
    [CATEGORIES.MOVIES]: true,
    [CATEGORIES.TV]: true,
    [CATEGORIES.BOOKS]: true,
    [CATEGORIES.MUSIC]: true
  });
  const [favoriteCategory, setFavoriteCategory] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadUserPreferences();
  }, [auth.currentUser?.uid]);

  /**
   * Carga las preferencias del usuario desde el almacenamiento
   */
  const loadUserPreferences = async () => {
    try {
      setIsLoading(true);
      const userID = auth.currentUser ? auth.currentUser.uid : 'no-user';
      console.log(`[PREFS] Cargando preferencias para usuario: ${userID}`);
      
      // Obtener preferencias del usuario
      const userPreferences = await getUserPreferences();
      console.log(`[PREFS] Preferencias cargadas:`, JSON.stringify(userPreferences));
      
      if (userPreferences && userPreferences.favoriteCategories) {
        // Convertir el array de categorías a un objeto
        const categoriesObject = {};
        Object.keys(CATEGORIES).forEach(key => {
          categoriesObject[CATEGORIES[key]] = userPreferences.favoriteCategories.includes(CATEGORIES[key]);
        });
        
        setSelectedCategories(categoriesObject);
        
        // Guardar en AsyncStorage para que esté disponible en otras pantallas
        await AsyncStorage.setItem('selectedCategories', JSON.stringify(categoriesObject));
        
        // Establecer categoría favorita si existe
        if (userPreferences.mainCategory) {
          setFavoriteCategory(userPreferences.mainCategory);
        }
      } else {
        // Si no hay preferencias, usar las predeterminadas
        const defaultPreferences = {
          favoriteCategories: Object.values(CATEGORIES),
          mainCategory: null,
          theme: 'dark'
        };
        
        await saveUserPreferences(defaultPreferences);
        await AsyncStorage.setItem('selectedCategories', JSON.stringify(selectedCategories));
      }
    } catch (error) {
      console.error('Error loading user preferences:', error);
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Guarda las preferencias del usuario en el almacenamiento
   * @param {Object} preferences - Objeto con las preferencias a guardar
   */
  const savePreferences = async (preferences) => {
    try {
      await saveUserPreferences(preferences);
      return true;
    } catch (error) {
      console.error('Error saving user preferences:', error);
      return false;
    }
  };

  /**
   * Actualiza las categorías seleccionadas
   * @param {string} category - Categoría a activar/desactivar
   */
  const toggleCategory = async (category) => {
    setSelectedCategories(prev => {
      // Contar cuántas categorías están seleccionadas
      const selectedCount = Object.values(prev).filter(Boolean).length;
      
      // Si la categoría está seleccionada y es la única, no permitir deseleccionarla
      if (prev[category] && selectedCount === 1) {
        return prev;
      }
      
      // Si es la categoría favorita, no permitir deseleccionarla
      if (category === favoriteCategory && prev[category]) {
        return prev;
      }
      
      // Crear el nuevo estado con la categoría toggled
      const newSelectedCategories = {
        ...prev,
        [category]: !prev[category]
      };
      
      // Guardar el estado de las categorías
      const categoriesArray = Object.keys(newSelectedCategories)
        .filter(key => newSelectedCategories[key])
        .map(key => key);
        
      getUserPreferences().then(currentPreferences => {
        saveUserPreferences({
          ...currentPreferences,
          favoriteCategories: categoriesArray
        }).catch(error => console.error('Error guardando categorías seleccionadas:', error));
        
        // También guardar el objeto completo en AsyncStorage
        AsyncStorage.setItem('selectedCategories', JSON.stringify(newSelectedCategories))
          .catch(error => console.error('Error guardando selectedCategories en AsyncStorage:', error));
      }).catch(error => {
        console.error('Error obteniendo preferencias actuales:', error);
      });
      
      return newSelectedCategories;
    });
  };

  /**
   * Establece una categoría como favorita
   * @param {string} category - Categoría a establecer como favorita
   */
  const setFavorite = async (category) => {
    // Si ya es la favorita, quitarla
    if (favoriteCategory === category) {
      setFavoriteCategory(null);
      
      // Actualizar en almacenamiento
      const currentPreferences = await getUserPreferences();
      await saveUserPreferences({
        ...currentPreferences,
        mainCategory: null
      });
      
      return;
    }
    
    // Establecer como favorita
    setFavoriteCategory(category);
    
    // Asegurarse de que la categoría favorita esté seleccionada
    if (!selectedCategories[category]) {
      setSelectedCategories(prev => {
        const newSelectedCategories = {
          ...prev,
          [category]: true
        };
        
        // Guardar el estado actualizado
        const categoriesArray = Object.keys(newSelectedCategories)
          .filter(key => newSelectedCategories[key])
          .map(key => key);
          
        getUserPreferences().then(currentPreferences => {
          saveUserPreferences({
            ...currentPreferences,
            favoriteCategories: categoriesArray
          }).catch(error => console.error('Error guardando categorías:', error));
          
          // Guardar también en AsyncStorage
          AsyncStorage.setItem('selectedCategories', JSON.stringify(newSelectedCategories))
            .catch(error => console.error('Error guardando en AsyncStorage:', error));
        }).catch(error => {
          console.error('Error obteniendo preferencias actuales:', error);
        });
        
        return newSelectedCategories;
      });
    }
    
    // Guardar la categoría favorita
    const currentPreferences = await getUserPreferences();
    await saveUserPreferences({
      ...currentPreferences,
      mainCategory: category
    });
  };

  /**
   * Limpia las preferencias del usuario
   */
  const clearPreferences = async () => {
    try {
      await clearUserPreferences();
      setSelectedCategories({
        [CATEGORIES.GAMES]: true,
        [CATEGORIES.MOVIES]: true,
        [CATEGORIES.TV]: true,
        [CATEGORIES.BOOKS]: true,
        [CATEGORIES.MUSIC]: true
      });
      setFavoriteCategory(null);
      return true;
    } catch (error) {
      console.error('Error clearing user preferences:', error);
      return false;
    }
  };

  return {
    selectedCategories,
    favoriteCategory,
    isLoading,
    toggleCategory,
    setFavorite,
    savePreferences,
    clearPreferences,
    loadUserPreferences
  };
};

export default useUserPreferences; 