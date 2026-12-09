import { useState, useEffect, useCallback } from 'react';
import { getGames as getIGDBGames } from '../api/igdbApi';
import { getMovies, getTVShows, getMoviesByProvider, getTVShowsByProvider } from '../api/tmdbApi';
import { getBooks } from '../api/googleBooksApi';
import { getMusic } from '../api/spotifyApi';
import { PROVIDERS } from '../api/tmdbApi';

/**
 * Hook personalizado para cargar contenido dinámicamente
 * Gestiona el estado de carga, paginación, errores y refresco
 * 
 * @param {Function} fetchFunction - Función para obtener los datos (debe aceptar un parámetro page)
 * @param {Object} options - Opciones de configuración
 * @param {number} options.initialPage - Página inicial (por defecto 1)
 * @param {number} options.itemsPerPage - Elementos por página (por defecto 20)
 * @param {boolean} options.loadOnMount - Si debe cargar datos al montar el componente (por defecto true)
 * @param {Function} options.processData - Función opcional para procesar los datos recibidos
 * @returns {Object} Estado y funciones para gestionar la carga de contenido
 */
const useContentLoader = (
  fetchFunction,
  {
    initialPage = 1,
    itemsPerPage = 20,
    loadOnMount = true,
    processData = null
  } = {}
) => {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(initialPage);
  const [hasMore, setHasMore] = useState(true);
  const [initialized, setInitialized] = useState(false);

  /**
   * Carga datos usando la función proporcionada
   * @param {number} pageToLoad - Página a cargar
   * @param {boolean} refresh - Si es un refresco (resetea los datos)
   */
  const loadData = useCallback(async (pageToLoad = initialPage, refresh = false) => {
    try {
      if (refresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      
      setError(null);
      
      // Obtener datos usando la función proporcionada
      const result = await fetchFunction(pageToLoad);
      
      // Procesar los datos si se proporciona una función de procesamiento
      const processedData = processData ? processData(result) : result;
      
      // Determinar si hay más datos para cargar
      const newHasMore = processedData.length >= itemsPerPage;
      
      // Actualizar el estado con los nuevos datos
      if (refresh) {
        setData(processedData);
      } else {
        setData(prevData => [...prevData, ...processedData]);
      }
      
      setPage(pageToLoad);
      setHasMore(newHasMore);
      setInitialized(true);
    } catch (err) {
      console.error('Error cargando datos:', err);
      setError(err.message || 'Error al cargar los datos');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fetchFunction, initialPage, itemsPerPage, processData]);

  /**
   * Carga la siguiente página de datos
   */
  const loadMore = useCallback(() => {
    if (loading || !hasMore) return;
    
    loadData(page + 1);
  }, [loading, hasMore, page, loadData]);

  /**
   * Refresca los datos (vuelve a la página inicial)
   */
  const refresh = useCallback(() => {
    loadData(initialPage, true);
  }, [initialPage, loadData]);

  /**
   * Reinicia el estado del contenido
   */
  const reset = useCallback(() => {
    setData([]);
    setPage(initialPage);
    setHasMore(true);
    setError(null);
    setInitialized(false);
  }, [initialPage]);

  // Efecto para cargar datos iniciales si loadOnMount es true
  useEffect(() => {
    if (loadOnMount && !initialized) {
      loadData(initialPage);
    }
  }, [loadOnMount, initialized, initialPage, loadData]);

  return {
    data,          // Datos cargados
    loading,       // Estado de carga
    refreshing,    // Estado de refresco
    error,         // Error si existe
    hasMore,       // Si hay más datos para cargar
    loadMore,      // Función para cargar más datos
    refresh,       // Función para refrescar datos
    reset,         // Función para reiniciar el estado
    initialized    // Si se ha inicializado la carga
  };
};

export default useContentLoader; 