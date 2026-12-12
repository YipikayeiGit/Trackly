// Datos del catálogo con una forma común para las pantallas nuevas
// (Inicio, Buscar y Ficha), sea película, serie, juego o libro.
import { fetchFromTMDB } from '../config/secureConfig';
import { getMovieDetails, getTVDetails, getMovieProviders, getTVProviders, getTVSeasons, searchMovies, searchTVShows, getMoviesByProvider, getTVShowsByProvider, PROVIDERS } from '../api/tmdbApi';
import { getGames as getIGDBGames, searchGames as searchIGDBGames, getGameDetails as getIGDBGameDetails, igdbRequest } from '../api/igdbApi';
import { getBookDetails, searchBooks, getBooks } from '../api/googleBooksApi';
import { getBestsellers } from '../api/nytimesApi';
import { imageUrl } from '../config/theme';
import AsyncStorage from '@react-native-async-storage/async-storage';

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
      // Lo más comentado de los últimos meses; si no hay, lo de siempre
      const since = Math.floor(Date.now() / 1000) - 150 * 86400;
      const recent = await igdbCards(`fields name,cover.url,first_release_date,total_rating; where first_release_date > ${since} & first_release_date < ${Math.floor(Date.now() / 1000)} & cover != null & (hypes > 2 | total_rating_count > 3); sort hypes desc; limit 20;`);
      if (recent.length >= 5) return recent;
      const g = await getIGDBGames(1, 20);
      const list = Array.isArray(g) ? g : g?.results || [];
      return list.map((x) => toCard('game', x)).filter((c) => c && c.image);
    }
    if (type === 'book') {
      // Más vendidos (NYT); si no responde, novedades de ficción de Google Books
      let list = [];
      try {
        const b = await getBestsellers();
        list = (b?.results || []).map((x) => toCard('book', x)).filter((c) => c && c.image);
      } catch (e) { /* sigue */ }
      if (list.length >= 5) return list;
      try {
        const g = await searchBooks(`subject:fiction ${new Date().getFullYear()}`);
        list = [...list, ...g.map((x) => toCard('book', x)).filter((c) => c && c.image && !/placeholder/.test(c.image))];
      } catch (e) { /* sigue */ }
      if (list.length >= 5) return list.slice(0, 20);
      const p = await getBooks(1).catch(() => []);
      return [...list, ...(p || []).map((x) => toCard('book', x)).filter((c) => c && c.image)].slice(0, 20);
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
  { id: 1899, label: 'HBO Max' },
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

// Lo más visto en una plataforma, mezclando películas y series
export const getByProviderMixed = async (providerId, types = ['movie', 'tv']) => {
  const lists = await Promise.all(types.filter((t) => t === 'movie' || t === 'tv').map((t) => getByProvider(t, providerId)));
  const out = [];
  for (let i = 0; out.length < 20 && lists.some((l) => l[i]); i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
};

const discover = async (type, params) => {
  try {
    const d = await fetchFromTMDB(`/discover/${type}`, { language: LANG, include_adult: 'false', ...params });
    return (d?.results || []).map((x) => toCard(type, x)).filter((c) => c && c.image);
  } catch (e) {
    return [];
  }
};

const isoDaysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

// Estrenos recientes en plataformas digitales (España)
export const getDigitalReleases = () => discover('movie', {
  region: 'ES',
  with_release_type: '4',
  'release_date.gte': isoDaysAgo(60),
  'release_date.lte': isoDaysAgo(0),
  sort_by: 'popularity.desc',
  'vote_count.gte': '20',
});

// Fila de temporada automática según la fecha
export const seasonalTheme = (date = new Date()) => {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  if ((m === 12) || (m === 1 && d <= 6)) return { id: 'xmas', title: 'Especial Navidad', icon: 'ac-unit', keyword: 'christmas' };
  if ((m === 10 && d >= 1) || (m === 11 && d <= 2)) return { id: 'halloween', title: 'Noche de terror', icon: 'dark-mode', params: { with_genres: '27', 'vote_count.gte': '300' } };
  if (m === 2 && d <= 15) return { id: 'valentin', title: 'Para San Valentín', icon: 'favorite', params: { with_genres: '10749', 'vote_count.gte': '300' } };
  if (m === 7 || m === 8) return { id: 'verano', title: 'Cine de verano', icon: 'wb-sunny', params: { with_genres: '12,10751', 'vote_count.gte': '500' } };
  if (m === 3 && d >= 1 && d <= 20) return { id: 'oscars', title: 'Temporada de premios', icon: 'emoji-events', params: { 'primary_release_date.gte': `${date.getFullYear() - 1}-01-01`, 'vote_count.gte': '500', sort_by: 'vote_average.desc' } };
  return null;
};

// Secciones de content/home.json activas hoy
export const activeHomeSections = (cfg, date = new Date()) => {
  const day = date.toISOString().slice(0, 10);
  return (cfg?.sections || []).filter((x) => x && x.enabled !== false && x.start <= day && day <= x.end);
};
export const getHomeSection = async (section, lists = {}) => {
  const src = section.source || {};
  if (src.kind === 'list') {
    const l = lists[src.listId];
    if (!l) return [];
    return (l.items || []).map((it) => toCard(l.type, {
      ...it,
      poster_path: typeof it.image === 'string' && it.image.startsWith('/') ? it.image : undefined,
      image: typeof it.image === 'string' && !it.image.startsWith('/') ? it.image : undefined,
      release_date: it.year ? `${it.year}-01-01` : undefined,
    })).filter(Boolean);
  }
  if (src.kind === 'keyword') return getSeasonal({ keyword: src.keyword });
  if (src.kind === 'discover') return discover(src.type === 'tv' ? 'tv' : 'movie', { sort_by: 'popularity.desc', ...(src.params || {}) });
  return [];
};

let keywordCache = {};
export const getSeasonal = async (theme) => {
  if (!theme) return [];
  if (theme.keyword) {
    let kid = keywordCache[theme.keyword];
    if (!kid) {
      try {
        const k = await fetchFromTMDB('/search/keyword', { query: theme.keyword });
        kid = ((k?.results || []).find((x) => x.name.toLowerCase() === theme.keyword) || k?.results?.[0])?.id;
        if (kid) keywordCache[theme.keyword] = kid;
      } catch (e) { /* nada */ }
    }
    if (!kid) return [];
    const [movies, tv] = await Promise.all([
      discover('movie', { with_keywords: String(kid), sort_by: 'popularity.desc', 'vote_count.gte': '100' }),
      discover('tv', { with_keywords: String(kid), sort_by: 'popularity.desc' }),
    ]);
    return [...movies.slice(0, 14), ...tv.slice(0, 4)];
  }
  return discover('movie', { sort_by: 'popularity.desc', ...theme.params });
};

// Filas de géneros al azar (cambian cada vez que abres la app)
const GENRE_ROWS = [
  { title: 'Cine clásico', type: 'movie', params: { 'primary_release_date.lte': '1975-12-31', 'vote_count.gte': '800', sort_by: 'vote_average.desc' } },
  { title: 'Acción', type: 'movie', params: { with_genres: '28', 'vote_count.gte': '1500', sort_by: 'popularity.desc' } },
  { title: 'Ciencia ficción', type: 'movie', params: { with_genres: '878', 'vote_count.gte': '1500', sort_by: 'vote_average.desc' } },
  { title: 'Comedias', type: 'movie', params: { with_genres: '35', 'vote_count.gte': '1500', sort_by: 'popularity.desc' } },
  { title: 'Animación', type: 'movie', params: { with_genres: '16', 'vote_count.gte': '1500', sort_by: 'vote_average.desc' } },
  { title: 'Thrillers', type: 'movie', params: { with_genres: '53', 'vote_count.gte': '1500', sort_by: 'popularity.desc' } },
  { title: 'Fantasía', type: 'movie', params: { with_genres: '14', 'vote_count.gte': '1500', sort_by: 'vote_average.desc' } },
  { title: 'Cine de crímenes', type: 'movie', params: { with_genres: '80', 'vote_count.gte': '1500', sort_by: 'vote_average.desc' } },
  { title: 'Documentales', type: 'movie', params: { with_genres: '99', 'vote_count.gte': '300', sort_by: 'vote_average.desc' } },
  { title: 'Cine español', type: 'movie', params: { with_origin_country: 'ES', 'vote_count.gte': '300', sort_by: 'vote_average.desc' } },
  { title: 'Series de crímenes', type: 'tv', params: { with_genres: '80', 'vote_count.gte': '500', sort_by: 'vote_average.desc' } },
  { title: 'Series de ciencia ficción y fantasía', type: 'tv', params: { with_genres: '10765', 'vote_count.gte': '500', sort_by: 'vote_average.desc' } },
  { title: 'Series de comedia', type: 'tv', params: { with_genres: '35', 'vote_count.gte': '500', sort_by: 'vote_average.desc' } },
  { title: 'Miniseries y dramas', type: 'tv', params: { with_genres: '18', 'vote_count.gte': '800', sort_by: 'vote_average.desc' } },
];
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export const pickGenreRows = (types, n = 3) => shuffle(GENRE_ROWS.filter((g) => types.includes(g.type))).slice(0, n);
export const getGenreRow = async (row) => {
  const page = 1 + Math.floor(Math.random() * 4);
  return discover(row.type, { ...row.params, page });
};

// Enlace de Steam del juego (página de la tienda, donde está el botón de deseados)
export const steamUrlFor = (details) => {
  const url = (details?.raw?.websites || []).find((u) => typeof u === 'string' && /store\.steampowered\.com\/app\//.test(u));
  return url || null;
};

// ---------- Búsqueda ----------
// Busca en varias categorías a la vez y mezcla los resultados
export const searchAll = async (types, q) => {
  const lists = await Promise.all(types.map((t) => searchCatalog(t, q)));
  const out = [];
  for (let i = 0; out.length < 60 && lists.some((l) => l[i]); i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out.filter((c) => c && c.title);
};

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
    // Personas con su id para poder abrir su ficha
    const people = (jobs) => {
      const seen = new Set();
      return crew.filter((c) => jobs.includes(c.job) && !seen.has(c.id) && seen.add(c.id))
        .map((c) => ({ id: c.id, name: c.name, raw: c }));
    };
    const crewOut = [];
    if (isMovie) {
      const dir = people(['Director']).slice(0, 3);
      const wri = people(['Screenplay', 'Writer', 'Story', 'Novel']).slice(0, 3);
      if (dir.length) crewOut.push({ job: 'DIRECCIÓN', people: dir, name: dir.map((x) => x.name).join(', ') });
      if (wri.length) crewOut.push({ job: 'GUION', people: wri, name: wri.map((x) => x.name).join(', ') });
    } else {
      const created = (d?.created_by || []).slice(0, 3).map((c) => ({ id: c.id, name: c.name, raw: { ...c, profile_path: c.profile_path } }));
      if (created.length) crewOut.push({ job: 'CREACIÓN', people: created, name: created.map((x) => x.name).join(', ') });
      const nets = (d?.networks || []).map((n) => n.name);
      if (nets.length) crewOut.push({ job: 'CADENA', name: nets.slice(0, 2).join(', ') });
    }
    const genres = (d?.genres || []).map((g) => g.name);
    const meta = isMovie
      ? [year(raw.release_date), fmtRuntime(d?.runtime), genres[0]].filter(Boolean).join(' · ')
      : [year(raw.first_air_date), d?.number_of_seasons ? `${d.number_of_seasons} ${d.number_of_seasons === 1 ? 'temporada' : 'temporadas'}` : '', genres[0]].filter(Boolean).join(' · ');
    let imdbId = d?.imdb_id || null;
    if (!imdbId && !isMovie) {
      try { imdbId = (await fetchFromTMDB(`/tv/${id}/external_ids`))?.imdb_id || null; } catch (e) { /* sin IMDb */ }
    }
    return {
      type,
      id,
      raw,
      imdbId,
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

// ---------- Filtros del buscador (lo que tenía el Inicio antiguo) ----------
export const GENRES = [
  { name: 'Acción', movie: 28, tv: 10759 },
  { name: 'Aventura', movie: 12, tv: 10759 },
  { name: 'Animación', movie: 16, tv: 16 },
  { name: 'Comedia', movie: 35, tv: 35 },
  { name: 'Crimen', movie: 80, tv: 80 },
  { name: 'Documental', movie: 99, tv: 99 },
  { name: 'Drama', movie: 18, tv: 18 },
  { name: 'Familia', movie: 10751, tv: 10751 },
  { name: 'Fantasía', movie: 14, tv: 10765 },
  { name: 'Ciencia ficción', movie: 878, tv: 10765 },
  { name: 'Terror', movie: 27 },
  { name: 'Suspense', movie: 53 },
  { name: 'Misterio', movie: 9648, tv: 9648 },
  { name: 'Romance', movie: 10749 },
  { name: 'Historia', movie: 36 },
  { name: 'Bélica', movie: 10752, tv: 10768 },
  { name: 'Western', movie: 37, tv: 37 },
  { name: 'Música', movie: 10402 },
];
export const DECADES = [
  { id: '2020', label: '2020s', from: '2020-01-01', to: '2029-12-31' },
  { id: '2010', label: '2010s', from: '2010-01-01', to: '2019-12-31' },
  { id: '2000', label: '2000s', from: '2000-01-01', to: '2009-12-31' },
  { id: '1990', label: '90s', from: '1990-01-01', to: '1999-12-31' },
  { id: '1980', label: '80s', from: '1980-01-01', to: '1989-12-31' },
  { id: 'old', label: 'Antes de 1980', from: '1900-01-01', to: '1979-12-31' },
];

export const discoverFiltered = async (types, f, page = 1) => {
  const lists = await Promise.all(types.filter((t) => t === 'movie' || t === 'tv').map(async (t) => {
    const ids = [...new Set((f.genres || []).map((name) => GENRES.find((g) => g.name === name)?.[t]).filter(Boolean))];
    if ((f.genres || []).length && !ids.length) return [];
    const dateKey = t === 'movie' ? 'primary_release_date' : 'first_air_date';
    const dec = DECADES.find((d) => d.id === f.decade);
    const sortMap = { popular: 'popularity.desc', rating: 'vote_average.desc', recent: `${dateKey}.desc` };
    const params = {
      sort_by: sortMap[f.sort || 'popular'],
      page,
      // Para "mejor valoradas" hacen falta muchos votos (si no, salen estrenos con pocos votos por encima de Cadena perpetua)
      'vote_count.gte': f.sort === 'rating' ? (t === 'movie' ? '3000' : '1000') : '20',
      [`${dateKey}.lte`]: new Date().toISOString().slice(0, 10),
    };
    if (ids.length) params.with_genres = ids.join('|');
    if (f.minRating) params['vote_average.gte'] = String(f.minRating);
    if (dec) { params[`${dateKey}.gte`] = dec.from; params[`${dateKey}.lte`] = dec.to; }
    if (f.sort === 'recent') params[`${dateKey}.lte`] = dec ? dec.to : new Date().toISOString().slice(0, 10);
    return discover(t, params);
  }));
  const out = [];
  for (let i = 0; lists.some((l) => l[i]); i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
};

// ---------- Filas de juegos y libros para Inicio ----------
const igdbCards = async (query) => {
  try {
    const r = await igdbRequest('games', query);
    return (Array.isArray(r) ? r : []).map((g) => toCard('game', {
      id: g.id,
      name: g.name,
      background_image: g.cover?.url ? `https:${g.cover.url.replace('t_thumb', 't_cover_big')}` : null,
      released: g.first_release_date ? new Date(g.first_release_date * 1000).toISOString().slice(0, 10) : '',
      rating: g.total_rating || null,
    })).filter((c) => c && c.image);
  } catch (e) {
    return [];
  }
};

const nowSec = () => Math.floor(Date.now() / 1000);
const yearStartSec = () => Math.floor(new Date(new Date().getFullYear(), 0, 1).getTime() / 1000);
const F = 'fields name,cover.url,first_release_date,total_rating;';

export const GAME_ROWS = [
  { title: 'Los más esperados', q: () => `${F} where first_release_date > ${nowSec()} & cover != null & hypes > 20; sort hypes desc; limit 20;` },
  // Solo juegos con muchas valoraciones y buena nota, ordenados por cuántos los han valorado
  { title: `Lo mejor de ${new Date().getFullYear()}`, q: () => `${F} where first_release_date >= ${yearStartSec()} & first_release_date < ${nowSec()} & total_rating_count >= 25 & total_rating >= 75 & cover != null; sort total_rating_count desc; limit 20;` },
  { title: 'Joyas indie', q: () => `${F} where genres = (32) & total_rating_count > 300 & cover != null; sort total_rating desc; limit 20; offset ${Math.floor(Math.random() * 20)};` },
  { title: 'Clásicos del videojuego', q: () => `${F} where first_release_date < 946684800 & total_rating_count > 300 & cover != null; sort total_rating desc; limit 20; offset ${Math.floor(Math.random() * 20)};` },
  { title: 'Rol para perderse', q: () => `${F} where genres = (12) & total_rating_count > 500 & cover != null; sort total_rating desc; limit 20; offset ${Math.floor(Math.random() * 20)};` },
  { title: 'Para jugar con amigos', q: () => `${F} where game_modes = (3) & total_rating_count > 500 & cover != null; sort total_rating desc; limit 20; offset ${Math.floor(Math.random() * 20)};` },
];

export const BOOK_ROWS = [
  { title: 'Fantasía', q: 'subject:fantasy' },
  { title: 'Novela negra', q: 'subject:"detective and mystery"' },
  { title: 'Ciencia ficción', q: 'subject:"science fiction"' },
  { title: 'Clásicos de la literatura', q: 'subject:classics' },
  { title: 'Novela histórica', q: 'subject:"historical fiction"' },
];

export const getGameRow = (row) => igdbCards(row.q());
export const getBookRow = async (row) => {
  try {
    return (await searchBooks(row.q)).map((x) => toCard('book', x)).filter((c) => c && c.image).slice(0, 20);
  } catch (e) {
    return [];
  }
};
export const pickRows = (rows, n) => shuffle(rows).slice(0, n);


// ---------- Progreso de series ----------
// Episodios por temporada de una serie (sin especiales), guardado 3 días en el móvil
const tvShapeMemo = {};
export const getTvShape = async (id) => {
  if (tvShapeMemo[id]) return tvShapeMemo[id];
  const key = `tvShape.${id}`;
  try {
    const c = JSON.parse((await AsyncStorage.getItem(key)) || 'null');
    if (c && Date.now() - c.at < 3 * 864e5) return (tvShapeMemo[id] = c.shape);
  } catch (e) { /* nada */ }
  const d = await fetchFromTMDB(`/tv/${id}`, { language: 'es-ES' });
  const seasons = (d?.seasons || []).filter((x) => x.season_number > 0 && x.episode_count > 0).map((x) => ({ n: x.season_number, eps: x.episode_count }));
  const shape = { seasons, total: seasons.reduce((a, x) => a + x.eps, 0) || Number(d?.number_of_episodes) || 0 };
  tvShapeMemo[id] = shape;
  AsyncStorage.setItem(key, JSON.stringify({ at: Date.now(), shape })).catch(() => {});
  return shape;
};
// Por dónde va según cuántos episodios ha marcado (suponiendo que los ve en orden)
export const tvProgressFromCount = (shape, count) => {
  if (!shape?.seasons?.length || !count) return null;
  let left = count;
  for (const x of shape.seasons) {
    if (left <= x.eps) return { season: x.n, episode: left, seasons: shape.seasons.length };
    left -= x.eps;
  }
  const last = shape.seasons[shape.seasons.length - 1];
  return { season: last.n, episode: last.eps, seasons: shape.seasons.length };
};
