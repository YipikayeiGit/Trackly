// Tokens de servicio (Twitch/IGDB y Spotify) obtenidos y guardados SOLO en el
// servidor. Nunca se envían a la app.
const cache = {};

async function cached(name, fetcher) {
  const entry = cache[name];
  if (entry && Date.now() < entry.expires) return entry.token;
  const { token, expiresIn } = await fetcher();
  cache[name] = { token, expires: Date.now() + Math.max(60, expiresIn - 120) * 1000 };
  return token;
}

export function getIgdbToken() {
  return cached('igdb', async () => {
    const clientId = process.env.IGDB_CLIENT_ID;
    const clientSecret = process.env.IGDB_CLIENT_SECRET;
    if (!clientId || !clientSecret) throw new Error('Credenciales de IGDB no configuradas');
    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'client_credentials',
    });
    const r = await fetch('https://id.twitch.tv/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!r.ok) throw new Error(`IGDB auth ${r.status}`);
    const d = await r.json();
    return { token: d.access_token, expiresIn: d.expires_in || 3600 };
  });
}

export function getSpotifyToken() {
  return cached('spotify', async () => {
    const clientId = process.env.SPOTIFY_CLIENT_ID;
    const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
    if (!clientId || !clientSecret) throw new Error('Credenciales de Spotify no configuradas');
    const r = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      },
      body: 'grant_type=client_credentials',
    });
    if (!r.ok) throw new Error(`Spotify auth ${r.status}`);
    const d = await r.json();
    return { token: d.access_token, expiresIn: d.expires_in || 3600 };
  });
}
