import { handleCors, requireUser, scrubSecrets } from './_lib/auth.js';

const SECRETS = () => [process.env.TMDB_API_KEY, process.env.RAWG_API_KEY, process.env.GOOGLE_BOOKS_API_KEY, process.env.OPENCRITIC_API_KEY, process.env.NYT_API_KEY, process.env.NYT_BOOKS_API_KEY, process.env.IGDB_CLIENT_SECRET];

export default async function handler(req, res) {
  if (handleCors(req, res)) return;
  if ((await requireUser(req, res)) === false) return;

  try {
    const { endpoint, params } = req.method === 'GET' ? req.query : req.body;
    
    // Validar endpoint
    if (!endpoint || !endpoint.startsWith('/')) {
      return res.status(400).json({ error: 'Endpoint inválido' });
    }

    // Construir URL con la API key del entorno
    const apiKey = process.env.RAWG_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'API key no configurada' });
    }

    const queryParams = new URLSearchParams({
      key: apiKey,
      ...params
    });

    const url = `https://api.rawg.io/api${endpoint}?${queryParams}`;
    
    const response = await fetch(url);
    
    if (!response.ok) {
      if (response.status === 404) {
        return res.json(null);
      }
      throw new Error(`RAWG API Error: ${response.status}`);
    }

    const data = await response.json();
    res.json(scrubSecrets(data, SECRETS()));
  } catch (error) {
    console.error('Error en RAWG proxy:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
} 