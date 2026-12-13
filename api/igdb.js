import { handleCors, requireUser, isStrict } from './_lib/auth.js';
import { getIgdbToken } from './_lib/tokens.js';

// Endpoints de IGDB que usa la app (lista cerrada).
const ALLOWED = new Set([
  'games', 'covers', 'genres', 'platforms', 'screenshots', 'artworks',
  'involved_companies', 'companies', 'game_modes', 'themes', 'release_dates',
  'search', 'popularity_primitives', 'game_videos', 'websites', 'franchises',
  'collections', 'age_ratings', 'multiquery', 'game_time_to_beats',
]);

export default async function handler(req, res) {
  if (handleCors(req, res)) return;
  if ((await requireUser(req, res)) === false) return;

  try {
    const { action, endpoint, query } = req.method === 'GET' ? req.query : req.body || {};

    // La app hace la consulta y el servidor responde con los resultados.
    if (action === 'query') {
      if (!ALLOWED.has(endpoint) || typeof query !== 'string' || query.length > 4000) {
        return res.status(400).json({ error: 'Consulta no válida' });
      }
      const token = await getIgdbToken();
      const r = await fetch(`https://api.igdb.com/v4/${endpoint}`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Client-ID': process.env.IGDB_CLIENT_ID,
          Authorization: `Bearer ${token}`,
        },
        body: query,
      });
      if (!r.ok) return res.status(r.status === 429 ? 429 : 502).json({ error: 'Error en IGDB' });
      return res.json(await r.json());
    }

    // Compatibilidad con versiones antiguas de la app (entregan el token).
    // Se desactiva automáticamente en modo estricto.
    if (action === 'token' && !isStrict()) {
      const token = await getIgdbToken();
      return res.json({ access_token: token, client_id: process.env.IGDB_CLIENT_ID });
    }

    return res.status(400).json({ error: 'Acción no válida' });
  } catch (error) {
    console.error('Error en IGDB proxy:', error.message);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}
