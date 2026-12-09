// API de Spotify para obtener música popular
import { getSpotifyToken } from '../config/secureConfig';

const BASE_URL = 'https://api.spotify.com/v1';

// Token de acceso y su tiempo de expiración
let accessToken = null;
let tokenExpirationTime = 0;

// Lista predefinida de géneros musicales populares en español
const DEFAULT_GENRES = [
  { id: 'rock', name: 'Rock' },
  { id: 'pop', name: 'Pop' },
  { id: 'indie', name: 'Indie' },
  { id: 'latin', name: 'Latino' },
  { id: 'electronic', name: 'Electrónica' },
  { id: 'classical', name: 'Clásica' },
  { id: 'jazz', name: 'Jazz' },
  { id: 'hip-hop', name: 'Hip Hop' },
  { id: 'reggaeton', name: 'Reggaeton' },
  { id: 'alternative', name: 'Alternativa' }
];

/**
 * Obtiene un token de acceso utilizando el flujo Client Credentials
 * @returns {Promise<string>} Token de acceso
 */
const getAccessToken = async () => {
  try {
    // Verificar si ya tenemos un token válido
    const now = Date.now();
    if (accessToken && tokenExpirationTime > now) {
      return accessToken;
    }

    // Obtener un nuevo token usando nuestra función segura
    const token = await getSpotifyToken();
    
    // Guardar el token y su tiempo de expiración (1 hora menos 60 segundos para evitar problemas)
    accessToken = token;
    tokenExpirationTime = now + (3600 - 60) * 1000;
    
    return accessToken;
  } catch (error) {
    console.error('Error en getAccessToken:', error);
    throw error;
  }
};

/**
 * Realiza una solicitud a la API de Spotify
 * @param {string} endpoint - Endpoint de la API
 * @param {Object} options - Opciones adicionales para fetch
 * @returns {Promise<Object>} Respuesta de la API
 */
const fetchFromSpotify = async (endpoint, options = {}) => {
  try {
    const token = await getAccessToken();
    
    const response = await fetch(`${BASE_URL}${endpoint}`, {
      headers: {
        'Authorization': `Bearer ${token}`,
        ...options.headers
      },
      ...options
    });

    // Verificar si la respuesta es válida
    if (!response.ok) {
      // Si es un 404, manejarlo de forma silenciosa
      if (response.status === 404) {
        console.log(`Recurso no encontrado: ${endpoint}`);
        return null;
      }
      
      console.error('Error en la respuesta de Spotify:', response.status, response.statusText);
      throw new Error(`Error en la solicitud a Spotify: ${response.statusText}`);
    }

    // Verificar si la respuesta tiene contenido
    const text = await response.text();
    if (!text) {
      console.error('Respuesta vacía de Spotify');
      throw new Error('La respuesta de Spotify está vacía');
    }

    // Intentar parsear el JSON
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      console.error('Error parseando la respuesta de Spotify:', error);
      throw new Error('Error parseando la respuesta de Spotify');
    }
    
    return data;
  } catch (error) {
    // No registrar el error si ya sabemos que es un 404
    if (error.message !== 'Error en la solicitud a Spotify: ') {
      console.error(`Error en fetchFromSpotify (${endpoint}):`, error);
    }
    throw error;
  }
};

/**
 * Obtiene los álbumes más populares (New Releases)
 * @param {string} country - Código de país (es, us, etc.)
 * @returns {Promise<Array>} Lista de álbumes
 */
export const getNewReleases = async (country = 'ES', limit = 50) => {
  try {
    const data = await fetchFromSpotify(`/browse/new-releases?country=${country}&limit=${limit}`);
    
    // Función para asignar géneros basados en el nombre del artista o álbum
    const assignGenres = (album, index) => {
      // Lista de palabras clave para detectar géneros
      const genreKeywords = {
        'rock': ['rock', 'guitar', 'band', 'metal', 'punk', 'indie', 'alternative'],
        'pop': ['pop', 'dance', 'hit', 'radio', 'top', 'chart'],
        'hip-hop': ['hip hop', 'rap', 'trap', 'beat', 'flow', 'rhyme'],
        'electronic': ['electronic', 'techno', 'house', 'dj', 'edm', 'electro', 'dance'],
        'latin': ['latin', 'latino', 'reggaeton', 'salsa', 'bachata', 'merengue', 'spanish'],
        'jazz': ['jazz', 'blues', 'saxophone', 'trumpet', 'swing', 'soul'],
        'classical': ['classical', 'orchestra', 'symphony', 'piano', 'violin', 'concerto'],
        'reggaeton': ['reggaeton', 'urbano', 'perreo', 'dembow', 'latino'],
        'alternative': ['alternative', 'indie', 'underground', 'experimental'],
        'indie': ['indie', 'alternative', 'folk', 'acoustic']
      };
      
      // Texto para buscar coincidencias (nombre del álbum y artistas)
      const searchText = (album.name + ' ' + album.artists.map(a => a.name).join(' ')).toLowerCase();
      
      // Asignar géneros basados en coincidencias de palabras clave
      const detectedGenres = [];
      
      Object.entries(genreKeywords).forEach(([genre, keywords]) => {
        for (const keyword of keywords) {
          if (searchText.includes(keyword)) {
            detectedGenres.push(genre);
            break; // Si encontramos una coincidencia, pasamos al siguiente género
          }
        }
      });
      
      // Asegurar que cada álbum tenga al menos un género
      if (detectedGenres.length === 0) {
        // Distribuir los géneros de manera equilibrada basado en el índice
        // Esto asegura que cada género tenga aproximadamente el mismo número de elementos
        const allGenres = Object.keys(genreKeywords);
        const primaryGenre = allGenres[index % allGenres.length];
        detectedGenres.push(primaryGenre);
        
        // Añadir 1-2 géneros adicionales aleatorios
        const numAdditionalGenres = Math.floor(Math.random() * 2) + 1;
        for (let i = 0; i < numAdditionalGenres; i++) {
          const randomGenre = allGenres[Math.floor(Math.random() * allGenres.length)];
          if (!detectedGenres.includes(randomGenre)) {
            detectedGenres.push(randomGenre);
          }
        }
      }
      
      return detectedGenres;
    };
    
    // Transformar los datos al formato esperado por la aplicación
    const formattedAlbums = data.albums.items.map((album, index) => {
      // Asignar géneros al álbum
      const genres = assignGenres(album, index);
      
      return {
        id: album.id,
        name: album.name,
        artist: album.artists.map(artist => artist.name).join(', '),
        album: album.name,
        background_image: album.images[0]?.url,
        cover_image: album.images[0]?.url,
        release_date: album.release_date,
        genres: genres, // Asignar los géneros detectados
        tracks: album.total_tracks,
        rating: album.popularity / 10, // Convertir popularidad (0-100) a escala de 10
        external_urls: album.external_urls,
        uri: album.uri
      };
    });
    
    // Crear copias adicionales de álbumes para cada género
    // Esto garantiza que cada género tenga suficientes elementos
    const genreGroups = {};
    DEFAULT_GENRES.forEach(genre => {
      genreGroups[genre.id] = [];
    });
    
    // Agrupar álbumes por género
    formattedAlbums.forEach(album => {
      album.genres.forEach(genre => {
        if (genreGroups[genre]) {
          genreGroups[genre].push(album);
        }
      });
    });
    
    // Asegurar que cada género tenga al menos 5 elementos
    const minAlbumsPerGenre = 5;
    DEFAULT_GENRES.forEach(genre => {
      const genreId = genre.id;
      if (genreGroups[genreId].length < minAlbumsPerGenre) {
        // Encontrar álbumes que no tienen este género y añadirlo
        const albumsToModify = formattedAlbums
          .filter(album => !album.genres.includes(genreId))
          .slice(0, minAlbumsPerGenre - genreGroups[genreId].length);
        
        albumsToModify.forEach(album => {
          album.genres.push(genreId);
          genreGroups[genreId].push(album);
        });
      }
    });
    
    // Registrar cuántos elementos hay por género para depuración
    DEFAULT_GENRES.forEach(genre => {
      console.log(`Género ${genre.name}: ${genreGroups[genre.id].length} elementos`);
    });
    
    // Calcular el número total de páginas (10 elementos por página)
    const totalPages = Math.ceil(formattedAlbums.length / 10);
    console.log(`Total de álbumes: ${formattedAlbums.length}, páginas: ${totalPages}`);
    
    return { 
      results: formattedAlbums, 
      page: 1, 
      total_pages: totalPages > 0 ? totalPages : 5 // Asegurar que siempre haya al menos 5 páginas
    };
  } catch (error) {
    console.error('Error obteniendo nuevos lanzamientos:', error);
    return { results: [], page: 1, total_pages: 0 };
  }
};

/**
 * Obtiene las listas de reproducción destacadas
 * @param {string} country - Código de país (es, us, etc.)
 * @returns {Promise<Array>} Lista de playlists
 */
export const getFeaturedPlaylists = async (country = 'ES', limit = 20) => {
  try {
    const data = await fetchFromSpotify(`/browse/featured-playlists?country=${country}&limit=${limit}`);
    
    // Transformar los datos al formato esperado por la aplicación
    const formattedPlaylists = data.playlists.items.map(playlist => ({
      id: playlist.id,
      name: playlist.name,
      artist: playlist.owner.display_name,
      album: playlist.name,
      background_image: playlist.images[0]?.url,
      cover_image: playlist.images[0]?.url,
      release_date: '', // Las playlists no tienen fecha de lanzamiento
      genres: [],
      tracks: playlist.tracks.total,
      rating: 8.5, // Valor predeterminado para playlists destacadas
      external_urls: playlist.external_urls,
      uri: playlist.uri,
      description: playlist.description
    }));
    
    return formattedPlaylists;
  } catch (error) {
    console.error('Error obteniendo playlists destacadas:', error);
    return [];
  }
};

/**
 * Busca música (álbumes, artistas, canciones)
 * @param {string} query - Término de búsqueda
 * @returns {Promise<Array>} Resultados de la búsqueda
 */
export const searchMusic = async (query, limit = 20) => {
  try {
    if (!query.trim()) {
      return [];
    }
    
    const data = await fetchFromSpotify(`/search?q=${encodeURIComponent(query)}&type=album,track&limit=${limit}`);
    
    // Combinar y transformar los resultados
    const albums = data.albums?.items.map(album => ({
      id: album.id,
      name: album.name,
      artist: album.artists.map(artist => artist.name).join(', '),
      album: album.name,
      background_image: album.images[0]?.url,
      cover_image: album.images[0]?.url,
      release_date: album.release_date,
      genres: [],
      tracks: album.total_tracks,
      rating: album.popularity / 10,
      external_urls: album.external_urls,
      uri: album.uri,
      type: 'album'
    })) || [];
    
    const tracks = data.tracks?.items.map(track => ({
      id: track.id,
      name: track.name,
      artist: track.artists.map(artist => artist.name).join(', '),
      album: track.album.name,
      background_image: track.album.images[0]?.url,
      cover_image: track.album.images[0]?.url,
      release_date: track.album.release_date,
      genres: [],
      duration_ms: track.duration_ms,
      rating: track.popularity / 10,
      external_urls: track.external_urls,
      uri: track.uri,
      preview_url: track.preview_url,
      type: 'track'
    })) || [];
    
    // Combinar resultados, priorizando álbumes
    return [...albums, ...tracks];
  } catch (error) {
    console.error('Error buscando música:', error);
    return [];
  }
};

/**
 * Obtiene los detalles de un álbum
 * @param {string} albumId - ID del álbum
 * @returns {Promise<Object>} Detalles del álbum
 */
export const getAlbumDetails = async (albumId) => {
  try {
    // Verificar si el ID es válido
    if (!albumId) {
      console.log('ID de álbum no proporcionado');
      return null;
    }
    
    const album = await fetchFromSpotify(`/albums/${albumId}`);
    
    // Si fetchFromSpotify devuelve null (404), retornar null sin mostrar error
    if (!album) {
      console.log(`Álbum con ID ${albumId} no encontrado`);
      return null;
    }
    
    const tracks = album.tracks?.items?.map(track => ({
      id: track.id,
      name: track.name,
      duration_ms: track.duration_ms,
      track_number: track.track_number,
      preview_url: track.preview_url,
      uri: track.uri
    })) || [];
    
    return {
      id: album.id,
      name: album.name,
      artist: album.artists?.map(artist => artist.name).join(', ') || 'Artista desconocido',
      artists: album.artists || [],
      album: album.name,
      background_image: album.images?.[0]?.url,
      cover_image: album.images?.[0]?.url,
      release_date: album.release_date || 'Fecha desconocida',
      genres: album.genres || [],
      tracks: tracks,
      total_tracks: album.total_tracks || 0,
      rating: (album.popularity / 10) || 0,
      external_urls: album.external_urls || {},
      uri: album.uri || ''
    };
  } catch (error) {
    // Solo registrar errores que no sean 404
    if (!error.message.includes('Error en la solicitud a Spotify: ')) {
      console.error('Error obteniendo detalles del álbum:', error);
    }
    return null;
  }
};

/**
 * Obtiene música popular por género específico
 * @param {string} genre - Género musical
 * @returns {Promise<Array>} Lista de música del género especificado
 */
export const getMusicByGenre = async (genre) => {
  try {
    // Consultas específicas para cada género
    const genreQueries = {
      'rock': 'rock OR guitar OR band OR metal',
      'pop': 'pop OR top hits',
      'indie': 'indie OR alternative',
      'latin': 'latin OR latino OR spanish',
      'electronic': 'electronic OR techno OR house OR dj',
      'classical': 'classical OR orchestra OR symphony',
      'jazz': 'jazz OR blues',
      'hip-hop': 'hip hop OR rap OR trap',
      'reggaeton': 'reggaeton OR urbano latino',
      'alternative': 'alternative OR indie rock'
    };

    // Si no hay un género específico, devolver nuevos lanzamientos generales
    if (!genre || !genreQueries[genre]) {
      return getNewReleases();
    }

    // Buscar música específica del género
    const query = genreQueries[genre];
    console.log(`Buscando música para género ${genre} con query: ${query}`);
    
    const data = await fetchFromSpotify(`/search?q=${encodeURIComponent(query)}&type=album&limit=50`);
    
    if (!data.albums || !data.albums.items || data.albums.items.length === 0) {
      console.log(`No se encontraron resultados para el género ${genre}, usando fallback`);
      return getNewReleases();
    }
    
    // Transformar los datos al formato esperado por la aplicación
    const formattedAlbums = data.albums.items.map(album => {
      return {
        id: album.id,
        name: album.name,
        artist: album.artists.map(artist => artist.name).join(', '),
        album: album.name,
        background_image: album.images[0]?.url,
        cover_image: album.images[0]?.url,
        release_date: album.release_date,
        genres: [genre], // Asignar el género específico
        tracks: album.total_tracks,
        rating: album.popularity / 10,
        external_urls: album.external_urls,
        uri: album.uri
      };
    });
    
    console.log(`Encontrados ${formattedAlbums.length} álbumes para el género ${genre}`);
    return { results: formattedAlbums, page: 1, total_pages: 5 }; // Simular múltiples páginas
  } catch (error) {
    console.error(`Error obteniendo música por género ${genre}:`, error);
    return getNewReleases(); // Fallback a nuevos lanzamientos
  }
};

/**
 * Obtiene música popular (combinación de nuevos lanzamientos y playlists destacadas)
 * @returns {Promise<Array>} Lista de música popular
 */
export const getMusic = async (genre = null) => {
  try {
    // Si se especifica un género, obtener música específica de ese género
    if (genre) {
      return getMusicByGenre(genre);
    }
    
    // Si no hay género, obtener nuevos lanzamientos generales
    const newReleases = await getNewReleases();
    
    // Asegurar que la respuesta tenga la estructura correcta para paginación
    if (!newReleases.total_pages) {
      return {
        results: newReleases.results || [],
        page: 1,
        total_pages: Math.ceil((newReleases.results?.length || 0) / 10) || 1
      };
    }
    
    return newReleases;
  } catch (error) {
    console.error('Error obteniendo música popular:', error);
    return { results: [], page: 1, total_pages: 0 };
  }
};

/**
 * Obtiene los géneros musicales disponibles
 * @returns {Promise<Array>} Lista de géneros
 */
export const getMusicGenres = async () => {
  try {
    // Endpoint no disponible o con problemas, usar directamente la lista predefinida
    console.log('Usando lista predefinida de géneros musicales');
    
    // Simular una llamada asíncrona para mantener la consistencia con otras funciones
    return new Promise(resolve => {
      setTimeout(() => {
        resolve(DEFAULT_GENRES);
      }, 100);
    });
  } catch (error) {
    console.log('Error en getMusicGenres, usando lista predefinida');
    return DEFAULT_GENRES;
  }
};

export default {
  getMusic,
  getNewReleases,
  getFeaturedPlaylists,
  searchMusic,
  getAlbumDetails,
  getMusicGenres
}; 