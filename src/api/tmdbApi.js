import { fetchFromTMDB } from '../config/secureConfig';
import { getUserRegion } from '../utils/regionUtils';
import { getCurrentLanguage } from '../i18n/i18n';

// Función para obtener el código de idioma correcto para TMDB API
const getApiLanguage = () => {
  const currentLang = getCurrentLanguage();
  // Mapear códigos de idioma a los códigos que espera TMDB
  switch (currentLang) {
    case 'es':
      return 'es-ES';
    case 'en':
      return 'en-US';
    default:
      return 'es-ES'; // Fallback por defecto
  }
};

// IDs de los proveedores de streaming en TMDB
export const PROVIDERS = {
  NETFLIX: 8,
  PRIME: 119,
  DISNEY: 337,
  HBO: 384,          // Añadir HBO
  APPLE_TV: 350      // Añadir Apple TV
};

// Función para obtener películas populares con paginación (por región del usuario)
export const getMovies = async (page = 1) => {
  try {
    const userRegion = getUserRegion();
    console.log(`[TMDB] Películas región: ${userRegion}, página: ${page}`);
    
    const data = await fetchFromTMDB('/discover/movie', {
      language: getApiLanguage(),
      sort_by: 'popularity.desc',
      watch_region: userRegion,
      page: page.toString(),
      // Añadir filtros para idiomas principales en países de habla hispana
      with_original_language: userRegion === 'ES' ? 'es|en' : 
                             ['MX', 'AR', 'CO', 'CL', 'PE', 'VE', 'EC', 'UY', 'PY', 'BO', 'CR', 'PA', 'GT', 'HN', 'SV', 'NI', 'DO', 'CU', 'PR'].includes(userRegion) ? 'es|en' :
                             userRegion === 'BR' ? 'pt|en' :
                             userRegion === 'FR' ? 'fr|en' :
                             userRegion === 'DE' ? 'de|en' :
                             userRegion === 'IT' ? 'it|en' :
                             'en' // Para otras regiones, solo inglés
    });
    
    return {
      results: data.results.map(movie => ({
        id: movie.id,
        name: movie.title,
        original_title: movie.original_title,
        background_image: `https://image.tmdb.org/t/p/w500${movie.poster_path}`,
        rating: movie.vote_average,
        vote_count: movie.vote_count,
        released: movie.release_date,
        description: movie.overview,
        genres: movie.genre_ids,
        runtime: movie.runtime,
        adult: movie.adult
      })),
      total_pages: data.total_pages,
      page: data.page
    };
  } catch (error) {
    console.error('Error en getMovies:', error);
    return { results: [], total_pages: 0, page: 1 };
  }
};

// Función para obtener películas mejor valoradas (Top Rated) con paginación
export const getTopRatedMovies = async (page = 1) => {
  try {
    const data = await fetchFromTMDB('/movie/top_rated', {
      language: getApiLanguage(),
      page: page.toString()
    });
    
    return {
      results: data.results.map(movie => ({
        id: movie.id,
        name: movie.title,
        original_title: movie.original_title,
        background_image: `https://image.tmdb.org/t/p/w500${movie.poster_path}`,
        rating: movie.vote_average,
        vote_count: movie.vote_count,
        released: movie.release_date,
        description: movie.overview,
        genres: movie.genre_ids,
        runtime: movie.runtime,
        adult: movie.adult
      })),
      total_pages: data.total_pages,
      page: data.page
    };
  } catch (error) {
    console.error('Error en getTopRatedMovies:', error);
    return { results: [], total_pages: 0, page: 1 };
  }
};

export const searchMovies = async (query) => {
  try {
    const data = await fetchFromTMDB('/search/movie', {
      query,
      language: getApiLanguage()
    });
    
    return data.results.map(movie => ({
      id: movie.id,
      name: movie.title,
      original_title: movie.original_title,
      background_image: `https://image.tmdb.org/t/p/w500${movie.poster_path}`,
      rating: movie.vote_average,
      vote_count: movie.vote_count,
      popularity: movie.popularity,
      released: movie.release_date,
      description: movie.overview,
      genres: movie.genre_ids,
      runtime: movie.runtime,
      adult: movie.adult
    }));

  } catch (error) {
    console.error('Error en searchMovies:', error);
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

// Función para obtener series populares con paginación (por región del usuario)
export const getTVShows = async (page = 1) => {
  try {
    const userRegion = getUserRegion();
    console.log(`[TMDB] Series región: ${userRegion}, página: ${page}`);
    
    // Usar trending que suele dar mejores resultados regionales
    const data = await fetchFromTMDB('/trending/tv/week', {
      language: getApiLanguage(),
      page: page.toString()
    });
    
    // Filtrar por idiomas relevantes según la región
    const allowedLanguages = userRegion === 'ES' ? ['es', 'en'] : 
                            ['MX', 'AR', 'CO', 'CL', 'PE', 'VE', 'EC', 'UY', 'PY', 'BO', 'CR', 'PA', 'GT', 'HN', 'SV', 'NI', 'DO', 'CU', 'PR'].includes(userRegion) ? ['es', 'en'] :
                            userRegion === 'BR' ? ['pt', 'en'] :
                            userRegion === 'FR' ? ['fr', 'en'] :
                                                         userRegion === 'DE' ? ['de', 'en'] :
                            userRegion === 'IT' ? ['it', 'en'] :
                            ['en']; // Para otras regiones, solo inglés
    
    // Filtrar por idioma y popularidad mínima
    const filteredResults = data.results.filter(show => 
      allowedLanguages.includes(show.original_language) && 
      (show.vote_count >= 50) // Mínimo de votos para relevancia
    );
    
    console.log(`[TMDB] Series filtradas: ${filteredResults.length} de ${data.results?.length || 0} para región ${userRegion}`);

    return {
      results: filteredResults.map(show => ({
        id: show.id,
        name: show.name,
        original_name: show.original_name,
        background_image: `https://image.tmdb.org/t/p/w500${show.poster_path}`,
        rating: show.vote_average,
        vote_count: show.vote_count,
        released: show.first_air_date,
        description: show.overview,
        genres: show.genre_ids,
        number_of_seasons: show.number_of_seasons,
        number_of_episodes: show.number_of_episodes,
        popularity: show.popularity,
        original_language: show.original_language // Añadir para depuración
      })),
      total_pages: data.total_pages,
      page: data.page
    };
  } catch (error) {
    console.error('Error en getTVShows:', error);
    return { results: [], total_pages: 0, page: 1 };
  }
};

// Función para obtener series mejor valoradas (Top Rated) con paginación
export const getTopRatedTVShows = async (page = 1) => {
  try {
    const data = await fetchFromTMDB('/tv/top_rated', {
      language: getApiLanguage(),
      page: page.toString()
    });

    return {
      results: data.results.map(show => ({
        id: show.id,
        name: show.name,
        original_name: show.original_name,
        background_image: `https://image.tmdb.org/t/p/w500${show.poster_path}`,
        rating: show.vote_average,
        vote_count: show.vote_count,
        released: show.first_air_date,
        description: show.overview,
        genres: show.genre_ids,
        number_of_seasons: show.number_of_seasons,
        number_of_episodes: show.number_of_episodes,
        popularity: show.popularity
      })),
      total_pages: data.total_pages,
      page: data.page
    };
  } catch (error) {
    console.error('Error en getTopRatedTVShows:', error);
    return { results: [], total_pages: 0, page: 1 };
  }
};

export const searchTVShows = async (query) => {
  try {
    const data = await fetchFromTMDB('/search/tv', {
      query,
      language: getApiLanguage()
    });
    
    return data.results.map(show => ({
      id: show.id,
      name: show.name,
      original_name: show.original_name,
      background_image: `https://image.tmdb.org/t/p/w500${show.poster_path}`,
      rating: show.vote_average,
      vote_count: show.vote_count,
      popularity: show.popularity,
      released: show.first_air_date,
      description: show.overview,
      genres: show.genre_ids,
      number_of_seasons: show.number_of_seasons,
      number_of_episodes: show.number_of_episodes
    }));
  } catch (error) {
    console.error('Error en searchTVShows:', error);
    return [];
  }
};

export const getTVShowDetails = async (showId) => {
  try {
    return await fetchFromTMDB(`/tv/${showId}`, {
      language: getApiLanguage()
    });
  } catch (error) {
    console.error('Error en getTVShowDetails:', error);
    return null;
  }
};

// Función para obtener los detalles completos de una serie
export const getTVDetails = async (tvId) => {
  try {
    const data = await fetchFromTMDB(`/tv/${tvId}`, {
      language: getApiLanguage(),
      append_to_response: 'credits,videos,images,recommendations,content_ratings,created_by'
    });
    
    console.log('Datos del reparto recibidos:', data.credits?.cast?.length || 0, 'actores');
    console.log('Creadores de la serie:', data.created_by?.length || 0);
    return data;
  } catch (error) {
    console.error('Error en getTVDetails:', error);
    throw error;
  }
};

export const getTVSeasons = async (tvId) => {
  try {
    // Primero obtenemos los detalles de la serie para saber cuántas temporadas tiene
    const data = await fetchFromTMDB(`/tv/${tvId}`, {
      language: getApiLanguage()
    });
    const numberOfSeasons = data.number_of_seasons;

    // Obtenemos los detalles de cada temporada
    const seasonsPromises = Array.from({ length: numberOfSeasons }, (_, i) => 
      fetchFromTMDB(`/tv/${tvId}/season/${i + 1}`, {
        language: getApiLanguage()
      })
    );

    const seasons = await Promise.all(seasonsPromises);

    // Formateamos la respuesta
    return seasons.map(season => ({
      id: season.id,
      season_number: season.season_number,
      name: season.name,
      overview: season.overview,
      episodes: season.episodes.map(episode => ({
        id: episode.id,
        episode_number: episode.episode_number,
        name: episode.name,
        overview: episode.overview,
        still_path: episode.still_path,
        air_date: episode.air_date,
      }))
    }));
  } catch (error) {
    console.error('Error en getTVSeasons:', error);
    return [];
  }
};

// Función auxiliar para obtener la fecha de hace 15 días en formato YYYY-MM-DD
const getLast15DaysDate = () => {
  const date = new Date();
  date.setDate(date.getDate() - 15);
  return date.toISOString().split('T')[0];
};

// Función para obtener películas por proveedor con paginación
export const getMoviesByProvider = async (providerId, page = 1, sortBy = 'popularity') => {
  try {
    // Determinar el criterio de ordenación
    const sortCriteria = sortBy === 'rating' ? 'vote_average.desc' : 'popularity.desc';
    const userRegion = getUserRegion();
    
    const data = await fetchFromTMDB('/discover/movie', {
      language: getApiLanguage(),
      sort_by: sortCriteria,
      with_watch_providers: providerId.toString(),
      watch_region: userRegion,
      page: page.toString(),
      ...(sortBy === 'rating' && { 'vote_count.gte': 100 }) // Mínimo de votos para rating
    });
    
    // Cambiar la lógica de mapeo de plataformas
    const platformName = {
      [PROVIDERS.NETFLIX]: 'Netflix',
      [PROVIDERS.PRIME]: 'Prime Video',
      [PROVIDERS.DISNEY]: 'Disney+',
      [PROVIDERS.HBO]: 'HBO Max',  // Asegurar el nombre correcto
      [PROVIDERS.APPLE_TV]: 'Apple TV+'
    }[providerId] || 'Streaming';

    const formattedMovies = data.results.map(movie => ({
      id: movie.id,
      name: movie.title,
      original_title: movie.original_title,
      background_image: movie.poster_path ? `https://image.tmdb.org/t/p/w500${movie.poster_path}` : null,
      rating: movie.vote_average,
      vote_count: movie.vote_count,
      released: movie.release_date,
      description: movie.overview,
      genres: movie.genre_ids,
      platforms: [platformName], // Usar el nombre mapeado
      popularity: movie.popularity
    }));
    
    return {
      results: formattedMovies,
      page: page,
      total_pages: data.total_pages
    };
  } catch (error) {
    console.error('Error obteniendo películas por proveedor:', error);
    return { results: [], total_pages: 0, page: page };
  }
};

// Función para obtener series por proveedor con paginación
export const getTVShowsByProvider = async (providerId, page = 1, sortBy = 'popularity') => {
  try {
    const platformName = {
      [PROVIDERS.NETFLIX]: 'Netflix',
      [PROVIDERS.PRIME]: 'Prime Video',
      [PROVIDERS.DISNEY]: 'Disney+',
      [PROVIDERS.HBO]: 'HBO Max',  // Nombre corregido
      [PROVIDERS.APPLE_TV]: 'Apple TV+'
    }[providerId] || 'Streaming';
    
    // Determinar el criterio de ordenación
    const sortCriteria = sortBy === 'rating' ? 'vote_average.desc' : 'popularity.desc';
    const userRegion = getUserRegion();
    
    const data = await fetchFromTMDB('/discover/tv', {
      language: getApiLanguage(),
      sort_by: sortCriteria,
      with_watch_providers: providerId.toString(),
      watch_region: userRegion,
      page: page.toString(),
      ...(sortBy === 'rating' && { 'vote_count.gte': 100 }) // Mínimo de votos para rating
    });
    
    const formattedShows = data.results.map(show => ({
      id: show.id,
      name: show.name,
      original_name: show.original_name,
      background_image: show.poster_path ? `https://image.tmdb.org/t/p/w500${show.poster_path}` : null,
      rating: show.vote_average,
      vote_count: show.vote_count,
      released: show.first_air_date,
      description: show.overview,
      genres: show.genre_ids,
      platforms: [platformName], // Usar el nombre mapeado
      popularity: show.popularity
    }));
    
    return {
      results: formattedShows,
      page: page,
      total_pages: data.total_pages
    };
  } catch (error) {
    console.error('Error obteniendo series por proveedor:', error);
    return { results: [], total_pages: 0, page: page };
  }
};

// Función para obtener los proveedores de streaming para una película específica
export const getMovieProviders = async (movieId) => {
  try {
    const data = await fetchFromTMDB(`/movie/${movieId}/watch/providers`);
    
    // Validar que existan los resultados
    if (!data || !data.results) {
      console.log(`No se encontraron proveedores para película ID: ${movieId}`);
      return [];
    }
    
    // Obtener los proveedores disponibles en España (ES) o en su defecto, en US
    const results = data.results;
    const providers = results.ES || results.US || {};
    
    // Extraer los proveedores de flatrate (suscripción)
    const flatrateProviders = providers.flatrate || [];
    
    // Obtener la URL base para los enlaces de proveedores
    const linkBase = providers.link || '';
    
    return flatrateProviders
      .filter(provider => !provider.provider_name.includes('with Ads'))
      .map(provider => ({
        id: provider.provider_id,
        name: provider.provider_name,
        logo: `https://image.tmdb.org/t/p/original${provider.logo_path}`,
        // Generar URL de referido (por ahora usamos enlaces directos)
        url: getProviderReferralUrl(provider.provider_id, linkBase, 'movie', movieId)
      }));
  } catch (error) {
    console.error('Error obteniendo proveedores de película:', error);
    return [];
  }
};

// Función para obtener los proveedores de streaming para una serie específica
export const getTVProviders = async (tvId) => {
  try {
    const data = await fetchFromTMDB(`/tv/${tvId}/watch/providers`);
    
    // Validar que existan los resultados
    if (!data || !data.results) {
      console.log(`No se encontraron proveedores para serie ID: ${tvId}`);
      return [];
    }
    
    // Obtener los proveedores disponibles en España (ES) o en su defecto, en US
    const results = data.results;
    const providers = results.ES || results.US || {};
    
    // Extraer los proveedores de flatrate (suscripción)
    const flatrateProviders = providers.flatrate || [];
    
    // Obtener la URL base para los enlaces de proveedores
    const linkBase = providers.link || '';
    
    return flatrateProviders
      .filter(provider => !provider.provider_name.includes('with Ads'))
      .map(provider => ({
        id: provider.provider_id,
        name: provider.provider_name,
        logo: `https://image.tmdb.org/t/p/original${provider.logo_path}`,
        // Generar URL de referido (por ahora usamos enlaces directos)
        url: getProviderReferralUrl(provider.provider_id, linkBase, 'tv', tvId)
      }));
  } catch (error) {
    console.error('Error obteniendo proveedores de serie:', error);
    return [];
  }
};

// Función para generar URLs de referido para cada proveedor
const getProviderReferralUrl = (providerId, baseUrl, mediaType, mediaId) => {
  // Mapeo de IDs de proveedores a sus URLs de referido
  const referralLinks = {
    // Netflix
    [PROVIDERS.NETFLIX]: {
      baseUrl: 'https://www.netflix.com/title/',
      referralParam: '?ref=app_trackly'
    },
    // Prime Video
    [PROVIDERS.PRIME]: {
      baseUrl: 'https://www.primevideo.com/detail/',
      referralParam: '?ref=app_trackly'
    },
    // Disney+
    [PROVIDERS.DISNEY]: {
      baseUrl: 'https://www.disneyplus.com/',
      referralParam: '?ref=app_trackly'
    },
    // HBO Max
    [PROVIDERS.HBO]: {
      baseUrl: 'https://www.max.com/',
      referralParam: '?ref=app_trackly'
    },
    // Apple TV+
    [PROVIDERS.APPLE_TV]: {
      baseUrl: 'https://tv.apple.com/',
      referralParam: '?ref=app_trackly'
    }
  };

  // Si tenemos un enlace específico para este proveedor
  if (referralLinks[providerId]) {
    const { baseUrl: providerBaseUrl, referralParam } = referralLinks[providerId];
    
    // Para algunos proveedores podemos construir URLs directas al contenido
    if (providerId === PROVIDERS.NETFLIX) {
      return `${providerBaseUrl}${mediaId}${referralParam}`;
    }
    
    // Para otros, usamos la URL base de JustWatch y añadimos parámetros de referido
    return `${baseUrl}${referralParam}`;
  }
  
  // Si no tenemos un enlace específico, usamos la URL base de JustWatch
  return baseUrl;
};

// Añadir esta función para obtener los detalles completos de una película
export const getMovieDetails = async (movieId) => {
  try {
    const data = await fetchFromTMDB(`/movie/${movieId}`, {
      language: getApiLanguage(),
      append_to_response: 'credits,videos,images,recommendations'
    });
    
    console.log('Datos del reparto recibidos:', data.credits?.cast?.length || 0, 'actores');
    return data;
  } catch (error) {
    console.error('Error en getMovieDetails:', error);
    throw error;
  }
};

// Función para obtener los detalles de un actor
export const getActorDetails = async (actorId) => {
  try {
    const data = await fetchFromTMDB(`/person/${actorId}`, {
      language: getApiLanguage()
    });
    
    return data;
  } catch (error) {
    console.error('Error en getActorDetails:', error);
    throw error;
  }
};

// Función para obtener la filmografía de un actor
export const getActorMovies = async (actorId, page = 1) => {
  try {
    const data = await fetchFromTMDB(`/person/${actorId}/movie_credits`, {
      language: getApiLanguage()
    });
    
    // Ordenar por popularidad (más populares primero)
    const sortedCast = data.cast.sort((a, b) => b.popularity - a.popularity);
    
    // Formatear los resultados
    const formattedMovies = sortedCast.map(movie => ({
      id: movie.id,
      name: movie.title,
      original_title: movie.original_title,
      background_image: movie.poster_path 
        ? `https://image.tmdb.org/t/p/w500${movie.poster_path}` 
        : 'https://via.placeholder.com/500x750/222222/FFFFFF?text=No+Image',
      rating: movie.vote_average,
      vote_count: movie.vote_count,
      released: movie.release_date,
      description: movie.overview,
      genres: movie.genre_ids,
      character: movie.character,
      popularity: movie.popularity
    }));
    
    return {
      results: formattedMovies,
      page: 1,
      total_pages: 1
    };
  } catch (error) {
    console.error('Error en getActorMovies:', error);
    return { results: [], page: 1, total_pages: 1 };
  }
};

// Función para obtener todos los créditos de una persona (como actor, director, guionista)
export const getPersonCredits = async (personId) => {
  try {
    const data = await fetchFromTMDB(`/person/${personId}/combined_credits`, {
      language: getApiLanguage()
    });
    
    // Agrupar créditos por ID de película/serie
    const creditsMap = new Map();
    
    // Procesar créditos como actor
    data.cast.forEach(item => {
      const key = item.id;
      if (!creditsMap.has(key)) {
        creditsMap.set(key, {
          id: item.id,
          name: item.title || item.name,
          original_title: item.original_title || item.original_name,
          background_image: item.poster_path 
            ? `https://image.tmdb.org/t/p/w500${item.poster_path}` 
            : 'https://via.placeholder.com/500x750/222222/FFFFFF?text=No+Image',
          rating: item.vote_average,
          vote_count: item.vote_count,
          released: item.release_date || item.first_air_date,
          description: item.overview,
          genres: item.genre_ids,
          popularity: item.popularity,
          media_type: item.media_type,
          roles: []
        });
      }
      creditsMap.get(key).roles.push({
        type: 'actor',
        character: item.character
      });
    });
    
    // Procesar créditos como miembro del equipo (director, guionista, etc.)
    data.crew.forEach(item => {
      const key = item.id;
      if (!creditsMap.has(key)) {
        creditsMap.set(key, {
          id: item.id,
          name: item.title || item.name,
          original_title: item.original_title || item.original_name,
          background_image: item.poster_path 
            ? `https://image.tmdb.org/t/p/w500${item.poster_path}` 
            : 'https://via.placeholder.com/500x750/222222/FFFFFF?text=No+Image',
          rating: item.vote_average,
          vote_count: item.vote_count,
          released: item.release_date || item.first_air_date,
          description: item.overview,
          genres: item.genre_ids,
          popularity: item.popularity,
          media_type: item.media_type,
          roles: []
        });
      }
      creditsMap.get(key).roles.push({
        type: 'crew',
        job: item.job
      });
    });
    
    // Convertir el Map a array y ordenar por popularidad
    const allCredits = Array.from(creditsMap.values()).sort((a, b) => b.popularity - a.popularity);
    
    return {
      results: allCredits,
      cast: data.cast,
      crew: data.crew
    };
  } catch (error) {
    console.error('Error en getPersonCredits:', error);
    return { results: [], cast: [], crew: [] };
  }
};

// Función para buscar personas (actores, directores, etc.)
export const searchPeople = async (query) => {
  try {
    const data = await fetchFromTMDB('/search/person', {
      query,
      language: getApiLanguage()
    });
    
    // Si no hay resultados, devolver array vacío
    if (!data.results || data.results.length === 0) {
      return { persons: [], credits: [] };
    }
    
    // Obtener los créditos completos para las primeras 3 personas encontradas (las más relevantes)
    const topPersons = data.results.slice(0, 3);
    const personsWithCredits = await Promise.all(
      topPersons.map(async (person) => {
        try {
          // Obtener todos los créditos de la persona
          const credits = await getPersonCredits(person.id);
          
          // Formatear los créditos
          let formattedCredits = [];
          
          if (credits && credits.results) {
            formattedCredits = credits.results
              // Mapear a formato consistente
              .map(item => {
                // Determinar el rol principal para este crédito
                let primaryRole = 'Desconocido';
                let isPrimaryDepartment = false;
                let isSelfRole = false;
                let isNarratorRole = false;
                let isDocumentary = false;
                
                // Detectar si es un documental basado en géneros o nombre
                const titleLower = (item.name || '').toLowerCase();
                const isLikelyDocumentary = 
                  titleLower.includes('documental') || 
                  titleLower.includes('documentary') || 
                  titleLower.includes('behind the scenes') || 
                  titleLower.includes('making of') ||
                  titleLower.includes('entrevista') ||
                  titleLower.includes('interview');
                
                if (item.roles && item.roles.length > 0) {
                  // Buscar primero roles que coincidan con el departamento conocido de la persona
                  const knownDepartment = person.known_for_department?.toLowerCase() || '';
                  
                  // Detectar si el rol es "Self" o similar
                  const selfRoles = item.roles.filter(role => {
                    if (role.type !== 'actor' || !role.character) return false;
                    
                    const characterLower = role.character.toLowerCase();
                    const personNameLower = person.name.toLowerCase();
                    
                    // Verificar si el personaje es exactamente el nombre del actor
                    const isExactName = characterLower === personNameLower;
                    
                    // Verificar si el personaje comienza con el nombre del actor
                    const startsWithName = characterLower.startsWith(personNameLower + ' ');
                    
                    // Verificar si el personaje es el nombre del actor seguido de un guion o dos puntos
                    const nameWithSeparator = 
                      characterLower.startsWith(personNameLower + ' - ') || 
                      characterLower.startsWith(personNameLower + ' -') || 
                      characterLower.startsWith(personNameLower + ': ') ||
                      characterLower.startsWith(personNameLower + ':');
                    
                    return (
                      characterLower === 'self' || 
                      characterLower === 'himself' ||
                      characterLower === 'herself' ||
                      isExactName ||
                      startsWithName ||
                      nameWithSeparator ||
                      characterLower.includes('as himself') ||
                      characterLower.includes('as herself') ||
                      characterLower.includes('as self') ||
                      characterLower.includes('self - ') ||
                      characterLower.includes('self -') ||
                      characterLower.includes('self:') ||
                      characterLower.includes('self (') ||
                      characterLower.includes('guest') ||
                      characterLower.includes('host') ||
                      characterLower.startsWith('self') ||
                      !characterLower // Sin personaje
                    );
                  });
                  
                  // Detectar si el rol es "Narrator" o voz
                  const narratorRoles = item.roles.filter(role => {
                    if (role.type !== 'actor' || !role.character) return false;
                    
                    const characterLower = role.character.toLowerCase();
                    return (
                      characterLower.includes('narrator') ||
                      characterLower.includes('narrador') ||
                      characterLower.includes('(voice)') ||
                      characterLower.includes('(voz)') ||
                      characterLower.includes('voice over') ||
                      characterLower.includes('voice-over') ||
                      characterLower.includes('voice of')
                    );
                  });
                  
                  if (selfRoles.length > 0) {
                    isSelfRole = true;
                  }
                  
                  if (narratorRoles.length > 0) {
                    isNarratorRole = true;
                  }
                  
                  // Buscar roles que coincidan con el departamento conocido
                  const departmentRoles = item.roles.filter(role => {
                    if (role.type === 'crew') {
                      // Para directores
                      if (knownDepartment === 'directing' && 
                          (role.job?.toLowerCase() === 'director' || 
                           role.job?.toLowerCase().includes('direct'))) {
                        return true;
                      }
                      // Para escritores/guionistas
                      if (knownDepartment === 'writing' && 
                          (role.job?.toLowerCase() === 'writer' || 
                           role.job?.toLowerCase().includes('screenplay') ||
                           role.job?.toLowerCase().includes('script'))) {
                        return true;
                      }
                      // Para productores
                      if (knownDepartment === 'production' && 
                          (role.job?.toLowerCase() === 'producer' || 
                           role.job?.toLowerCase().includes('produc'))) {
                        return true;
                      }
                      return false;
                    }
                    // Para actores (excluyendo roles como "self" y "narrator")
                    return knownDepartment === 'acting' && 
                           role.type === 'actor' && 
                           !selfRoles.includes(role) &&
                           !narratorRoles.includes(role);
                  });
                  
                  // Si encontramos roles que coinciden con el departamento conocido
                  if (departmentRoles.length > 0) {
                    isPrimaryDepartment = true;
                    primaryRole = departmentRoles[0].type === 'crew' 
                      ? departmentRoles[0].job 
                      : departmentRoles[0].character;
                  } else if (selfRoles.length > 0) {
                    // Si solo hay roles como "self", usar ese
                    primaryRole = selfRoles[0].character || 'Él mismo';
                    if (person.gender === 1) { // Si es mujer
                      primaryRole = selfRoles[0].character || 'Ella misma';
                    }
                  } else if (narratorRoles.length > 0) {
                    // Si hay roles de narrador
                    primaryRole = narratorRoles[0].character;
                  } else {
                    // Si no, usar el primer rol disponible
                    primaryRole = item.roles[0].type === 'crew' 
                      ? item.roles[0].job 
                      : item.roles[0].character;
                  }
                }
                
                // Determinar si es un documental
                isDocumentary = isLikelyDocumentary || 
                               (isSelfRole && (
                                 item.media_type === 'tv' || 
                                 titleLower.includes('show') || 
                                 titleLower.includes('live') ||
                                 titleLower.includes('awards') ||
                                 titleLower.includes('premios') ||
                                 titleLower.includes('entrevista') ||
                                 titleLower.includes('interview')
                               ));
                
                return {
                  id: item.id,
                  name: item.name,
                  background_image: item.background_image,
                  rating: item.rating,
                  vote_count: item.vote_count || 0,
                  popularity: item.popularity || 0,
                  released: item.released,
                  description: item.description,
                  genres: item.genres || [], // Agregamos los géneros aquí
                  media_type: item.media_type,
                  person_name: person.name,
                  person_id: person.id,
                  person_role: primaryRole,
                  is_primary_department: isPrimaryDepartment,
                  is_self_role: isSelfRole,
                  is_narrator_role: isNarratorRole,
                  is_documentary: isDocumentary,
                  known_for_department: person.known_for_department,
                  is_from_person: true,
                  // Valor para ordenación: 0=normal, 1=secundario (narrador), 2=terciario (self/documental)
                  sort_priority: isSelfRole || isDocumentary ? 2 : (isNarratorRole ? 1 : 0)
                };
              });
          }
          
          return {
            ...person,
            credits: formattedCredits
          };
        } catch (error) {
          console.error(`Error obteniendo créditos para ${person.name}:`, error);
          return {
            ...person,
            credits: []
          };
        }
      })
    );
    
    // Combinar todos los créditos en un solo array
    let allCredits = [];
    personsWithCredits.forEach(person => {
      if (person.credits && person.credits.length > 0) {
        allCredits = [...allCredits, ...person.credits];
      }
    });
    
    // Eliminar duplicados (puede haber películas/series en las que participaron varias personas)
    const uniqueCredits = [];
    const seenIds = new Set();
    
    allCredits.forEach(credit => {
      if (!seenIds.has(credit.id)) {
        seenIds.add(credit.id);
        uniqueCredits.push(credit);
      }
    });
    
    // Dividir los créditos en tres grupos: 
    // 1. Principales (roles normales)
    // 2. Secundarios (narradores)
    // 3. Terciarios (self/documentales)
    const mainCredits = uniqueCredits.filter(credit => 
      !credit.is_documentary && !credit.is_self_role && !credit.is_narrator_role
    );
    
    const narratorCredits = uniqueCredits.filter(credit => 
      !credit.is_documentary && !credit.is_self_role && credit.is_narrator_role
    );
    
    const selfDocCredits = uniqueCredits.filter(credit => 
      credit.is_documentary || credit.is_self_role
    );
    
    // Ordenar cada grupo por separado
    
    // Ordenar créditos principales: primero por departamento, luego por puntuación
    mainCredits.sort((a, b) => {
      // Primero por departamento principal
      if (a.is_primary_department && !b.is_primary_department) return -1;
      if (!a.is_primary_department && b.is_primary_department) return 1;
      
      // Luego por puntuación
      const ratingA = a.rating || 0;
      const ratingB = b.rating || 0;
      if (ratingA !== ratingB) return ratingB - ratingA;
      
      // Finalmente por popularidad
      return b.popularity - a.popularity;
    });
    
    // Ordenar créditos de narrador por puntuación
    narratorCredits.sort((a, b) => {
      const ratingA = a.rating || 0;
      const ratingB = b.rating || 0;
      if (ratingA !== ratingB) return ratingB - ratingA;
      
      return b.popularity - a.popularity;
    });
    
    // Ordenar créditos de self/documentales por puntuación
    selfDocCredits.sort((a, b) => {
      const ratingA = a.rating || 0;
      const ratingB = b.rating || 0;
      if (ratingA !== ratingB) return ratingB - ratingA;
      
      return b.popularity - a.popularity;
    });
    
    // Combinar los tres grupos, con los principales primero, luego narradores, y finalmente self/documentales
    const sortedCredits = [...mainCredits, ...narratorCredits, ...selfDocCredits];
    
    return {
      persons: personsWithCredits.map(person => ({
        id: person.id,
        name: person.name,
        profile_path: person.profile_path ? `https://image.tmdb.org/t/p/w500${person.profile_path}` : null,
        known_for_department: person.known_for_department,
        popularity: person.popularity
      })),
      credits: sortedCredits
    };
  } catch (error) {
    console.error('Error buscando personas:', error);
    return { persons: [], credits: [] };
  }
};

// Función para obtener películas por género específico (filtrado directo en API)
export const getMoviesByGenre = async (genreIds, page = 1, sortBy = 'popularity') => {
  try {
    const sortCriteria = sortBy === 'rating' ? 'vote_average.desc' : 'popularity.desc';
    const userRegion = getUserRegion();
    
    // Convertir array de IDs a string separado por comas
    const genreString = Array.isArray(genreIds) ? genreIds.join(',') : genreIds.toString();
    
    console.log(`[TMDB] Películas por género: ${genreString}, página: ${page}, región: ${userRegion}`);
    
    const data = await fetchFromTMDB('/discover/movie', {
      language: getApiLanguage(),
      sort_by: sortCriteria,
      with_genres: genreString, // FILTRO DIRECTO POR GÉNERO EN LA API
      watch_region: userRegion,
      page: page.toString(),
      // Filtros adicionales para mejorar calidad
      ...(sortBy === 'rating' && { 'vote_count.gte': 50 }), // Mínimo de votos para rating
      'vote_count.gte': sortBy === 'popularity' ? 10 : 50, // Mínimo de votos
      // Añadir filtros de idioma según región
      with_original_language: userRegion === 'ES' ? 'es|en' : 
                             ['MX', 'AR', 'CO', 'CL', 'PE', 'VE', 'EC', 'UY', 'PY', 'BO', 'CR', 'PA', 'GT', 'HN', 'SV', 'NI', 'DO', 'CU', 'PR'].includes(userRegion) ? 'es|en' :
                             userRegion === 'BR' ? 'pt|en' :
                             userRegion === 'FR' ? 'fr|en' :
                             userRegion === 'DE' ? 'de|en' :
                             userRegion === 'IT' ? 'it|en' :
                             'en'
    });
    
    console.log(`[TMDB] Películas encontradas por género: ${data.results?.length || 0} en página ${page}`);
    
    return {
      results: data.results.map(movie => ({
        id: movie.id,
        name: movie.title,
        original_title: movie.original_title,
        background_image: `https://image.tmdb.org/t/p/w500${movie.poster_path}`,
        rating: movie.vote_average,
        vote_count: movie.vote_count,
        released: movie.release_date,
        description: movie.overview,
        genres: movie.genre_ids,
        runtime: movie.runtime,
        adult: movie.adult,
        popularity: movie.popularity
      })),
      total_pages: data.total_pages,
      page: data.page
    };
  } catch (error) {
    console.error('Error en getMoviesByGenre:', error);
    return { results: [], total_pages: 0, page: 1 };
  }
};

// Función para obtener series por género específico (filtrado directo en API)
export const getTVShowsByGenre = async (genreIds, page = 1, sortBy = 'popularity') => {
  try {
    const sortCriteria = sortBy === 'rating' ? 'vote_average.desc' : 'popularity.desc';
    const userRegion = getUserRegion();
    
    // Convertir array de IDs a string separado por comas
    const genreString = Array.isArray(genreIds) ? genreIds.join(',') : genreIds.toString();
    
    console.log(`[TMDB] Series por género: ${genreString}, página: ${page}, región: ${userRegion}`);
    
    const data = await fetchFromTMDB('/discover/tv', {
      language: getApiLanguage(),
      sort_by: sortCriteria,
      with_genres: genreString, // FILTRO DIRECTO POR GÉNERO EN LA API
      watch_region: userRegion,
      page: page.toString(),
      // Filtros adicionales para mejorar calidad
      ...(sortBy === 'rating' && { 'vote_count.gte': 50 }), // Mínimo de votos para rating
      'vote_count.gte': sortBy === 'popularity' ? 10 : 50, // Mínimo de votos
      // Añadir filtros de idioma según región
      with_original_language: userRegion === 'ES' ? 'es|en' : 
                             ['MX', 'AR', 'CO', 'CL', 'PE', 'VE', 'EC', 'UY', 'PY', 'BO', 'CR', 'PA', 'GT', 'HN', 'SV', 'NI', 'DO', 'CU', 'PR'].includes(userRegion) ? 'es|en' :
                             userRegion === 'BR' ? 'pt|en' :
                             userRegion === 'FR' ? 'fr|en' :
                             userRegion === 'DE' ? 'de|en' :
                             userRegion === 'IT' ? 'it|en' :
                             'en'
    });
    
    console.log(`[TMDB] Series encontradas por género: ${data.results?.length || 0} en página ${page}`);
    
    // Log específico para Reality
    if (genreString.includes('10764')) {
      console.log(`📺 REALITY DIRECTO: Encontradas ${data.results?.length || 0} series Reality en página ${page}`);
      console.log(`📺 REALITY DIRECTO: Total de páginas disponibles: ${data.total_pages}`);
    }
    
    return {
      results: data.results.map(show => ({
        id: show.id,
        name: show.name,
        original_name: show.original_name,
        background_image: `https://image.tmdb.org/t/p/w500${show.poster_path}`,
        rating: show.vote_average,
        vote_count: show.vote_count,
        released: show.first_air_date,
        description: show.overview,
        genres: show.genre_ids,
        number_of_seasons: show.number_of_seasons,
        number_of_episodes: show.number_of_episodes,
        popularity: show.popularity,
        original_language: show.original_language
      })),
      total_pages: data.total_pages,
      page: data.page
    };
  } catch (error) {
    console.error('Error en getTVShowsByGenre:', error);
    return { results: [], total_pages: 0, page: 1 };
  }
}; 