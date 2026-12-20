// Datos del catálogo con una forma común para las pantallas nuevas
// (Inicio, Buscar y Ficha), sea película, serie, juego o libro.
import { fetchFromTMDB } from '../config/secureConfig';
import { getMovieDetails, getTVDetails, getMovieProviders, getTVProviders, getTVSeasons, searchMovies, searchTVShows, getMoviesByProvider, getTVShowsByProvider, PROVIDERS } from '../api/tmdbApi';
import { getGames as getIGDBGames, searchGames as searchIGDBGames, getGameDetails as getIGDBGameDetails, igdbRequest } from '../api/igdbApi';
import { getBookDetails, searchBooks, getBooks } from '../api/googleBooksApi';
import { fuzzySearch, mergeRanked, rankCards } from '../shared/searchRank';
import { getBestsellers } from '../api/nytimesApi';
import { imageUrl } from '../config/theme';
import { tr, appLang, locale } from '../i18n/tr';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Idioma de TMDB según el de la app
const langNow = () => locale();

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
    title: String(x.title || x.name || tr('Sin título')),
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
      const d = await fetchFromTMDB(`/trending/${type}/week`, { language: langNow() });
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
    const d = await fetchFromTMDB(`/${type}/${realId(id)}/recommendations`, { language: langNow() });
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
    const d = await fetchFromTMDB(`/discover/${type}`, { language: langNow(), include_adult: 'false', ...params });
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
  if ((m === 12) || (m === 1 && d <= 6)) return { id: 'xmas', title: tr('Especial Navidad'), icon: 'ac-unit', keyword: 'christmas' };
  if ((m === 10 && d >= 1) || (m === 11 && d <= 2)) return { id: 'halloween', title: tr('Noche de terror'), icon: 'dark-mode', params: { with_genres: '27', 'vote_count.gte': '300' } };
  if (m === 2 && d <= 15) return { id: 'valentin', title: tr('Para San Valentín'), icon: 'favorite', params: { with_genres: '10749', 'vote_count.gte': '300' } };
  if (m === 7 || m === 8) return { id: 'verano', title: tr('Cine de verano'), icon: 'wb-sunny', params: { with_genres: '12,10751', 'vote_count.gte': '500' } };
  if (m === 3 && d >= 1 && d <= 20) return { id: 'oscars', title: tr('Temporada de premios'), icon: 'emoji-events', params: { 'primary_release_date.gte': `${date.getFullYear() - 1}-01-01`, 'vote_count.gte': '500', sort_by: 'vote_average.desc' } };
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
  { get title() { return tr('Cine clásico'); }, type: 'movie', params: { 'primary_release_date.lte': '1975-12-31', 'vote_count.gte': '800', sort_by: 'vote_average.desc' } },
  { get title() { return tr('Acción'); }, type: 'movie', params: { with_genres: '28', 'vote_count.gte': '1500', sort_by: 'popularity.desc' } },
  { get title() { return tr('Ciencia ficción'); }, type: 'movie', params: { with_genres: '878', 'vote_count.gte': '1500', sort_by: 'vote_average.desc' } },
  { get title() { return tr('Comedias'); }, type: 'movie', params: { with_genres: '35', 'vote_count.gte': '1500', sort_by: 'popularity.desc' } },
  { get title() { return tr('Animación'); }, type: 'movie', params: { with_genres: '16', 'vote_count.gte': '1500', sort_by: 'vote_average.desc' } },
  { get title() { return tr('Thrillers'); }, type: 'movie', params: { with_genres: '53', 'vote_count.gte': '1500', sort_by: 'popularity.desc' } },
  { get title() { return tr('Fantasía'); }, type: 'movie', params: { with_genres: '14', 'vote_count.gte': '1500', sort_by: 'vote_average.desc' } },
  { get title() { return tr('Cine de crímenes'); }, type: 'movie', params: { with_genres: '80', 'vote_count.gte': '1500', sort_by: 'vote_average.desc' } },
  { get title() { return tr('Documentales'); }, type: 'movie', params: { with_genres: '99', 'vote_count.gte': '300', sort_by: 'vote_average.desc' } },
  { get title() { return tr('Cine español'); }, type: 'movie', params: { with_origin_country: 'ES', 'vote_count.gte': '300', sort_by: 'vote_average.desc' } },
  { get title() { return tr('Series de crímenes'); }, type: 'tv', params: { with_genres: '80', 'vote_count.gte': '500', sort_by: 'vote_average.desc' } },
  { get title() { return tr('Series de ciencia ficción y fantasía'); }, type: 'tv', params: { with_genres: '10765', 'vote_count.gte': '500', sort_by: 'vote_average.desc' } },
  { get title() { return tr('Series de comedia'); }, type: 'tv', params: { with_genres: '35', 'vote_count.gte': '500', sort_by: 'vote_average.desc' } },
  { get title() { return tr('Miniseries y dramas'); }, type: 'tv', params: { with_genres: '18', 'vote_count.gte': '800', sort_by: 'vote_average.desc' } },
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
// Lo que más se parece a lo escrito va arriba, sea del tipo que sea
export const searchAll = async (types, q) => {
  const lists = await Promise.all(types.map((t) => searchCatalog(t, q)));
  return mergeRanked(lists, q, 60);
};

// Personas (actores, directores, guionistas…) que coinciden con la búsqueda
const DEPT = { Acting: 'Interpretación', Directing: 'Dirección', Writing: 'Guion', Production: 'Producción', Sound: 'Música', Camera: 'Fotografía', Editing: 'Montaje' };
export const searchPeople = async (q) => {
  try {
    const d = await fetchFromTMDB('/search/person', { language: langNow(), query: q });
    return (d?.results || []).filter((p) => p.profile_path || (p.popularity || 0) > 2).slice(0, 12).map((p) => ({
      id: p.id, name: p.name, photo: p.profile_path ? imageUrl(p.profile_path, 'w185') : null, role: tr(DEPT[p.known_for_department] || ''), raw: p,
    }));
  } catch (e) {
    return [];
  }
};

// Autores de libros que coinciden con la búsqueda, con sus libros (para la búsqueda mixta)
export const searchAuthors = async (q) => {
  const words = normTitleLocal(q).split(' ').filter((w) => w.length > 1);
  if (!words.length) return { authors: [], books: [] };
  const res = await searchBooks(`inauthor:"${q}"`).catch(() => []);
  const map = new Map();
  const books = [];
  (res || []).forEach((b) => {
    const match = (b.authors || []).find((a) => { const n = normTitleLocal(a); return words.every((w) => n.includes(w)); });
    if (!match) return;
    const key = normTitleLocal(match);
    const cur = map.get(key) || { name: match, count: 0, image: null };
    cur.count++;
    if (!cur.image && b.background_image && !/placeholder/.test(b.background_image)) cur.image = b.background_image;
    map.set(key, cur);
    const c = toCard('book', b);
    if (c?.image && !/placeholder/.test(c.image)) books.push(c);
  });
  return { authors: [...map.values()].sort((a, b) => b.count - a.count).slice(0, 6), books };
};

export const searchCatalog = async (type, q) => {
  try {
    // Pelis y series: TMDB no perdona faltas, así que se prueban variantes si no hay nada parecido
    if (type === 'movie') return await fuzzySearch(async (t) => (await searchMovies(t)).map((x) => toCard('movie', x)), q);
    if (type === 'tv') return await fuzzySearch(async (t) => (await searchTVShows(t)).map((x) => toCard('tv', x)), q);
    if (type === 'game') {
      const r = await searchIGDBGames(q, 20);
      return rankCards((Array.isArray(r) ? r : r?.results || []).map((x) => toCard('game', x)), q);
    }
    if (type === 'book') return rankCards((await searchBooks(q)).map((x) => toCard('book', x)), q);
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
        const v = await fetchFromTMDB(`/${type}/${id}/videos`, { language: langNow(), include_video_language: 'es,en,null' });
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
      if (dir.length) crewOut.push({ job: tr('DIRECCIÓN'), people: dir, name: dir.map((x) => x.name).join(', ') });
      if (wri.length) crewOut.push({ job: tr('GUION'), people: wri, name: wri.map((x) => x.name).join(', ') });
      const studios = (d?.production_companies || []).slice(0, 2).map((c) => ({ id: c.id, name: c.name, nav: { screen: 'Works', params: { kind: 'studio', id: c.id, name: c.name } } }));
      if (studios.length) crewOut.push({ job: tr('ESTUDIO'), people: studios, name: studios.map((x) => x.name).join(', ') });
    } else {
      const created = (d?.created_by || []).slice(0, 3).map((c) => ({ id: c.id, name: c.name, raw: { ...c, profile_path: c.profile_path } }));
      if (created.length) crewOut.push({ job: tr('CREACIÓN'), people: created, name: created.map((x) => x.name).join(', ') });
      const nets = (d?.networks || []).map((n) => n.name);
      if (nets.length) crewOut.push({ job: tr('CADENA'), name: nets.slice(0, 2).join(', ') });
    }
    const genres = (d?.genres || []).map((g) => g.name);
    const meta = isMovie
      ? [year(raw.release_date), fmtRuntime(d?.runtime), genres[0]].filter(Boolean).join(' · ')
      : [year(raw.first_air_date), d?.number_of_seasons ? (d.number_of_seasons === 1 ? tr('1 temporada') : tr('{0} temporadas', [d.number_of_seasons])) : '', genres[0]].filter(Boolean).join(' · ');
    let imdbId = d?.imdb_id || null;
    if (!imdbId && !isMovie) {
      try { imdbId = (await fetchFromTMDB(`/tv/${id}/external_ids`))?.imdb_id || null; } catch (e) { /* sin IMDb */ }
    }
    return {
      type,
      id,
      raw,
      imdbId,
      title: raw.title || raw.name || tr('Sin título'),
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
    const [d, comp, ttb] = await Promise.all([
      getIGDBGameDetails(id).catch(() => null),
      igdbRequest('games', `fields involved_companies.company.name,involved_companies.developer,involved_companies.publisher; where id = ${Number(id)};`).catch(() => null),
      igdbRequest('game_time_to_beats', `fields hastily,normally,completely; where game_id = ${Number(id)};`).catch(() => null),
    ]);
    // Cuánto se tarda: historia principal (hastily), con extras (normally) y al 100 % (completely)
    const hrs = (sec) => (sec ? `${Math.max(1, Math.round(sec / 3600))} h` : null);
    const tb = Array.isArray(ttb) ? ttb[0] : null;
    const timeToBeat = tb ? { main: hrs(tb.hastily), extra: hrs(tb.normally), full: hrs(tb.completely) } : null;
    const raw = d ? { ...fallback, ...d, id, name: base?.name || d.name } : fallback;
    const inv = (Array.isArray(comp) ? comp[0]?.involved_companies : null) || [];
    const companyPeople = (flag) => inv.filter((x) => x?.[flag] && x.company?.id).slice(0, 3)
      .map((x) => ({ id: x.company.id, name: x.company.name, nav: { screen: 'Works', params: { kind: 'company', id: x.company.id, name: x.company.name } } }));
    const developers = companyPeople('developer');
    const publishers = companyPeople('publisher');
    const devs = (raw.developers || []).filter((x) => x && !/desconocid|no disponible/i.test(x));
    const platforms = (raw.platforms || []).filter((x) => x && !/desconocid/i.test(x));
    return {
      type,
      id,
      raw,
      title: raw.name || raw.title || tr('Sin título'),
      meta: [year(raw.released), (raw.genres || []).filter((g) => !/desconocid/i.test(g))[0], timeToBeat?.main ? tr('{0} de historia', [timeToBeat.main]) : null].filter(Boolean).join(' · '),
      genres: (raw.genres || []).filter((g) => !/desconocid/i.test(g)),
      rating: raw.rating ? Number(raw.rating) / 10 : null,
      ratingSource: 'IGDB',
      poster: imageUrl(raw.background_image) || imageUrl(raw.image),
      backdrop: (raw.screenshots || [])[0] || imageUrl(raw.background_image),
      overview: [raw.description, raw.description_raw].find((x) => x && !/no hay descripci/i.test(x)) || '',
      cast: [],
      crew: [
        developers.length ? { job: tr('DESARROLLO'), people: developers, name: developers.map((x) => x.name).join(', ') }
          : devs.length ? { job: tr('DESARROLLO'), name: devs.slice(0, 3).join(', ') } : null,
        publishers.length ? { job: tr('EDICIÓN'), people: publishers, name: publishers.map((x) => x.name).join(', ') } : null,
        timeToBeat?.main || timeToBeat?.extra ? {
          job: tr('DURACIÓN'),
          name: [timeToBeat.main ? tr('Historia: {0}', [timeToBeat.main]) : null, timeToBeat.extra ? tr('Con extras: {0}', [timeToBeat.extra]) : null, timeToBeat.full ? tr('Al 100 %: {0}', [timeToBeat.full]) : null].filter(Boolean).join('\n'),
        } : null,
        platforms.length ? { job: tr('PLATAFORMAS'), name: platforms.slice(0, 5).join(', ') } : null,
      ].filter(Boolean),
      providers: [],
      videos: (raw.videos || []).filter(Boolean).map((key) => ({ key, name: tr('Tráiler') })),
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
    title: raw.name || raw.title || tr('Sin título'),
    meta: [year(raw.released || raw.publishedDate), raw.pageCount ? tr('{0} págs.', [raw.pageCount]) : '', (raw.categories || [])[0]].filter(Boolean).join(' · '),
    genres: raw.categories || [],
    rating: raw.rating ? Number(raw.rating) * 2 : null,
    ratingSource: 'Google Books',
    poster: imageUrl(raw.background_image) || imageUrl(raw.image),
    backdrop: null,
    overview: [raw.description_raw, raw.description].find((x) => x && !/no hay descripci/i.test(x)) || '',
    cast: [],
    crew: [
      authors.length ? {
        job: authors.length > 1 ? tr('AUTORES') : tr('AUTOR'),
        name: authors.join(', '),
        people: authors.slice(0, 3).map((a) => ({ id: a, name: a, nav: { screen: 'Works', params: { kind: 'author', id: a, name: a } } })),
      } : null,
      raw.publisher && !/desconocid/i.test(raw.publisher) ? { job: tr('EDITORIAL'), name: raw.publisher } : null,
    ].filter(Boolean),
    providers: [],
    videos: [],
    similar,
    similarTitle: authors[0] ? tr('Más de {0}', [authors[0]]) : null,
  };
};

export const getSeasons = (tvId) => getTVSeasons(realId(tvId)).catch(() => []);

// ---------- Filtros del buscador (lo que tenía el Inicio antiguo) ----------
export const GENRES = [
  { get name() { return tr('Acción'); }, movie: 28, tv: 10759 },
  { get name() { return tr('Aventura'); }, movie: 12, tv: 10759 },
  { get name() { return tr('Animación'); }, movie: 16, tv: 16 },
  { get name() { return tr('Comedia'); }, movie: 35, tv: 35 },
  { get name() { return tr('Crimen'); }, movie: 80, tv: 80 },
  { get name() { return tr('Documental'); }, movie: 99, tv: 99 },
  { get name() { return tr('Drama'); }, movie: 18, tv: 18 },
  { get name() { return tr('Familia'); }, movie: 10751, tv: 10751 },
  { get name() { return tr('Fantasía'); }, movie: 14, tv: 10765 },
  { get name() { return tr('Ciencia ficción'); }, movie: 878, tv: 10765 },
  { get name() { return tr('Terror'); }, movie: 27 },
  { get name() { return tr('Suspense'); }, movie: 53 },
  { get name() { return tr('Misterio'); }, movie: 9648, tv: 9648 },
  { get name() { return tr('Romance'); }, movie: 10749 },
  { get name() { return tr('Historia'); }, movie: 36 },
  { get name() { return tr('Bélica'); }, movie: 10752, tv: 10768 },
  { get name() { return tr('Western'); }, movie: 37, tv: 37 },
  { get name() { return tr('Música'); }, movie: 10402 },
];
export const DECADES = [
  { id: '2020', label: '2020s', from: '2020-01-01', to: '2029-12-31' },
  { id: '2010', label: '2010s', from: '2010-01-01', to: '2019-12-31' },
  { id: '2000', label: '2000s', from: '2000-01-01', to: '2009-12-31' },
  { id: '1990', label: '90s', from: '1990-01-01', to: '1999-12-31' },
  { id: '1980', label: '80s', from: '1980-01-01', to: '1989-12-31' },
  { id: 'old', get label() { return tr('Antes de 1980'); }, from: '1900-01-01', to: '1979-12-31' },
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
  { get title() { return tr('Los más esperados'); }, q: () => `${F} where first_release_date > ${nowSec()} & cover != null & hypes > 20; sort hypes desc; limit 20;` },
  // Solo juegos con muchas valoraciones y buena nota, ordenados por cuántos los han valorado
  { get title() { return tr('Lo mejor de {0}', [new Date().getFullYear()]); }, q: () => `${F} where first_release_date >= ${yearStartSec()} & first_release_date < ${nowSec()} & total_rating_count >= 25 & total_rating >= 75 & cover != null; sort total_rating_count desc; limit 20;` },
  { get title() { return tr('Joyas indie'); }, q: () => `${F} where genres = (32) & total_rating_count > 300 & cover != null; sort total_rating desc; limit 20; offset ${Math.floor(Math.random() * 20)};` },
  { get title() { return tr('Clásicos del videojuego'); }, q: () => `${F} where first_release_date < 946684800 & total_rating_count > 300 & cover != null; sort total_rating desc; limit 20; offset ${Math.floor(Math.random() * 20)};` },
  { get title() { return tr('Rol para perderse'); }, q: () => `${F} where genres = (12) & total_rating_count > 500 & cover != null; sort total_rating desc; limit 20; offset ${Math.floor(Math.random() * 20)};` },
  { get title() { return tr('Para jugar con amigos'); }, q: () => `${F} where game_modes = (3) & total_rating_count > 500 & cover != null; sort total_rating desc; limit 20; offset ${Math.floor(Math.random() * 20)};` },
];

export const BOOK_ROWS = [
  { get title() { return tr('Fantasía'); }, q: 'subject:fantasy' },
  { get title() { return tr('Novela negra'); }, q: 'subject:"detective and mystery"' },
  { get title() { return tr('Ciencia ficción'); }, q: 'subject:"science fiction"' },
  { get title() { return tr('Clásicos de la literatura'); }, q: 'subject:classics' },
  { get title() { return tr('Novela histórica'); }, q: 'subject:"historical fiction"' },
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
  const d = await fetchFromTMDB(`/tv/${id}`, { language: locale() });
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

// ---------- Estrenos de lo tuyo ----------
// Series que has visto o estás viendo con temporada nueva (o a punto de salir) y
// películas de tus pendientes que llegan a plataformas digitales.
const inBatches = async (arr, n, fn) => {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(...(await Promise.all(arr.slice(i, i + n).map((x) => fn(x).catch(() => null)))));
  return out;
};
const dayMs = 864e5;
const toMs = (v) => {
  if (!v) return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Date.parse(v) || 0;
  if (v.seconds) return v.seconds * 1000;
  if (v.toMillis) return v.toMillis();
  return 0;
};
export const getReleaseAlerts = async (userData, uid, following = []) => {
  const key = `releaseAlerts.v2:${uid || 'anon'}`;
  try {
    const c = JSON.parse((await AsyncStorage.getItem(key)) || 'null');
    if (c && Date.now() - c.at < 24 * 3600e3) return c.items;
  } catch (e) { /* nada */ }
  const now = Date.now();
  const touched = (it) => Math.max(toMs(it.watchedAt === 'long_ago' ? 0 : it.watchedAt), toMs(it.updatedAt), toMs(it.timestamp));
  const shows = (userData?.watchedTVShows || [])
    .filter((it) => it && (it.status === 'Watched' || it.status === 'Watching'))
    .sort((a, b) => touched(b) - touched(a)).slice(0, 40);
  const movies = (userData?.watchedMovies || [])
    .filter((it) => it && it.status === 'Watchlist')
    .sort((a, b) => touched(b) - touched(a)).slice(0, 40);

  const tv = await inBatches(shows, 8, async (it) => {
    const d = await fetchFromTMDB(`/tv/${it.id}`, { language: langNow() });
    if (!d) return null;
    const base = { type: 'tv', id: d.id, title: d.name || it.title || it.name, poster: d.poster_path ? imageUrl(d.poster_path, 'w342') : null, raw: { ...d, media_type: 'tv' } };
    const since = touched(it) || 0;
    const next = d.next_episode_to_air;
    if (next && next.episode_number === 1 && next.air_date) {
      const t = Date.parse(next.air_date);
      if (t - now < 60 * dayMs) return { ...base, t, upcoming: true, label: tr('Temporada {0}', [next.season_number]), when: t };
    }
    const seasons = (d.seasons || []).filter((x) => x.season_number > 0 && x.air_date);
    const latest = seasons[seasons.length - 1];
    if (latest) {
      const t = Date.parse(latest.air_date);
      // Temporada estrenada en los últimos 90 días y después de la última vez que tocaste la serie
      if (now - t < 90 * dayMs && t <= now && t > since && latest.season_number > 1) return { ...base, t, upcoming: false, label: tr('Temporada {0}', [latest.season_number]), when: t };
    }
    return null;
  });

  const mv = await inBatches(movies, 8, async (it) => {
    const d = await fetchFromTMDB(`/movie/${it.id}`, { language: langNow(), append_to_response: 'release_dates,watch/providers' });
    if (!d) return null;
    const rel = (d.release_dates?.results || []);
    const digital = (cc) => (rel.find((r) => r.iso_3166_1 === cc)?.release_dates || []).filter((x) => x.type === 4).map((x) => Date.parse(x.release_date)).sort()[0];
    const t = digital('ES') || digital('US');
    const prov = d['watch/providers']?.results?.ES;
    const where = (prov?.flatrate || prov?.rent || prov?.buy || [])[0]?.provider_name || null;
    const base = { type: 'movie', id: d.id, title: d.title || it.title, poster: d.poster_path ? imageUrl(d.poster_path, 'w342') : null, raw: { ...d, media_type: 'movie' } };
    if (t && t - now < 30 * dayMs && now - t < 60 * dayMs) return { ...base, t, upcoming: t > now, label: where ? tr('En {0}', [where]) : tr('En digital'), when: t };
    return null;
  });

  // Lo nuevo de la gente y compañías que sigues
  const inLib = new Set();
  Object.entries(FIELD_BY_TYPE_LOCAL).forEach(([t, f]) => (userData?.[f] || []).forEach((it) => it && inLib.add(`${t}-${it.id}`)));
  const fol = await inBatches(following.slice(0, 30), 5, async (f) => {
    const w = await getWorks(f.kind, f.id, f.name);
    return (w?.items || []).filter((c) => {
      const t = Date.parse(c.date || '');
      return t && now - t < 60 * dayMs && t - now < 120 * dayMs && !inLib.has(`${c.type}-${c.id}`);
    }).slice(0, 3).map((c) => {
      const t = Date.parse(c.date);
      return { type: c.type, id: c.id, title: c.title, poster: c.image, t, upcoming: t > now, label: tr('De {0}', [f.name]), when: t, raw: { ...c.raw, media_type: c.type } };
    });
  });

  // Primero lo que ya está disponible (más reciente primero) y después lo que llega pronto
  const dedupe = new Set();
  const items = [...tv, ...mv, ...fol.flat()].filter((x) => x && !dedupe.has(`${x.type}-${x.id}`) && dedupe.add(`${x.type}-${x.id}`)).filter(Boolean).sort((a, b) => (a.upcoming - b.upcoming) || (a.upcoming ? a.t - b.t : b.t - a.t)).slice(0, 20)
    .map(({ raw, ...x }) => ({ ...x, raw: Object.fromEntries(Object.entries({ id: raw.id, title: raw.title, name: raw.name, poster_path: raw.poster_path, background_image: raw.background_image, image: raw.image, authors: raw.authors, released: raw.released, publishedDate: raw.publishedDate, release_date: raw.release_date, first_air_date: raw.first_air_date, vote_average: raw.vote_average, media_type: raw.media_type }).filter(([, v]) => v !== undefined && v !== null)) }));
  AsyncStorage.setItem(key, JSON.stringify({ at: Date.now(), items })).catch(() => {});
  return items;
};

// ---------- ¿Qué veo hoy? ----------
// Elige algo al azar según tus filtros, dando más peso a lo que se parece a lo que has puntuado alto.
const genreIdsOf = (it) => (it?.genres || it?.genre_ids || []).map((g) => (typeof g === 'object' ? g?.id : g)).filter((x) => x !== undefined && x !== null).map(Number);
const runtimeOf = (d, type) => (type === 'movie' ? Number(d?.runtime) || 0 : Number((d?.episode_run_time || [])[0]) || Number(d?.last_episode_to_air?.runtime) || 0);

export const pickWhatToWatch = async ({ type = 'movie', genre = null, maxRuntime = 0, source = 'any', exclude = [] }, userData) => {
  const field = type === 'movie' ? 'watchedMovies' : 'watchedTVShows';
  const mine = Array.isArray(userData?.[field]) ? userData[field] : [];
  const inLib = new Set(mine.map((x) => String(x?.id)));
  const skip = new Set(exclude.map(String));
  // Afinidad por género: suma de (nota - 5,5) de lo que has puntuado
  const aff = {};
  mine.forEach((it) => {
    const r = Number(it?.userRating) || 0;
    if (!r) return;
    genreIdsOf(it).forEach((g) => { aff[g] = (aff[g] || 0) + (r - 5.5); });
  });
  const affinity = (ids) => ids.reduce((a, g) => a + (aff[g] || 0), 0);
  const maxAff = Math.max(1, ...Object.values(aff).map((v) => Math.abs(v)));
  const topGenres = Object.entries(aff).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([g]) => Number(g));
  const genreName = (g) => GENRES.find((x) => x[type] === g)?.name;
  const okGenre = (ids) => !genre || ids.includes(genre);
  const cands = [];

  if (source !== 'new') {
    const pend = shuffle(mine.filter((x) => x && x.status === 'Watchlist' && !skip.has(String(x.id)))).slice(0, 14);
    const det = await inBatches(pend, 7, (x) => fetchFromTMDB(`/${type}/${x.id}`, { language: langNow() }));
    det.forEach((d) => {
      if (!d?.id) return;
      const ids = (d.genres || []).map((g) => g.id);
      const rt = runtimeOf(d, type);
      if (!okGenre(ids) || (maxRuntime && rt && rt > maxRuntime)) return;
      cands.push({ d, rt, score: 2 + affinity(ids) / maxAff * 2 + (d.vote_average || 0) / 4, reason: tr('Lo tienes en pendientes') });
    });
  }

  if (source !== 'pending') {
    const rated = mine.filter((x) => Number(x?.userRating) >= 8).sort((a, b) => b.userRating - a.userRating);
    const pool = rated.length ? rated : mine.filter((x) => Number(x?.userRating) >= 7);
    const seeds = shuffle(pool.slice(0, 25)).slice(0, 3);
    const recs = await inBatches(seeds, 3, async (s) => {
      const d = await fetchFromTMDB(`/${type}/${s.id}/recommendations`, { language: langNow() });
      return (d?.results || []).map((r) => ({ r, seed: s }));
    });
    recs.flat().filter(Boolean).forEach(({ r, seed }) => {
      if (!r?.id || inLib.has(String(r.id)) || skip.has(String(r.id))) return;
      if ((r.vote_count || 0) < 150 || (r.vote_average || 0) < 6.5 || !r.poster_path || !okGenre(r.genre_ids || [])) return;
      cands.push({ d: r, score: 3 + affinity(r.genre_ids || []) / maxAff * 2 + (r.vote_average || 0) / 4, reason: tr('Porque le diste {0} a {1}', [seed.userRating, seed.title || seed.name]) });
    });
    const g = genre || (topGenres.length ? topGenres[Math.floor(Math.random() * topGenres.length)] : null);
    const disc = await fetchFromTMDB(`/discover/${type}`, {
      language: langNow(),
      sort_by: 'vote_average.desc',
      'vote_count.gte': type === 'movie' ? '1500' : '400',
      'vote_average.gte': '7',
      page: String(1 + Math.floor(Math.random() * 5)),
      ...(g ? { with_genres: String(g) } : {}),
      ...(type === 'movie' && maxRuntime ? { 'with_runtime.lte': String(maxRuntime) } : {}),
      ...(type === 'tv' && maxRuntime ? { 'with_runtime.lte': String(maxRuntime) } : {}),
    }).catch(() => null);
    (disc?.results || []).forEach((r) => {
      if (!r?.id || inLib.has(String(r.id)) || skip.has(String(r.id)) || !r.poster_path) return;
      cands.push({ d: r, score: 1.5 + affinity(r.genre_ids || []) / maxAff * 2 + (r.vote_average || 0) / 4, reason: g && !genre && genreName(g) ? tr('Te suele gustar: {0}', [genreName(g)]) : tr('Muy bien valorada') });
    });
  }

  // Sorteo con peso, comprobando la duración de lo que no la traía
  const seen = new Set();
  const list = cands.filter((c) => !seen.has(c.d.id) && seen.add(c.d.id));
  for (let tries = 0; tries < 8 && list.length; tries++) {
    const total = list.reduce((a, c) => a + Math.max(0.3, c.score), 0);
    let x = Math.random() * total;
    let idx = 0;
    for (; idx < list.length - 1; idx++) { x -= Math.max(0.3, list[idx].score); if (x <= 0) break; }
    const c = list.splice(idx, 1)[0];
    let rt = c.rt;
    let d = c.d;
    if (!rt) {
      const full = await fetchFromTMDB(`/${type}/${d.id}`, { language: langNow() }).catch(() => null);
      if (full) { rt = runtimeOf(full, type); d = { ...d, ...full }; }
    }
    if (maxRuntime && rt && rt > maxRuntime) continue;
    return { type, reason: c.reason, runtime: rt, raw: { ...d, media_type: type } };
  }
  return null;
};

const FIELD_BY_TYPE_LOCAL = { movie: 'watchedMovies', tv: 'watchedTVShows', game: 'playedGames', book: 'readBooks' };

// ---------- Obras de una compañía, estudio o autor ----------
// kind: company (IGDB, juegos), studio (TMDB, películas y series), author (libros)
const BAD_GAME_CATEGORIES = new Set([1, 2, 3, 5, 6, 7, 12, 13, 14]);
export const getWorks = async (kind, id, name) => {
  if (kind === 'company') {
    const [info, inv] = await Promise.all([
      igdbRequest('companies', `fields name,description,logo.url,country,start_date; where id = ${Number(id)};`).catch(() => []),
      igdbRequest('involved_companies', `fields developer,publisher,game.name,game.cover.url,game.first_release_date,game.total_rating,game.total_rating_count,game.version_parent,game.category; where company = ${Number(id)}; limit 500;`).catch(() => []),
    ]);
    const map = new Map();
    (Array.isArray(inv) ? inv : []).forEach((x) => {
      const g = x.game;
      if (!g?.id || g.version_parent || !g.cover?.url || BAD_GAME_CATEGORIES.has(g.category)) return;
      const prev = map.get(g.id) || { dev: false, pub: false, g };
      prev.dev = prev.dev || !!x.developer;
      prev.pub = prev.pub || !!x.publisher;
      map.set(g.id, prev);
    });
    const items = [...map.values()].map(({ g, dev, pub }) => {
      const released = g.first_release_date ? new Date(g.first_release_date * 1000).toISOString().slice(0, 10) : '';
      const c = toCard('game', { id: g.id, name: g.name, background_image: `https:${g.cover.url.replace('t_thumb', 't_cover_big')}`, released, rating: g.total_rating || null });
      return { ...c, role: dev && pub ? tr('Desarrollo y edición') : dev ? tr('Desarrollo') : tr('Edición'), dev, pub, pop: g.total_rating_count || 0, date: released };
    });
    const i = Array.isArray(info) ? info[0] : null;
    return { title: i?.name || name, image: i?.logo?.url ? `https:${i.logo.url.replace('t_thumb', 't_logo_med')}` : null, description: i?.description || '', items };
  }
  if (kind === 'studio') {
    const pages = await Promise.all([
      ...[1, 2, 3].map((page) => fetchFromTMDB('/discover/movie', { language: langNow(), with_companies: String(id), sort_by: 'popularity.desc', page: String(page) }).catch(() => null)),
      fetchFromTMDB('/discover/tv', { language: langNow(), with_companies: String(id), sort_by: 'popularity.desc' }).catch(() => null),
      fetchFromTMDB(`/company/${id}`).catch(() => null),
    ]);
    const info = pages.pop();
    const items = [];
    pages.forEach((p, k) => (p?.results || []).forEach((x) => {
      const type = k === 3 ? 'tv' : 'movie';
      const c = toCard(type, x);
      if (c?.image) items.push({ ...c, role: type === 'tv' ? tr('Serie') : null, pop: x.vote_count || 0, date: x.release_date || x.first_air_date || '' });
    }));
    return { title: info?.name || name, image: info?.logo_path ? imageUrl(info.logo_path, 'w185') : null, description: info?.description || '', items };
  }
  if (kind === 'author') {
    const res = await searchBooks(`inauthor:"${name}"`).catch(() => []);
    const want = normTitleLocal(name);
    const seen = new Set();
    const items = [];
    (res || []).forEach((b) => {
      const authors = (b.authors || []).map(normTitleLocal);
      if (authors.length && !authors.some((a) => a.includes(want) || want.includes(a))) return;
      const k = normTitleLocal(b.name || b.title);
      if (!k || seen.has(k) || /resumen|summary|study guide|analisis de/i.test(b.name || b.title || '')) return;
      if (!b.background_image || /placeholder/.test(b.background_image)) return;
      seen.add(k);
      const c = toCard('book', b);
      const date = /^\d{4}/.test(String(b.released || '')) ? String(b.released) : '';
      if (c?.image) items.push({ ...c, pop: Number(b.ratings_count) || 0, date });
    });
    return { title: name, image: null, description: '', items };
  }
  return null;
};
const normTitleLocal = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, '').trim();

// ---------- ¿Qué juego / qué leo hoy? ----------
export const GAME_GENRES = [
  { get name() { return tr('Aventura'); }, id: 31 }, { name: 'Rol', id: 12 }, { name: 'Shooter', id: 5 }, { name: 'Plataformas', id: 8 },
  { get name() { return tr('Estrategia'); }, id: 15 }, { name: 'Indie', id: 32 }, { name: 'Puzle', id: 9 }, { name: 'Lucha', id: 4 },
  { get name() { return tr('Carreras'); }, id: 10 }, { name: 'Deportes', id: 14 }, { name: 'Simulación', id: 13 },
];
export const BOOK_GENRES = [
  { get name() { return tr('Fantasía'); }, q: 'fantasy' }, { name: 'Ciencia ficción', q: 'science fiction' }, { name: 'Misterio', q: 'mystery' },
  { get name() { return tr('Thriller'); }, q: 'thriller' }, { name: 'Romance', q: 'romance' }, { name: 'Terror', q: 'horror' }, { name: 'Historia', q: 'history' },
];
const pickWeighted = (list) => {
  const total = list.reduce((a, c) => a + Math.max(0.3, c.score), 0);
  let x = Math.random() * total;
  for (let i = 0; i < list.length; i++) { x -= Math.max(0.3, list[i].score); if (x <= 0) return i; }
  return list.length - 1;
};
const gameCard = (g) => toCard('game', {
  id: g.id, name: g.name, background_image: g.cover?.url ? `https:${g.cover.url.replace('t_thumb', 't_cover_big')}` : null,
  released: g.first_release_date ? new Date(g.first_release_date * 1000).toISOString().slice(0, 10) : '', rating: g.total_rating || null, summary: g.summary,
});

// Juegos: duración en horas (game_time_to_beats), afinidad por "juegos parecidos" a los que puntuaste alto
export const pickGame = async ({ genre = null, maxHours = 0, source = 'any', exclude = [] }, userData) => {
  const mine = Array.isArray(userData?.playedGames) ? userData.playedGames : [];
  const inLib = new Set(mine.map((x) => String(x?.id)));
  const skip = new Set(exclude.map(String));
  const F = 'fields name,cover.url,first_release_date,total_rating,total_rating_count,genres,summary,similar_games;';
  const cands = [];
  if (source !== 'new') {
    const pend = shuffle(mine.filter((x) => x && x.status === 'Watchlist' && !skip.has(String(x.id)))).slice(0, 30);
    if (pend.length) {
      const r = await igdbRequest('games', `${F} where id = (${pend.map((x) => Number(x.id)).filter(Boolean).join(',')}); limit 50;`).catch(() => []);
      (r || []).forEach((g) => { if (!genre || (g.genres || []).includes(genre)) cands.push({ g, score: 3 + (g.total_rating || 60) / 30, reason: tr('Lo tienes en pendientes') }); });
    }
  }
  if (source !== 'pending') {
    const top = shuffle(mine.filter((x) => Number(x?.userRating) >= 8)).slice(0, 3);
    if (top.length) {
      const r = await igdbRequest('games', `fields similar_games; where id = (${top.map((x) => Number(x.id)).join(',')});`).catch(() => []);
      const sim = [...new Set((r || []).flatMap((g) => g.similar_games || []))].filter((id) => !inLib.has(String(id)) && !skip.has(String(id))).slice(0, 40);
      if (sim.length) {
        const games = await igdbRequest('games', `${F} where id = (${sim.join(',')}) & cover != null & total_rating_count > 30; limit 50;`).catch(() => []);
        const seedOf = (g) => top.find((t) => (r.find((x) => String(x.id) === String(t.id))?.similar_games || []).includes(g.id));
        (games || []).forEach((g) => {
          if (genre && !(g.genres || []).includes(genre)) return;
          const s = seedOf(g);
          cands.push({ g, score: 3 + (g.total_rating || 60) / 30, reason: s ? tr('Porque le diste {0} a {1}', [s.userRating, s.title || s.name]) : tr('Parecido a lo que te gusta') });
        });
      }
    }
    const disc = await igdbRequest('games', `${F} where cover != null & total_rating >= 80 & total_rating_count >= 150${genre ? ` & genres = (${genre})` : ''}; sort total_rating_count desc; limit 50; offset ${Math.floor(Math.random() * 60)};`).catch(() => []);
    (disc || []).forEach((g) => { if (!inLib.has(String(g.id)) && !skip.has(String(g.id))) cands.push({ g, score: 1.5 + (g.total_rating || 60) / 30, reason: tr('Muy bien valorado') }); });
  }
  const seen = new Set();
  const list = cands.filter((c) => !seen.has(c.g.id) && seen.add(c.g.id));
  for (let tries = 0; tries < 8 && list.length; tries++) {
    const c = list.splice(pickWeighted(list), 1)[0];
    let hours = 0;
    const ttb = await igdbRequest('game_time_to_beats', `fields normally,hastily; where game_id = ${c.g.id};`).catch(() => []);
    const secs = ttb?.[0]?.normally || ttb?.[0]?.hastily || 0;
    hours = secs ? Math.round(secs / 3600) : 0;
    if (maxHours && hours && hours > maxHours) continue;
    const card = gameCard(c.g);
    return { type: 'game', reason: c.reason, hours, raw: card.raw, card };
  }
  return null;
};

// Libros: de tus pendientes, por género o de las listas de libros de la app
export const pickBook = async ({ genre = null, source = 'any', exclude = [], pool = [] }, userData) => {
  const mine = Array.isArray(userData?.readBooks) ? userData.readBooks : [];
  const inLib = new Set(mine.map((x) => normTitleLocal(x?.title || x?.name)));
  const skip = new Set(exclude.map(String));
  const cands = [];
  if (source !== 'new' && !genre) {
    mine.filter((x) => x && x.status === 'Watchlist' && !skip.has(String(x.id))).forEach((b) => cands.push({ raw: b, score: 3, reason: tr('Lo tienes en pendientes') }));
  }
  if (source !== 'pending') {
    if (genre) {
      const r = await searchBooks(`subject:"${genre}"`).catch(() => []);
      (r || []).filter((b) => b.background_image && !/placeholder/.test(b.background_image) && Number(b.ratings_count) >= 5)
        .forEach((b) => { if (!inLib.has(normTitleLocal(b.name)) && !skip.has(String(b.id))) cands.push({ raw: b, score: 1 + Math.min(3, Number(b.ratings_count) / 200), reason: tr('Bien valorado en su género') }); });
    } else {
      pool.forEach((p) => { if (!inLib.has(normTitleLocal(p.item.title)) && !skip.has(String(p.item.id))) cands.push({ raw: { id: p.item.id, name: p.item.title, title: p.item.title, image: p.item.image, released: p.item.year ? String(p.item.year) : '' }, score: 1.5, reason: tr('De la lista «{0}»', [p.list]) }); });
    }
  }
  if (!cands.length) return null;
  const c = cands[pickWeighted(cands)];
  return { type: 'book', reason: c.reason, raw: c.raw, card: toCard('book', c.raw) };
};

// ---------- Tráilers del momento ----------
// Películas y series en tendencia o a punto de estrenarse con un tráiler reciente (TMDB),
// y juegos muy esperados con vídeo (IGDB). Ordenados por lo más reciente.
const trailerOf = (videos) => (videos || [])
  .filter((v) => v && v.site === 'YouTube' && v.key && (v.type === 'Trailer' || v.type === 'Teaser'))
  .sort((a, b) => (Date.parse(b.published_at || 0) || 0) - (Date.parse(a.published_at || 0) || 0))[0] || null;

export const getTrendingTrailers = async (types = ['movie', 'tv', 'game']) => {
  const want = types.filter((t) => t === 'movie' || t === 'tv' || t === 'game');
  if (!want.length) return [];
  const key = `trailers.v1:${langNow()}:${want.sort().join(',')}`;
  try {
    const c = JSON.parse((await AsyncStorage.getItem(key)) || 'null');
    if (c && Date.now() - c.at < 6 * 3600e3 && c.items?.length) return c.items;
  } catch (e) { /* nada */ }
  const now = Date.now();
  const out = [];
  for (const type of want.filter((t) => t !== 'game')) {
    const lists = await Promise.all([
      fetchFromTMDB(`/trending/${type}/week`, { language: langNow() }).catch(() => null),
      fetchFromTMDB(type === 'movie' ? '/movie/upcoming' : '/tv/on_the_air', { language: langNow(), region: 'ES' }).catch(() => null),
    ]);
    const seen = new Set();
    const pool = lists.flatMap((l) => l?.results || []).filter((x) => x && x.poster_path && !seen.has(x.id) && seen.add(x.id)).slice(0, 18);
    const withVideo = await inBatches(pool, 6, async (x) => {
      const v = await fetchFromTMDB(`/${type}/${x.id}/videos`, { language: langNow(), include_video_language: 'es,en,null' });
      const t = trailerOf(v?.results);
      if (!t) return null;
      const published = Date.parse(t.published_at || '') || 0;
      if (published && now - published > 120 * dayMs) return null; // solo tráilers recientes
      const card = toCard(type, x);
      return { type, id: x.id, title: card.title, image: card.image, videoKey: t.key, videoName: t.name, published, raw: { ...card.raw, media_type: type } };
    });
    out.push(...withVideo.filter(Boolean));
  }
  if (want.includes('game')) {
    const since = Math.floor(now / 1000) - 60 * 86400;
    const games = await igdbRequest('games', `fields name,cover.url,first_release_date,total_rating,hypes,updated_at,videos.video_id,videos.name; where videos != null & cover != null & (hypes > 15 | (first_release_date > ${since} & total_rating_count > 10)); sort hypes desc; limit 15;`).catch(() => []);
    (games || []).forEach((g) => {
      const vids = (g.videos || []).filter((v) => v.video_id);
      const v = vids.find((x) => /trailer|tráiler/i.test(x.name || '')) || vids[vids.length - 1];
      if (!v) return;
      const card = gameCard(g);
      out.push({ type: 'game', id: g.id, title: card.title, image: card.image, videoKey: v.video_id, videoName: v.name || 'Trailer', published: (g.updated_at || 0) * 1000, raw: { ...card.raw, media_type: 'game' } });
    });
  }
  // Más recientes primero, alternando tipos para que no salgan todos seguidos
  const byType = {};
  out.sort((a, b) => b.published - a.published).forEach((x) => { (byType[x.type] = byType[x.type] || []).push(x); });
  const mixed = [];
  for (let i = 0; mixed.length < out.length; i++) Object.keys(byType).forEach((t) => { if (byType[t][i]) mixed.push(byType[t][i]); });
  const items = mixed.slice(0, 18);
  AsyncStorage.setItem(key, JSON.stringify({ at: Date.now(), items })).catch(() => {});
  return items;
};
