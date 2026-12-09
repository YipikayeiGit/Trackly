/**
 * Categorías de contenido disponibles en la aplicación
 */
export const CATEGORIES = {
  GAMES: 'GAMES',
  MOVIES: 'MOVIES',
  TV: 'TV',
  BOOKS: 'BOOKS',
  MUSIC: 'MUSIC'
};

/**
 * Configuración para los botones de categoría
 */
export const CATEGORY_BUTTONS = [
  {
    id: CATEGORIES.GAMES,
    title: 'Juegos',
    iconName: 'sports-esports',
  },
  {
    id: CATEGORIES.MOVIES,
    title: 'Películas',
    iconName: 'movie',
  },
  {
    id: CATEGORIES.TV,
    title: 'TV',
    iconName: 'tv',
  },
  {
    id: CATEGORIES.BOOKS,
    title: 'Libros',
    iconName: 'book',
  },
  {
    id: CATEGORIES.MUSIC,
    title: 'Música',
    iconName: 'music-note',
  }
];

/**
 * Configuración de proveedores de streaming para películas y series
 */
export const STREAMING_PROVIDERS = {
  NETFLIX: {
    id: 8,
    name: 'Netflix',
    iconName: 'movie'
  },
  PRIME: {
    id: 9,
    name: 'Prime Video',
    iconName: 'movie'
  },
  DISNEY: {
    id: 337,
    name: 'Disney+',
    iconName: 'movie'
  },
  APPLE_TV: {
    id: 2, 
    name: 'Apple TV',
    iconName: 'movie'
  }
};

/**
 * Configuración de géneros musicales para filtrado
 */
export const MUSIC_GENRES = [
  { id: 'pop', name: 'Pop', iconName: 'music-note' },
  { id: 'rock', name: 'Rock', iconName: 'music-note' },
  { id: 'hiphop', name: 'Hip Hop', iconName: 'music-note' },
  { id: 'electronic', name: 'Electrónica', iconName: 'music-note' },
  { id: 'jazz', name: 'Jazz', iconName: 'music-note' },
  { id: 'classical', name: 'Clásica', iconName: 'music-note' },
  { id: 'latin', name: 'Latina', iconName: 'music-note' }
];

export default CATEGORIES; 