import { fetchFromRAWG } from '../config/secureConfig';

// Función para obtener juegos
export const getGames = async (page = 1) => {
  try {
    console.log(`Solicitando página ${page} de juegos...`);
    
    // Rango de fechas del último mes
    const lastMonthDate = getLastMonthDate();
    const currentDate = getCurrentDate();

    // Llamar a nuestra función segura
    const data = await fetchFromRAWG('/games', {
      ordering: '-rating,-added',
      dates: `${lastMonthDate},${currentDate}`,
      page_size: '20',
      page: page.toString()
    });
    
    // Verificar si tenemos datos válidos de la API
    if (!data) {
      console.log('No se recibieron datos de la API RAWG');
      return { results: [], page: 1, total_pages: 1 };
    }
    
    // Asegurar que results es un array
    if (!data.results || !Array.isArray(data.results)) {
      console.log('La respuesta de la API no contiene un array de resultados');
      return { results: [], page: 1, total_pages: 1 };
    }

    // Mapear los juegos para tener la estructura correcta
    const formattedGames = data.results.map(game => ({
      id: game.id,
      name: game.name || 'Sin nombre',
      background_image: game.background_image || 'https://via.placeholder.com/300x200?text=No+Image',
      rating: game.rating || 0,
      ratings_count: game.ratings_count || 0,
      released: game.released || 'Fecha desconocida',
      metacritic: game.metacritic || 0,
      platforms: game.platforms || [],
      genres: game.genres || [],
      description_raw: 'Cargando descripción...',
      screenshots: [],
      website: '',
      esrb_rating: game.esrb_rating || { name: 'Not Rated' },
      developers: game.developers || [],
      playtime: game.playtime || 0
    }));

    // Calcular el número total de páginas
    const totalPages = data.count ? Math.ceil(data.count / 20) : 1;
    
    console.log(`Devolviendo página ${page} de ${totalPages} con ${formattedGames.length} juegos`);

    return {
      results: formattedGames,
      page: parseInt(data.page) || page,
      total_pages: totalPages
    };
  } catch (error) {
    console.error('Error fetching games:', error);
    return { results: [], page: 1, total_pages: 1 };
  }
};

// Función para obtener detalles adicionales de un juego específico
export const getGameDetails = async (gameId) => {
  try {
    console.log(`[RAWG API] Solicitando detalles para juego ID: ${gameId}`);
    
    // Llamar a nuestra función segura
    const data = await fetchFromRAWG(`/games/${gameId}`);
    
    console.log(`[RAWG API] Respuesta recibida para juego ${gameId}:`, data ? 'Datos obtenidos' : 'Sin datos');
    
    // Verificar si los datos son nulos (juego no encontrado)
    if (!data) {
      console.log(`[RAWG API] Juego con ID ${gameId} no encontrado en RAWG`);
      return null;
    }
    
    console.log(`[RAWG API] Procesando datos del juego: ${data.name}`);
    console.log(`[RAWG API] - Descripción disponible: ${!!data.description_raw}`);
    console.log(`[RAWG API] - Fecha de lanzamiento: ${data.released}`);
    console.log(`[RAWG API] - Rating: ${data.rating}`);
    console.log(`[RAWG API] - Plataformas: ${data.platforms?.length || 0}`);
    console.log(`[RAWG API] - Géneros: ${data.genres?.length || 0}`);
    console.log(`[RAWG API] - Desarrolladores: ${data.developers?.length || 0}`);
    
    // Crear un objeto con los datos del juego
    const gameDetails = {
      id: data.id,
      name: data.name || 'Juego sin nombre',
      description_raw: data.description_raw || data.description || 'No hay descripción disponible.',
      background_image: data.background_image || null,
      released: data.released || 'Fecha desconocida',
      rating: data.rating || 0,
      metacritic: data.metacritic || 0,
      platforms: Array.isArray(data.platforms) ? data.platforms.map(p => p.platform?.name).filter(Boolean) : [],
      genres: Array.isArray(data.genres) ? data.genres.map(g => g.name).filter(Boolean) : [],
      developers: Array.isArray(data.developers) ? data.developers.map(d => d.name).filter(Boolean) : [],
      screenshots: Array.isArray(data.screenshots) ? data.screenshots : [],
      website: data.website || '',
      esrb_rating: data.esrb_rating || { name: 'Not Rated' }
    };
    
    console.log(`[RAWG API] Datos procesados del juego ${gameId}:`, gameDetails);
    
    return gameDetails;
  } catch (error) {
    console.error(`[RAWG API] Error obteniendo detalles del juego ${gameId}:`, error);
    // Devolver null para indicar que no se pudieron obtener los datos
    return null;
  }
};

export const searchGames = async (query) => {
  try {
    // Primero buscamos coincidencias exactas
    const exactData = await fetchFromRAWG('/games', {
      search_exact: 'true',
      search: query,
      page_size: '20',
      ordering: '-released'
    });
    
    // Luego buscamos coincidencias parciales
    const partialData = await fetchFromRAWG('/games', {
      search: query,
      page_size: '20',
      ordering: '-metacritic'
    });

    // Verificar si las respuestas son válidas
    if (!exactData || !partialData) {
      console.error('Error en la búsqueda de juegos: respuesta incompleta de la API');
      return [];
    }

    // Asegurar que results es un array, incluso si la API no lo devuelve
    const exactResults = Array.isArray(exactData.results) ? exactData.results : [];
    const partialResults = Array.isArray(partialData.results) ? partialData.results : [];

    // Combinar resultados, eliminando duplicados
    const combinedResults = [
      // Coincidencias exactas ordenadas por fecha de lanzamiento
      ...exactResults,
      // Coincidencias parciales ordenadas por metacritic
      ...partialResults.filter(game => 
        !exactResults.some(exactGame => exactGame.id === game.id)
      )
    ];

    // Si no hay resultados, devolver array vacío
    if (combinedResults.length === 0) {
      return [];
    }

    // Obtener detalles para todos los juegos
    const gamesWithDetails = await Promise.all(
      combinedResults.map(async (game) => {
        try {
          const details = await getGameDetails(game.id);
          
          // Si no se pudieron obtener detalles, usar datos básicos
          if (!details) {
            return {
              id: game.id,
              name: game.name || 'Juego sin nombre',
              background_image: game.background_image || null,
              rating: game.rating || 0,
              ratings_count: game.ratings_count || 0,
              metacritic: game.metacritic || 0,
              released: game.released || 'Fecha desconocida',
              playtime: game.playtime || 0,
              platforms: game.platforms || [],
              genres: game.genres || [],
              description_raw: 'No hay descripción disponible.',
              developers: [],
            };
          }
          
          return {
            id: game.id,
            name: game.name || details.name || 'Juego sin nombre',
            background_image: game.background_image || details.background_image || null,
            rating: game.rating || details.rating || 0,
            ratings_count: game.ratings_count || 0,
            metacritic: game.metacritic || details.metacritic || 0,
            released: game.released || details.released || 'Fecha desconocida',
            playtime: game.playtime || 0,
            platforms: game.platforms || details.platforms || [],
            genres: game.genres || details.genres || [],
            description_raw: details.description_raw || 'No hay descripción disponible.',
            developers: details.developers || [],
          };
        } catch (error) {
          console.error(`Error obteniendo detalles para juego ${game.id}:`, error);
          // En caso de error, devolver datos básicos
          return {
            id: game.id,
            name: game.name || 'Juego sin nombre',
            background_image: game.background_image || null,
            rating: game.rating || 0,
            released: game.released || 'Fecha desconocida',
            description_raw: 'No hay descripción disponible.',
            developers: []
          };
        }
      })
    );

    return gamesWithDetails;

  } catch (error) {
    console.error('Error searching games:', error);
    return [];
  }
};

// Función para calcular la relevancia
const calculateRelevance = (name, searchTerms) => {
  let score = 0;
  const words = name.split(' ');

  // Coincidencia exacta con el nombre completo
  if (name === searchTerms.join(' ')) {
    return 1000;
  }

  // Coincidencia con el inicio del nombre
  if (name.startsWith(searchTerms.join(' '))) {
    return 900;
  }

  // Coincidencia con todas las palabras en orden
  if (searchTerms.every((term, index) => 
    words.slice(index).join(' ').startsWith(term))) {
    return 800;
  }

  // Contar coincidencias de palabras individuales
  searchTerms.forEach(term => {
    words.forEach(word => {
      if (word === term) score += 100;  // Coincidencia exacta de palabra
      else if (word.startsWith(term)) score += 50;  // Palabra comienza con el término
      else if (word.includes(term)) score += 10;  // Palabra contiene el término
    });
  });

  return score;
};

// Funciones auxiliares para fechas
const getCurrentDate = () => {
  const date = new Date();
  return date.toISOString().split('T')[0];
};

const getLastMonthDate = () => {
  const date = new Date();
  date.setMonth(date.getMonth() - 1);
  return date.toISOString().split('T')[0];
};

const getOneYearAgoDate = () => {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 1);
  return date.toISOString().split('T')[0];
};
