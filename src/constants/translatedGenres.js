/**
 * Mapeo de IDs de género a claves de traducción para i18n
 */
export const genreTranslationMapping = {
  // Géneros de películas y TV
  28: 'action',
  12: 'adventure', 
  16: 'animation',
  35: 'comedy',
  80: 'crime',
  99: 'documentary',
  18: 'drama',
  10751: 'family',
  14: 'fantasy',
  36: 'history',
  27: 'horror',
  10402: 'music',
  9648: 'mystery',
  10749: 'romance',
  878: 'scienceFiction',
  53: 'thriller',
  10752: 'war',
  37: 'western',
  
  // Géneros específicos de TV
  10762: 'kids',
  10764: 'reality',
  10766: 'soap',
  10767: 'talk',
};

/**
 * Función para obtener el nombre traducido de un género
 * @param {number} genreId - ID del género
 * @param {function} t - función de traducción
 * @returns {string} - nombre traducido del género
 */
export const getTranslatedGenreName = (genreId, t) => {
  const translationKey = genreTranslationMapping[genreId];
  if (translationKey) {
    return t(`genres.${translationKey}`);
  }
  
  // Fallback al mapeo original si no se encuentra traducción
  const { genreMapping } = require('./genreMappings');
  return genreMapping[genreId] || 'Desconocido';
};

export default genreTranslationMapping; 