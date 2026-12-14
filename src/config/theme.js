import { tr } from '../i18n/tr';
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
  movie: { get label() { return tr('Película'); }, get plural() { return tr('Películas'); }, icon: 'movie', color: '#E5533D', route: 'MovieDetails', get done() { return tr('vio'); }, get doing() { return tr('está viendo'); } },
  tv: { get label() { return tr('Serie'); }, get plural() { return tr('Series'); }, icon: 'tv', color: '#B388FF', route: 'TVDetails', get done() { return tr('terminó'); }, get doing() { return tr('está viendo'); } },
  game: { get label() { return tr('Juego'); }, get plural() { return tr('Juegos'); }, icon: 'sports-esports', color: '#4CAF50', route: 'GameDetails', get done() { return tr('terminó'); }, get doing() { return tr('está jugando a'); } },
  book: { get label() { return tr('Libro'); }, get plural() { return tr('Libros'); }, icon: 'menu-book', color: '#F2C14E', route: 'BookDetails', get done() { return tr('leyó'); }, get doing() { return tr('está leyendo'); } },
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
  if (diff < 60) return tr('ahora');
  if (diff < 3600) return tr('hace {0} min', [Math.floor(diff / 60)]);
  if (diff < 86400) return tr('hace {0} h', [Math.floor(diff / 3600)]);
  const d = Math.floor(diff / 86400);
  if (d === 1) return tr('ayer');
  if (d < 30) return tr('hace {0} días', [d]);
  const m = Math.floor(d / 30);
  if (m < 12) return m === 1 ? tr('hace 1 mes') : tr('hace {0} meses', [m]);
  const y = Math.floor(m / 12);
  return y === 1 ? tr('hace 1 año') : tr('hace {0} años', [y]);
};

// Convierte un elemento de lista, actividad o recomendación en uno que
// entienden las fichas y saveItem
// Datos de un elemento que son de la persona que lo guardó (su nota, su comentario, sus fechas…).
// Al abrir o añadir algo que viene de otro usuario no se pueden copiar como si fueran tuyos.
const PERSONAL_FIELDS = ['userRating', 'comment', 'watchedAt', 'tvProgress', 'status', 'timestamp', 'updatedAt', 'addedAt', 'additionalInfo', 'userId'];
export const normalizeItem = (type, item) => {
  const it = { ...item };
  PERSONAL_FIELDS.forEach((k) => { delete it[k]; });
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
