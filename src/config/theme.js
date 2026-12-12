// Colores y utilidades visuales del nuevo Trackly
export const C = {
  bg: '#0F0F11',
  surface: '#1A1A1E',
  surface2: '#232329',
  border: '#2C2C33',
  text: '#F4F1EA',
  muted: '#A3A3AD',
  faint: '#6E6E78',
  accent: '#E5533D',
  gold: '#F2C14E',
  green: '#4CAF50',
  blue: '#5B8DEF',
};

export const TYPE_META = {
  movie: { label: 'Película', plural: 'Películas', icon: 'movie', color: '#E5533D', route: 'MovieDetails', done: 'vio', doing: 'está viendo' },
  tv: { label: 'Serie', plural: 'Series', icon: 'tv', color: '#B388FF', route: 'TVDetails', done: 'terminó', doing: 'está viendo' },
  game: { label: 'Juego', plural: 'Juegos', icon: 'sports-esports', color: '#4CAF50', route: 'GameDetails', done: 'terminó', doing: 'está jugando a' },
  book: { label: 'Libro', plural: 'Libros', icon: 'menu-book', color: '#F2C14E', route: 'BookDetails', done: 'leyó', doing: 'está leyendo' },
};

// Convierte cualquier campo de imagen guardado en una URL usable
export const imageUrl = (v, size = 'w342') => {
  if (!v || typeof v !== 'string') return null;
  if (v.startsWith('http://')) return `https://${v.slice(7)}`;
  if (v.startsWith('https://')) return v;
  if (v.startsWith('/')) return `https://image.tmdb.org/t/p/${size}${v}`;
  return null;
};

export const imageOfItem = (it, size) =>
  imageUrl(it?.poster_path, size) ||
  imageUrl(it?.background_image, size) ||
  imageUrl(it?.imageUrl, size) ||
  imageUrl(it?.image, size) ||
  imageUrl(it?.cover, size) ||
  imageUrl(it?.thumbnail, size) ||
  imageUrl(it?.volumeInfo?.imageLinks?.thumbnail, size) ||
  null;

export const titleOfItem = (it) => String(it?.title || it?.name || it?.volumeInfo?.title || 'Sin título');

export const yearOfItem = (it) =>
  String(it?.year || it?.release_date || it?.first_air_date || it?.released || it?.publishedDate || '').slice(0, 4);

export const relativeTime = (t) => {
  if (!t) return '';
  const diff = Math.max(0, Date.now() - t) / 1000;
  if (diff < 60) return 'ahora';
  if (diff < 3600) return `hace ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `hace ${Math.floor(diff / 3600)} h`;
  const d = Math.floor(diff / 86400);
  if (d === 1) return 'ayer';
  if (d < 30) return `hace ${d} días`;
  const m = Math.floor(d / 30);
  if (m < 12) return `hace ${m} ${m === 1 ? 'mes' : 'meses'}`;
  const y = Math.floor(m / 12);
  return `hace ${y} ${y === 1 ? 'año' : 'años'}`;
};

// Convierte un elemento de lista, actividad o recomendación en uno que
// entienden las fichas y saveItem
export const normalizeItem = (type, item) => {
  const it = { ...item };
  if (!it.title && it.name) it.title = it.name;
  if (!it.name && it.title) it.name = it.title;
  if (!it.poster_path && typeof item.image === 'string' && item.image.startsWith('/')) it.poster_path = item.image;
  if (type === 'movie' && !it.release_date && item.year) it.release_date = `${item.year}-01-01`;
  if (type === 'tv' && !it.first_air_date && item.year) it.first_air_date = `${item.year}-01-01`;
  return it;
};

// Abre la ficha de un elemento (de una actividad, lista o recomendación)
export const openItem = (navigation, type, item) => {
  const meta = TYPE_META[type];
  if (!meta || !item) return;
  navigation.navigate(meta.route, { item: normalizeItem(type, item) });
};
