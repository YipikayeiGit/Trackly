// Motor de misiones, puntos y niveles de Trackly.
// Lo usan la app (para mostrar el progreso al momento) y la tarea programada
// del servidor (que guarda los puntos oficiales en gamification/{uid}).
// Por eso no importa nada: solo funciones puras sobre datos.

export const FIELD_BY_TYPE = {
  movie: 'watchedMovies',
  tv: 'watchedTVShows',
  game: 'playedGames',
  book: 'readBooks',
};

export const DONE_STATUS = {
  movie: 'Watched',
  tv: 'Watched',
  game: 'Played',
  book: 'Read',
};

// Puntos por cada elemento terminado. Se calculan a partir de lo que hay ahora
// en la biblioteca, así que quitar y volver a poner el visto no da puntos de más.
export const POINTS_PER_ITEM = { movie: 10, tv: 25, game: 30, book: 30 };

// Nivel n empieza en 50·n·(n−1) puntos: 0, 100, 300, 600, 1000, 1500…
export const levelStart = (n) => 50 * n * (n - 1);
export const levelFor = (points) => {
  let n = 1;
  while (levelStart(n + 1) <= points) n++;
  return n;
};

const toTime = (v) => {
  if (!v) return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Date.parse(v) || 0;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  if (typeof v._seconds === 'number') return v._seconds * 1000;
  return 0;
};

// Fecha en la que se terminó (o se tocó por última vez) un elemento
// 'long_ago' = el usuario lo marcó como visto "hace tiempo": sin fecha (no cuenta en temporadas)
export const doneTime = (it) => {
  if (it?.watchedAt === 'long_ago') return 0;
  return toTime(it?.watchedAt) || toTime(it?.updatedAt) || toTime(it?.timestamp) || toTime(it?.addedAt);
};
// Para ordenar la actividad: cuándo se tocó por última vez
export const touchTime = (it) => toTime(it?.updatedAt) || toTime(it?.timestamp) || toTime(it?.addedAt);

// Elementos terminados de un tipo, como [{ id, t }]
export const completedOf = (userData, type) => {
  const arr = userData && Array.isArray(userData[FIELD_BY_TYPE[type]]) ? userData[FIELD_BY_TYPE[type]] : [];
  const seen = new Set();
  const out = [];
  for (const it of arr) {
    if (!it || it.id === undefined || it.id === null || it.status !== DONE_STATUS[type]) continue;
    const id = String(it.id);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, t: doneTime(it), n: normTitle(it.title || it.name) });
  }
  return out;
};

// Los libros tienen muchas ediciones (ids distintos): en sus listas se compara por título
export const normTitle = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\(.*?\)|:.*$/g, '').replace(/[^a-z0-9ñ]+/g, ' ').trim();

const dayStart = (s) => Date.parse(`${s}T00:00:00Z`);
const dayEnd = (s) => Date.parse(`${s}T23:59:59Z`);

// userData: documento del usuario (watchedMovies, watchedTVShows…)
// config: { seasons, missions } (publicData/missions)
// lists: { [id]: { items: [{ id }] } } (publicData/lists)
export const computeGamification = (userData, config, lists, now = Date.now()) => {
  const seasons = Array.isArray(config?.seasons) ? config.seasons : [];
  const missionsDef = Array.isArray(config?.missions) ? config.missions : [];
  const seasonById = Object.fromEntries(seasons.map((s) => [s.id, s]));
  const done = {};
  for (const type of Object.keys(FIELD_BY_TYPE)) done[type] = completedOf(userData, type);

  const missions = missionsDef.map((m) => {
    const season = m.season ? seasonById[m.season] : null;
    const list = m.listId ? lists?.[m.listId] : null;
    const listIds = list ? new Set((list.items || []).map((i) => String(i.id))) : null;
    const listTitles = list && m.type === 'book' ? new Set((list.items || []).map((i) => normTitle(i.title)).filter(Boolean)) : null;
    const target = m.target === 'all' ? (list?.items?.length || 0) : Number(m.target) || 0;
    let pool = done[m.type] || [];
    if (listIds) pool = pool.filter((x) => listIds.has(x.id) || (listTitles && x.n && listTitles.has(x.n)));
    if (season) {
      const a = dayStart(season.start);
      const b = dayEnd(season.end);
      pool = pool.filter((x) => x.t >= a && x.t <= b);
    }
    const progress = Math.min(pool.length, target || pool.length);
    const completed = target > 0 && pool.length >= target;
    const active = season ? now >= dayStart(season.start) && now <= dayEnd(season.end) : true;
    const expired = season ? now > dayEnd(season.end) : false;
    return {
      ...m,
      target,
      progress,
      completed,
      active,
      expired,
      matchedIds: pool.map((x) => x.id),
    };
  });

  let itemPoints = 0;
  for (const type of Object.keys(FIELD_BY_TYPE)) itemPoints += (done[type] || []).length * (POINTS_PER_ITEM[type] || 0);
  let points = itemPoints;
  const badges = [];
  for (const m of missions) {
    if (!m.completed) continue;
    points += Number(m.points) || 0;
    if (m.badge) badges.push({ ...m.badge, from: m.id });
  }

  const seasonsOut = seasons.map((s) => {
    const own = missions.filter((m) => m.season === s.id);
    const completedMissions = own.filter((m) => m.completed).length;
    const doneSeason = completedMissions >= (Number(s.required) || own.length || 1);
    if (doneSeason) {
      points += Number(s.bonus) || 0;
      if (s.badge) badges.push({ ...s.badge, from: s.id });
    }
    const end = dayEnd(s.end);
    return {
      ...s,
      total: own.length,
      completedMissions,
      done: doneSeason,
      active: now >= dayStart(s.start) && now <= end,
      daysLeft: Math.max(0, Math.ceil((end - now) / 86400000)),
    };
  });

  const level = levelFor(points);
  return {
    points,
    level,
    levelStart: levelStart(level),
    nextLevelAt: levelStart(level + 1),
    badges,
    missions,
    seasons: seasonsOut,
    completedCount: missions.filter((m) => m.completed).length,
    itemPoints,
  };
};
