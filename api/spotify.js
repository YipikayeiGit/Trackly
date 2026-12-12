import { handleCors, requireUser, isStrict } from './_lib/auth.js';
import { getSpotifyToken } from './_lib/tokens.js';

export default async function handler(req, res) {
  if (handleCors(req, res)) return;
  if ((await requireUser(req, res)) === false) return;

  try {
    const { action, endpoint, params } = req.method === 'GET' ? req.query : req.body || {};

    // La app pide un recurso de la API de Spotify (solo lectura) y el
    // servidor lo consulta con su propio token.
    if (action === 'api') {
      if (typeof endpoint !== 'string' || !/^\/[A-Za-z0-9/_\-?=&%.,:+!*'()~]*$/.test(endpoint) || endpoint.includes('..')) {
        return res.status(400).json({ error: 'Endpoint no válido' });
      }
      const token = await getSpotifyToken();
      const r = await fetch(`https://api.spotify.com/v1${endpoint}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (r.status === 404) return res.status(404).json(null);
      if (!r.ok) return res.status(r.status === 429 ? 429 : 502).json({ error: 'Error en Spotify', upstream: r.status });
      res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=3600');
      return res.json(await r.json());
    }

    if (action === 'search') {
      const { query, type } = params || {};
      if (!query) return res.status(400).json({ error: 'query requerido' });
      const token = await getSpotifyToken();
      const url = `https://api.spotify.com/v1/search?q=${encodeURIComponent(query)}&type=${encodeURIComponent(type || 'track')}&limit=20`;
      const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) return res.status(502).json({ error: 'Error en Spotify', upstream: r.status });
      return res.json(await r.json());
    }

    // Compatibilidad con versiones antiguas de la app. Se desactiva en modo estricto.
    if (action === 'token' && !isStrict()) {
      return res.json({ access_token: await getSpotifyToken() });
    }

    return res.status(400).json({ error: 'Acción no válida' });
  } catch (error) {
    console.error('Error en Spotify proxy:', error.message);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}
