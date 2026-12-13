// Detecta avances en misiones y subidas de nivel para enseñar el aviso animado.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { auth } from '../config/firebase';
import { getMyGamification } from './discoverService';

import { REWIND_SEEN_KEY, rewindWindow } from './rewindService';

const KEY = 'missionProgress.v2';
const listeners = new Set();
let timer = null;

export const onProgress = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

const emit = (events) => events.forEach((e) => listeners.forEach((fn) => fn(e)));

const run = async () => {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const g = await getMyGamification().catch(() => null);
  if (!g) return;
  const key = `${KEY}:${uid}`;
  const prevRaw = await AsyncStorage.getItem(key);
  // Mientras no se haya visto el Rebobinado (lo primero al estrenar la app nueva), sin avisos:
  // solo se guarda la foto para no mezclar niveles y misiones con la presentación
  const rewindPending = rewindWindow() && !(await AsyncStorage.getItem(REWIND_SEEN_KEY));
  const snap = {
    level: g.level,
    points: g.points,
    itemPoints: g.itemPoints,
    missions: Object.fromEntries(g.missions.map((m) => [m.id, { p: m.progress, c: m.completed }])),
    seasons: Object.fromEntries(g.seasons.map((s) => [s.id, s.done])),
  };
  await AsyncStorage.setItem(key, JSON.stringify(snap));
  if (!prevRaw || rewindPending) return; // primera vez o Rebobinado pendiente: solo se guarda la foto
  const prev = JSON.parse(prevRaw);
  // Solo hay avisos si has terminado algo nuevo. Si cambia el contenido (lista o misión nueva,
  // lista ampliada) y ya tenías vistos sus títulos, se actualiza la foto en silencio.
  if (typeof prev.itemPoints === 'number' && typeof g.itemPoints === 'number' && g.itemPoints <= prev.itemPoints) return;
  if (typeof prev.itemPoints !== 'number') return;
  const events = [];
  for (const m of g.missions) {
    const before = prev.missions?.[m.id];
    if (!before || (m.kind === 'season' && !m.active)) continue;
    if (m.completed && !before.c) events.push({ type: 'complete', mission: m });
    else if (m.progress > before.p) events.push({ type: 'progress', mission: m, from: before.p, to: m.progress });
  }
  for (const s of g.seasons) {
    if (s.done && prev.seasons && prev.seasons[s.id] === false) events.push({ type: 'season', season: s });
  }
  // Puntos ganados (por terminar algo): aviso pequeño con la barra de nivel
  if (typeof prev.points === 'number' && g.points > prev.points && !events.some((e) => e.type === 'complete' || e.type === 'season')) {
    events.unshift({ type: 'points', gained: g.points - prev.points, points: g.points, level: g.level, levelStart: g.levelStart, nextLevelAt: g.nextLevelAt });
  }
  if (prev.level && g.level > prev.level) events.push({ type: 'level', level: g.level, points: g.points });
  if (events.length) emit(events);
};

// Se llama después de guardar algo; agrupa varias llamadas seguidas
export const checkProgress = (delay = 700) => {
  clearTimeout(timer);
  timer = setTimeout(() => { run().catch(() => {}); }, delay);
};
