// Datos del catálogo con una forma común para las pantallas nuevas
// (Inicio, Buscar y Ficha), sea película, serie, juego o libro.
import { fetchFromTMDB } from '../config/secureConfig';
import { getMovieDetails, getTVDetails, getMovieProviders, getTVProviders, getTVSeasons, searchMovies, searchTVShows, getMoviesByProvider, getTVShowsByProvider, PROVIDERS } from '../api/tmdbApi';
import { getGames as getIGDBGames, searchGames as searchIGDBGames, getGameDetails as getIGDBGameDetails } from '../api/igdbApi';
import { getBookDetails, searchBooks } from '../api/googleBooksApi';
import { getBestsellers } from '../api/nytimesApi';
import { imageUrl } from '../config/theme';

const LANG = 'es-ES';

// Los ids de actividades antiguas vienen como fb-game-123 o fb-uid-123
export const realId = (id) => {
  if (typeof id !== 'string') return id;
  const m = id.match(/^fb-(game|movie|tv|book|music)-(.+)$/);
  if (m) return m[2];
  if (id.startsWith('fb-')) {
    const parts = id.split('-');
    if (parts.length >= 3) return parts.slice(2).join('-');
  }
  return id;
};

const year = (d) => String(d || '').slice(0, 4).replace(/[^0-9]/g, '');

// Elemento ligero para carruseles y listas
export const toCard = (type, x) => {
  if (!x) return null;
  return {
    type,
    id: x.id,
    title: String(x.title || x.name || 'Sin título'),
    year: year(x.release_date || x.first_air_date || x.released || x.publishedDate),
    image: imageUrl(x.poster_path, 'w342') || imageUrl(x.background_image) || imageUrl(x.image) || null,
    backdrop: imageUrl(x.backdrop_path, 'w780') || (Array.isArray(x.screenshots) ? x.screenshots[0] : null) || null,
    rating: Number(x.vote_average || (x.rating > 10 ? x.rating / 10 : x.rating) || 0) || null,
    raw: x,
  };
};

// ---------- Tendencias ----------
export const getTrending = async (type) => {
  try {
    if (type === 'movie' || type === 'tv') {
      const d = await fetchFromTMDB(`/trending/${type}/week`, { language: LANG });
      return (d?.results || []).map((x) => toCard(type, x)).filter((c) => c && c.image);
    }
    if (type === 'game') {
      const g = await getIGDBGames(1, 20);
      const list = Array.isArray(g) ? g : g?.results || [];
      return list.map((x) => toCard('game', x)).filter((c) => c && c.image);
    }
    if (type === 'book') {
      const b = await getBestsellers();
      return (b?.results || []).map((x) => toCard('book', x)).filter((c) => c && c.image);
    }
  } catch (e) { /* sin tendencias de esa categoría */ }
  return [];
};

// "Porque viste X": recomendaciones de TMDB a partir de algo que terminaste
export const getBecauseYouWatched = async (type, id) => {
  if (type !== 'movie' && type !== 'tv') return [];
  try {
    const d = await fetchFromTMDB(`/${type}/${realId(id)}/recommendations`, { language: LANG });
    return (d?.results || []).map((x) => toCard(type, x)).filter((c) => c && c.image);
  } catch (e) {
    return [];
  }
};

// ---------- Por plataforma (lo que había en el Inicio antiguo) ----------
export const STREAMING = [
  { id: PROVIDERS.NETFLIX, label: 'Netflix' },
  { id: PROVIDERS.PRIME, label: 'Prime Video' },
  { id: PROVIDERS.DISNEY, label: 'Disney+' },
  { id: PROVIDERS.HBO, label: 'Max' },
  { id: PROVIDERS.APPLE_TV, label: 'Apple TV+' },
];
export const getByProvider = async (type, providerId) => {
  try {
    const r = type === 'movie' ? await getMoviesByProvider(providerId, 1, 'popularity') : await getTVShowsByProvider(providerId, 1, 'popularity');
    return (r?.results || (Array.isArray(r) ? r : [])).map((x) => toCard(type, x)).filter((c) => c && c.image);
  } catch (e) {
    return [];
  }
};

// ---------- Búsqueda ----------
export const searchCatalog = async (type, q) => {
  try {
    if (type === 'movie') return (await searchMovies(q)).map((x) => toCard('movie', x));
    if (type === 'tv') return (await searchTVShows(q)).map((x) => toCard('tv', x));
    if (type === 'game') {
      const r = await searchIGDBGames(q, 20);
      return (Array.isArray(r) ? r : r?.results || []).map((x) => toCard('game', x));
    }
    if (type === 'book') return (await searchBooks(q)).map((x) => toCard('book', x));
  } catch (e) { /* nada */ }
  return [];
};

// ---------- Ficha ----------
const pickVideos = (videos) => (videos || [])
  .filter((v) => v && v.site === 'YouTube' && v.key)
  .sort((a, b) => {
    const s = (v) => (v.type === 'Trailer' ? 4 : v.type === 'Teaser' ? 2 : 0) + (v.official ? 1 : 0) + (v.iso_639_1 === 'es' ? 3 : 0);
    return s(b) - s(a);
  })
  .map((v) => ({ key: v.key, name: v.name }));

const fmtRuntime = (min) => {
  if (!min) return '';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h ${m ? `${m} min` : ''}`.trim() : `${m} min`;
};

export const getDetails = async (type, base) => {
  const id = realId(base?.id);
  const fallback = { ...base, id };

  if (type === 'movie' || type === 'tv') {
    const isMovie = type === 'movie';
    const [d, providers] = await Promise.all([
      (isMovie ? getMovieDetails(id) : getTVDetails(id)).catch(() => null),
      (isMovie ? getMovieProviders(id) : getTVProviders(id)).catch(() => []),
    ]);
    const raw = d ? { ...fallback, ...d, id } : fallback;
    let videos = pickVideos(d?.videos?.results);
    if (!videos.length) {
      try {
        const v = await fetchFromTMDB(`/${type}/${id}/videos`, { language: LANG, include_video_language: 'es,en,null' });
        videos = pickVideos(v?.results);
      } catch (e) { /* sin tráiler */ }
    }
    const crew = d?.credits?.crew || [];
    const people = (jobs) => [...new Set(crew.filter((c) => jobs.includes(c.job)).map((c) => c.name))];
    const crewOut = [];
    if (isMovie) {
      const dir = people(['Director']);
      const wri = people(['Screenplay', 'Writer', 'Story', 'Novel']);
      if (dir.length) crewOut.push({ job: dir.length > 1 ? 'DIRECCIÓN' : 'DIRECCIÓN', name: dir.slice(0, 3).join(', ') });
      if (wri.length) crewOut.push({ job: 'GUION', name: wri.slice(0, 3).join(', ') });
    } else {
      const created = (d?.created_by || []).map((c) => c.name);
      if (created.length) crewOut.push({ job: 'CREACIÓN', name: created.slice(0, 3).join(', ') });
      const nets = (d?.networks || []).map((n) => n.name);
      if (nets.length) crewOut.push({ job: 'CADENA', name: nets.slice(0, 2).join(', ') });
    }
    const genres = (d?.genres || []).map((g) => g.name);
    const meta = isMovie
      ? [year(raw.release_date), fmtRuntime(d?.runtime), genres[0]].filter(Boolean).join(' · ')
      : [year(raw.first_air_date), d?.number_of_seasons ? `${d.number_of_seasons} ${d.number_of_seasons === 1 ? 'temporada' : 'temporadas'}` : '', genres[0]].filter(Boolean).join(' · ');
    return {
      type,
      id,
      raw,
      title: raw.title || raw.name || 'Sin título',
      meta,
      genres,
      rating: d?.vote_average ? Number(d.vote_average) : null,
      ratingSource: 'TMDB',
      poster: imageUrl(raw.poster_path, 'w500') || imageUrl(raw.background_image) || imageUrl(raw.image),
      backdrop: imageUrl(raw.backdrop_path, 'w1280') || imageUrl(raw.poster_path, 'w780'),
      overview: raw.overview || raw.description || '',
      cast: (d?.credits?.cast || []).slice(0, 15).map((c) => ({
        id: c.id, name: c.name, role: c.character, photo: imageUrl(c.profile_path, 'w185'), raw: c,
      })),
      crew: crewOut,
      providers,
      videos,
      similar: (d?.recommendations?.results || []).map((x) => toCard(type, x)).filter((c) => c && c.image).slice(0, 15),
      numberOfEpisodes: d?.number_of_episodes || null,
      seasonsCount: d?.number_of_seasons || 0,
    };
  }

  if (type === 'game') {
    const d = await getIGDBGameDetails(id).catch(() => null);
    const raw = d ? { ...fallback, ...d, id, name: base?.name || d.name } : fallback;
    const devs = (raw.developers || []).filter((x) => x && !/desconocid|no disponible/i.test(x));
    const platforms = (raw.platforms || []).filter((x) => x && !/desconocid/i.test(x));
    return {
      type,
      id,
      raw,
      title: raw.name || raw.title || 'Sin título',
      meta: [year(raw.released), (raw.genres || []).filter((g) => !/desconocid/i.test(g))[0]].filter(Boolean).join(' · '),
      genres: (raw.genres || []).filter((g) => !/desconocid/i.test(g)),
      rating: raw.rating ? Number(raw.rating) / 10 : null,
      ratingSource: 'IGDB',
      poster: imageUrl(raw.background_image) || imageUrl(raw.image),
      backdrop: (raw.screenshots || [])[0] || imageUrl(raw.background_image),
      overview: [raw.description, raw.description_raw].find((x) => x && !/no hay descripci/i.test(x)) || '',
      cast: [],
      crew: [
        devs.length ? { job: 'ESTUDIO', name: devs.slice(0, 3).join(', ') } : null,
        platforms.length ? { job: 'PLATAFORMAS', name: platforms.slice(0, 5).join(', ') } : null,
      ].filter(Boolean),
      providers: [],
      videos: (raw.videos || []).filter(Boolean).map((key) => ({ key, name: 'Tráiler' })),
      similar: (raw.similar_games || []).map((x) => toCard('game', x)).filter((c) => c && c.image).slice(0, 15),
      screenshots: raw.screenshots || [],
    };
  }

  // Libros
  let d = await getBookDetails(id).catch(() => null);
  // Los libros de la lista de más vendidos usan el ISBN como id
  if ((!d || !d.name || /sin información/i.test(d.name)) && /^[0-9X]{10,13}$/i.test(String(id))) {
    try {
      const r = await searchBooks(`isbn:${id}`);
      if (r && r[0]) d = { ...r[0], id };
    } catch (e) { /* nada */ }
  }
  const raw = d && d.name && !/sin información/i.test(d.name) ? { ...fallback, ...d, id } : fallback;
  const authors = (raw.authors || []).filter((a) => a && !/desconocid/i.test(a));
  let similar = [];
  if (authors[0]) {
    try {
      similar = (await searchBooks(`inauthor:"${authors[0]}"`))
        .filter((b) => String(b.id) !== String(id))
        .map((x) => toCard('book', x))
        .filter((c) => c && c.image)
        .slice(0, 12);
    } catch (e) { /* nada */ }
  }
  return {
    type,
    id,
    raw,
    title: raw.name || raw.title || 'Sin título',
    meta: [year(raw.released || raw.publishedDate), raw.pageCount ? `${raw.pageCount} págs.` : '', (raw.categories || [])[0]].filter(Boolean).join(' · '),
    genres: raw.categories || [],
    rating: raw.rating ? Number(raw.rating) * 2 : null,
    ratingSource: 'Google Books',
    poster: imageUrl(raw.background_image) || imageUrl(raw.image),
    backdrop: null,
    overview: [raw.description_raw, raw.description].find((x) => x && !/no hay descripci/i.test(x)) || '',
    cast: [],
    crew: [
      authors.length ? { job: authors.length > 1 ? 'AUTORES' : 'AUTOR', name: authors.join(', ') } : null,
      raw.publisher && !/desconocid/i.test(raw.publisher) ? { job: 'EDITORIAL', name: raw.publisher } : null,
    ].filter(Boolean),
    providers: [],
    videos: [],
    similar,
    similarTitle: authors[0] ? `Más de ${authors[0]}` : null,
  };
};

export const getSeasons = (tvId) => getTVSeasons(realId(tvId)).catch(() => []);
