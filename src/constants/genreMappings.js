/**
 * Mapeo de IDs de género a nombres legibles para TMDB API (películas y TV)
 */
export const genreMapping = {
  // Géneros de películas
  28: 'Acción',
  12: 'Aventura',
  16: 'Animación',
  35: 'Comedia',
  80: 'Crimen',
  99: 'Documental',
  18: 'Drama',
  10751: 'Familiar',
  14: 'Fantasía',
  36: 'Historia',
  27: 'Terror',
  10402: 'Música',
  9648: 'Misterio',
  10749: 'Romance',
  878: 'Ciencia Ficción',
  53: 'Suspenso',
  10752: 'Guerra',
  37: 'Western',
  
  // Géneros específicos de TV
  10762: 'Infantil',
  10764: 'Reality',
  10766: 'Telenovela',
  10767: 'Talk Show',
};

/**
 * Mapeo de géneros unificados para mostrar al usuario
 * Los géneros de TV se mapean a sus equivalentes agrupados en TMDB
 * NOTA: Los géneros eliminados (Sci-Fi & Fantasy, Action & Adventure, War & Politics) 
 * no aparecen en la UI pero mantienen su mapeo interno
 */
export const unifiedGenreMapping = {
  'Acción': { movies: [28], tv: [10759] }, // Mapea a "Action & Adventure" en TV (interno)
  'Aventura': { movies: [12], tv: [10759] }, // Mapea a "Action & Adventure" en TV (interno)
  'Animación': { movies: [16], tv: [16] },
  'Comedia': { movies: [35], tv: [35] },
  'Crimen': { movies: [80], tv: [80] },
  'Documental': { movies: [99], tv: [99] },
  'Drama': { movies: [18], tv: [18] },
  'Familiar': { movies: [10751], tv: [10751] },
  'Fantasía': { movies: [14], tv: [10765] }, // Mapea a "Sci-Fi & Fantasy" en TV (interno)
  'Historia': { movies: [36], tv: [10768] }, // Mapea a "War & Politics" en TV (interno)
  'Terror': { movies: [27], tv: [10765] }, // Mapea a "Sci-Fi & Fantasy" en TV (como solicitado)
  'Música': { movies: [10402], tv: [] }, // No existe género específico de música para TV
  'Misterio': { movies: [9648], tv: [9648] },
  'Romance': { movies: [10749], tv: [18] }, // Se mapea a Drama para TV
  'Ciencia Ficción': { movies: [878], tv: [10765] }, // Mapea a "Sci-Fi & Fantasy" en TV (interno)
  'Suspenso': { movies: [53], tv: [80] }, // Se mapea a Crime para TV
  'Guerra': { movies: [10752], tv: [10768] }, // Mapea a "War & Politics" en TV (interno)
  'Western': { movies: [37], tv: [37] },
  
  // Géneros específicos de TV
  'Infantil': { movies: [10751], tv: [10762] }, // Family para películas, Kids para TV
  'Reality': { movies: [], tv: [10764] },
  'Telenovela': { movies: [], tv: [10766] },
};

export default genreMapping; 