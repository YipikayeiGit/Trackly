import { CATEGORIES } from '../constants/categories';

/**
 * Función utilitaria para navegar a la pantalla de detalles correspondiente
 * según el tipo de contenido
 * @param {Object} navigation - Objeto de navegación de React Navigation
 * @param {Object} item - El elemento a mostrar en detalles
 * @param {string} category - Categoría del elemento (opcional, se puede inferir)
 */
export const navigateToDetails = (navigation, item, category = null) => {
  if (!navigation || !item) {
    console.error('navigateToDetails: navigation o item son requeridos');
    return;
  }

  // Si no se proporciona categoría, intentar inferirla del item
  let detectedCategory = category;
  
  if (!detectedCategory) {
    // Inferir categoría basándose en las propiedades del item
    if (item.platforms || item.game_modes || item.involved_companies) {
      detectedCategory = CATEGORIES.GAMES;
    } else if (item.vote_average !== undefined || item.release_date || item.overview) {
      detectedCategory = CATEGORIES.MOVIES;
    } else if (item.first_air_date || item.number_of_seasons || item.episode_run_time) {
      detectedCategory = CATEGORIES.TV;
    } else if (item.authors || item.isbn || item.pageCount) {
      detectedCategory = CATEGORIES.BOOKS;
    } else if (item.artists || item.album || item.duration_ms) {
      detectedCategory = CATEGORIES.MUSIC;
    }
  }

  // Navegar a la pantalla correspondiente
  switch (detectedCategory) {
    case CATEGORIES.GAMES:
      navigation.navigate('GameDetails', { item });
      break;
    case CATEGORIES.MOVIES:
      navigation.navigate('MovieDetails', { item });
      break;
    case CATEGORIES.TV:
      navigation.navigate('TVDetails', { item });
      break;
    case CATEGORIES.BOOKS:
      navigation.navigate('BookDetails', { item });
      break;
    case CATEGORIES.MUSIC:
      navigation.navigate('MusicDetails', { item });
      break;
    default:
      console.warn('navigateToDetails: No se pudo determinar el tipo de contenido para el item:', item);
      // Fallback: intentar navegar basándose en propiedades específicas
      if (item.vote_average !== undefined) {
        navigation.navigate('MovieDetails', { item });
      } else if (item.first_air_date) {
        navigation.navigate('TVDetails', { item });
      } else if (item.platforms) {
        navigation.navigate('GameDetails', { item });
      } else if (item.authors) {
        navigation.navigate('BookDetails', { item });
      } else if (item.artists) {
        navigation.navigate('MusicDetails', { item });
      } else {
        console.error('navigateToDetails: No se pudo determinar cómo navegar para este item');
      }
  }
};

/**
 * Función para determinar el tipo de contenido basándose en un item guardado
 * Esta función es útil para items que vienen de listas guardadas del usuario
 * @param {Object} item - El elemento guardado
 * @returns {string} La categoría detectada
 */
export const detectCategoryFromSavedItem = (item) => {
  if (!item) return null;

  // Verificar propiedades específicas que indican el tipo de contenido
  if (item.platforms || item.game_modes || item.involved_companies || item.developers) {
    return CATEGORIES.GAMES;
  }
  
  if (item.first_air_date || item.number_of_seasons || item.episode_run_time || item.tv) {
    return CATEGORIES.TV;
  }
  
  if (item.release_date || item.vote_average !== undefined || item.overview) {
    return CATEGORIES.MOVIES;
  }
  
  if (item.authors || item.isbn || item.pageCount || item.publisher) {
    return CATEGORIES.BOOKS;
  }
  
  if (item.artists || item.album || item.duration_ms || item.track_number) {
    return CATEGORIES.MUSIC;
  }

  // Fallback: verificar por estructura de imagen o ID
  if (item.imageUrl && item.imageUrl.includes('igdb')) {
    return CATEGORIES.GAMES;
  }
  
  if (item.imageUrl && (item.imageUrl.includes('tmdb') || item.imageUrl.includes('image.tmdb'))) {
    // Puede ser película o serie, intentar distinguir por otras propiedades
    if (item.first_air_date) {
      return CATEGORIES.TV;
    } else {
      return CATEGORIES.MOVIES;
    }
  }
  
  if (item.imageUrl && item.imageUrl.includes('books.google')) {
    return CATEGORIES.BOOKS;
  }
  
  if (item.imageUrl && item.imageUrl.includes('spotify')) {
    return CATEGORIES.MUSIC;
  }

  return null;
};

/**
 * Función para navegar a detalles desde un elemento de actividad social
 * @param {Object} navigation - Objeto de navegación de React Navigation  
 * @param {Object} activityItem - Item de actividad del feed social
 */
export const navigateToDetailsFromActivity = (navigation, activityItem) => {
  if (!navigation || !activityItem) {
    console.error('navigateToDetailsFromActivity: navigation o activityItem son requeridos');
    return;
  }

  // Crear un objeto item a partir del activityItem
  const item = {
    id: activityItem.id || activityItem.itemId,
    title: activityItem.title,
    imageUrl: activityItem.imageUrl,
    // Copiar otras propiedades que puedan existir
    ...activityItem
  };

  // Determinar categoría por el tipo de icono o información adicional
  let category = null;
  
  if (activityItem.typeIcon) {
    switch (activityItem.typeIcon) {
      case 'videogame-asset':
        category = CATEGORIES.GAMES;
        break;
      case 'movie':
        category = CATEGORIES.MOVIES;
        break;
      case 'tv':
        category = CATEGORIES.TV;
        break;
      case 'menu-book':
        category = CATEGORIES.BOOKS;
        break;
      case 'music-note':
        category = CATEGORIES.MUSIC;
        break;
    }
  }

  // Si no se pudo determinar por el icono, usar detección automática
  if (!category) {
    category = detectCategoryFromSavedItem(item);
  }

  // Navegar usando la función principal
  navigateToDetails(navigation, item, category);
}; 