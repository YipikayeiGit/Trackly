// "Rebobinado": resumen del año del usuario (al estilo de los resúmenes anuales)
import { FIELD_BY_TYPE, DONE_STATUS, doneTime } from '../shared/missionsEngine';
import { GENRES } from './catalogService';
import { imageOfItem, titleOfItem } from '../config/theme';
import { tr } from '../i18n/tr';

export const REWIND_YEAR = 2026;
export const REWIND_SEEN_KEY = `rewind${REWIND_YEAR}.seen`;
// El Rebobinado se ofrece en diciembre y enero
export const rewindWindow = (d = new Date()) => d.getMonth() === 11 || d.getMonth() === 0;

// Minutos aproximados cuando el elemento no trae duración
const DEFAULT_MIN = { movie: 115, tv: 45 };

const genreNames = (it) => (Array.isArray(it?.genres) ? it.genres : [])
  .map((g) => {
    if (!g) return null;
    if (typeof g === 'object') return g.name || null;
    if (typeof g === 'string') return g;
    const hit = GENRES.find((x) => x.movie === g || x.tv === g);
    return hit ? hit.name : null;
  })
  .filter((x) => x && !/desconocid/i.test(x));

// Arquetipo según lo que más ha hecho y cómo puntúa
const archetype = (byType, avg, total) => {
  if (!total) return { id: 'newbie', emoji: '🌱', name: tr('Recién aterrizado'), desc: tr('Tu historia en Trackly acaba de empezar. El año que viene, esto va a estar lleno.') };
  const sorted = Object.entries(byType).sort((a, b) => b[1] - a[1]);
  const [top, n] = sorted[0];
  const share = n / total;
  if (avg && avg >= 8.3) return { id: 'generous', emoji: '💛', name: tr('Corazón generoso'), desc: tr('Repartes estrellas como quien reparte abrazos. Casi todo te encanta, y eso mola.') };
  if (avg && avg <= 5.5) return { id: 'critic', emoji: '🧐', name: tr('Crítico implacable'), desc: tr('Tus estrellas cuestan sangre. Si algo te gusta de verdad, es que es buenísimo.') };
  if (share < 0.5 && sorted.filter(([, v]) => v > 0).length >= 3) return { id: 'allrounder', emoji: '🦄', name: tr('Todoterreno'), desc: tr('Pelis, series, juegos, libros… A ti no te para ningún formato.') };
  const map = {
    movie: { id: 'cinephile', emoji: '🎬', name: tr('Cinéfilo de sofá'), desc: tr('Luces apagadas, palomitas y una peli detrás de otra. El cine es lo tuyo.') },
    tv: { id: 'binger', emoji: '📺', name: tr('Maratoniano'), desc: tr('«Un capítulo más» es tu frase favorita. Las temporadas no te duran nada.') },
    game: { id: 'gamer', emoji: '🎮', name: tr('Jugón de corazón'), desc: tr('El mando es una extensión de tu mano. Pocos juegos se te resisten.') },
    book: { id: 'bookworm', emoji: '📚', name: tr('Ratón de biblioteca'), desc: tr('Mientras otros miran pantallas, tú pasas páginas. Y muchas.') },
  };
  return map[top];
};

export const computeRewind = (mine, gam, friends = [], year = REWIND_YEAR, types = ['movie', 'tv', 'game', 'book']) => {
  const done = [];
  const byType = { movie: 0, tv: 0, game: 0, book: 0 };
  for (const [type, field] of Object.entries(FIELD_BY_TYPE)) {
    if (!types.includes(type)) continue;
    for (const it of (mine && mine[field]) || []) {
      if (!it || it.status !== DONE_STATUS[type]) continue;
      const t = doneTime(it);
      if (!t || new Date(t).getFullYear() !== year) continue;
      byType[type]++;
      done.push({ type, it, t });
    }
  }
  done.sort((a, b) => a.t - b.t);
  const total = done.length;

  // Horas de pantalla (pelis y series)
  let minutes = 0;
  for (const d of done) {
    if (d.type === 'movie') minutes += Number(d.it.runtime) || DEFAULT_MIN.movie;
    if (d.type === 'tv') {
      const eps = Array.isArray(d.it.additionalInfo?.watchedEpisodes) ? d.it.additionalInfo.watchedEpisodes.length : Number(d.it.number_of_episodes) || 8;
      minutes += eps * DEFAULT_MIN.tv;
    }
  }
  const hours = Math.round(minutes / 60);

  // Meses
  const months = Array(12).fill(0);
  done.forEach((d) => { months[new Date(d.t).getMonth()]++; });
  const topMonth = months.indexOf(Math.max(...months));

  // Géneros
  const gc = {};
  done.forEach((d) => genreNames(d.it).forEach((g) => { gc[g] = (gc[g] || 0) + 1; }));
  const genres = Object.entries(gc).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, n]) => ({ name, n }));

  // Lo mejor valorado
  const rated = done.filter((d) => Number(d.it.userRating) > 0);
  const avg = rated.length ? rated.reduce((a, d) => a + Number(d.it.userRating), 0) / rated.length : 0;
  const top = [...rated].sort((a, b) => Number(b.it.userRating) - Number(a.it.userRating) || b.t - a.t).slice(0, 5)
    .map((d) => ({ type: d.type, id: d.it.id, title: titleOfItem(d.it), image: imageOfItem(d.it, 'w342'), rating: Number(d.it.userRating) }));

  // Lo mejor de cada categoría (cada una tiene su peso)
  const topByType = {};
  for (const t of types) {
    const list = rated.filter((d) => d.type === t).sort((a, b) => Number(b.it.userRating) - Number(a.it.userRating) || b.t - a.t).slice(0, 3)
      .map((d) => ({ type: d.type, id: d.it.id, title: titleOfItem(d.it), image: imageOfItem(d.it, 'w342'), rating: Number(d.it.userRating) }));
    if (list.length) topByType[t] = list;
  }

  // Racha de días seguidos terminando algo
  const days = [...new Set(done.map((d) => new Date(d.t).toDateString()))].map((s) => new Date(s).getTime()).sort((a, b) => a - b);
  let streak = days.length ? 1 : 0;
  let cur = 1;
  for (let i = 1; i < days.length; i++) {
    cur = Math.round((days[i] - days[i - 1]) / 86400000) === 1 ? cur + 1 : 1;
    streak = Math.max(streak, cur);
  }

  // Amigo con más cosas en común este año
  const mineKeys = new Set(done.map((d) => `${d.type}-${d.it.id}`));
  let soulmate = null;
  for (const f of friends || []) {
    if (!f?.data) continue;
    let common = 0;
    for (const [type, field] of Object.entries(FIELD_BY_TYPE)) {
      for (const it of f.data[field] || []) if (it && it.status === DONE_STATUS[type] && mineKeys.has(`${type}-${it.id}`)) common++;
    }
    if (common && (!soulmate || common > soulmate.common)) soulmate = { name: f.name, photo: f.photo, common };
  }

  const first = done[0] ? { type: done[0].type, title: titleOfItem(done[0].it), image: imageOfItem(done[0].it, 'w342'), t: done[0].t } : null;

  return {
    year,
    total,
    byType,
    hours,
    months,
    topMonth: total ? topMonth : -1,
    genres,
    top,
    topByType,
    types,
    avg: Math.round(avg * 10) / 10,
    streak,
    soulmate,
    first,
    archetype: archetype(byType, avg, total),
    level: gam?.level || 1,
    points: gam?.points || 0,
    badges: (gam?.badges || []).length,
    missionsDone: (gam?.missions || []).filter((m) => m.completed).length,
  };
};
