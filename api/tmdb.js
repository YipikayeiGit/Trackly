import { handleCors, requireUser, scrubSecrets } from './_lib/auth.js';

const SECRETS = () => [process.env.TMDB_API_KEY, process.env.RAWG_API_KEY, process.env.GOOGLE_BOOKS_API_KEY, process.env.OPENCRITIC_API_KEY, process.env.NYT_API_KEY, process.env.NYT_BOOKS_API_KEY, process.env.IGDB_CLIENT_SECRET];

export default async function handler(req, res) {
  if (handleCors(req, res)) return;
  if ((await requireUser(req, res)) === false) return;

  // Cachear en el CDN de Vercel (solo aplica a GET): contenido público de
  // TMDB, no cambia segundo a segundo. 30 min fresco, hasta 1h sirviendo
  // versión anterior mientras se revalida en segundo plano.
  if (req.method === 'GET') {
    res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=3600');
  }

  try {
    const { endpoint, params: rawParams } = req.method === 'GET' ? req.query : req.body;

    // Validar endpoint
    if (!endpoint || !endpoint.startsWith('/')) {
      return res.status(400).json({ error: 'Endpoint inválido' });
    }

    // En GET, params llega como string JSON (los query params son siempre
    // strings); en POST ya llega como objeto
    const params = typeof rawParams === 'string' ? JSON.parse(rawParams || '{}') : (rawParams || {});

    // Construir URL con la API key del entorno
    const apiKey = process.env.TMDB_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'API key no configurada' });
    }

    const queryParams = new URLSearchParams({
      api_key: apiKey,
      ...params
    });

    const url = `https://api.themoviedb.org/3${endpoint}?${queryParams}`;
    
    const response = await fetch(url);
    
    if (!response.ok) {
      if (response.status === 404) {
        return res.json(endpoint.includes('search') ? { results: [] } : null);
      }
      throw new Error(`TMDB API Error: ${response.status}`);
    }

    const data = await response.json();
    res.json(scrubSecrets(data, SECRETS()));
  } catch (error) {
    console.error('Error en TMDB proxy:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
} 