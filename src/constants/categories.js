/**
 * Categorías de contenido disponibles en la aplicación
 */
export const CATEGORIES = {
  GAMES: 'GAMES',
  MOVIES: 'MOVIES',
  TV: 'TV',
  BOOKS: 'BOOKS'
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

export default CATEGORIES; 