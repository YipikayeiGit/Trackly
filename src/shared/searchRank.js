// Motor de búsqueda: parecido entre títulos y búsqueda tolerante a faltas.
// Sin dependencias de React Native: lo usa la app y se prueba con Node.

// Minúsculas, sin tildes ni signos, espacios simples ("Matar a un Ruiseñor!" -> "matar a un ruisenor")
export const normQ = (x) => String(x || '')
  .toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/&/g, ' and ')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

// Distancia de edición con transposiciones (Damerau-Levenshtein simplificada)
const dist = (a, b) => {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
};
const ratio = (a, b) => 1 - dist(a, b) / Math.max(a.length, b.length, 1);

// Cuánto se parece un título a lo buscado (0 a 1)
export const titleScore = (title, query) => {
  const t = normQ(title);
  const q = normQ(query);
  if (!t || !q) return 0;
  if (t === q) return 1;
  if (t.startsWith(q + ' ') || t.startsWith(q)) return 0.95;
  if (t.includes(q)) return 0.9;
  const tw = t.split(' ');
  const qw = q.split(' ');
  // El trozo del título del mismo número de palabras que más se parece (cerca del principio)
  let best = ratio(t, q);
  for (let i = 0; i + qw.length <= tw.length && i <= 3; i++) best = Math.max(best, ratio(tw.slice(i, i + qw.length).join(' '), q));
  // Palabras de la búsqueda que aparecen (aunque sea con una falta) en el título
  const hits = qw.filter((w) => tw.some((x) => x === w || (w.length >= 4 && ratio(x, w) >= 0.75))).length;
  best = Math.max(best, (hits / qw.length) * 0.92);
  return Math.min(best, 0.88);
};

// Mejor parecido de una tarjeta (título traducido u original)
export const cardScore = (c, q) => {
  const r = c?.raw || {};
  return Math.max(
    titleScore(c?.title, q),
    titleScore(r.original_title || r.original_name, q),
    titleScore(r.name, q),
  );
};

const keyOf = (c) => `${c?.type}:${c?.id}`;

// Variantes de la búsqueda para cuando no hay nada parecido (por una falta de ortografía):
// quitando cada palabra de una en una y, si es una sola palabra, su principio.
export const queryVariants = (q) => {
  const words = normQ(q).split(' ').filter(Boolean);
  const out = [];
  if (words.length >= 2) {
    // Primero quitando las palabras más largas (donde suele estar la falta)
    const order = words.map((w, i) => i).sort((a, b) => words[b].length - words[a].length);
    for (const i of order) {
      if (words[i].length < 3) continue;
      const v = words.filter((_, j) => j !== i).join(' ');
      if (v.replace(/ /g, '').length >= 3 && !out.includes(v)) out.push(v);
    }
  } else if (words[0] && words[0].length >= 6) {
    out.push(words[0].slice(0, Math.ceil(words[0].length * 0.6)));
  }
  return out.slice(0, 3);
};

// Busca con tolerancia a faltas. `search(texto)` devuelve tarjetas.
// Si ya hay algo muy parecido, se queda la búsqueda normal (ordenada por parecido).
export const fuzzySearch = async (search, q, { good = 0.85, keep = 0.72 } = {}) => {
  const primary = (await search(q).catch(() => [])) || [];
  const scoredPrimary = primary.map((c, i) => ({ c, s: cardScore(c, q), i }));
  if (scoredPrimary.some((x) => x.s >= good) || normQ(q).length < 4) return rankByScore(scoredPrimary);
  const variants = queryVariants(q);
  if (!variants.length) return primary;
  const extra = (await Promise.all(variants.map((v) => search(v).catch(() => [])))).flat();
  const seen = new Set();
  const all = [];
  [...primary, ...extra].forEach((c, i) => {
    const k = keyOf(c);
    if (!c || seen.has(k)) return;
    seen.add(k);
    all.push({ c, s: cardScore(c, q), i });
  });
  const close = all.filter((x) => x.s >= keep).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.c);
  const closeKeys = new Set(close.map(keyOf));
  return [...close, ...primary.filter((c) => c && !closeKeys.has(keyOf(c)))];
};

// Lo muy parecido primero (por parecido); el resto en el orden en que vino
export const rankCards = (cards, q) => rankByScore((cards || []).filter(Boolean).map((c, i) => ({ c, s: cardScore(c, q), i })));
const rankByScore = (scored) => {
  const top = scored.filter((x) => x.s >= 0.85).sort((a, b) => b.s - a.s || a.i - b.i);
  const rest = scored.filter((x) => x.s < 0.85).sort((a, b) => a.i - b.i);
  return [...top, ...rest].map((x) => x.c);
};

// Mezcla de varias categorías: lo que más se parece arriba, sea del tipo que sea;
// después, el resto alternando categorías como antes.
export const mergeRanked = (lists, q, max = 60) => {
  const inter = [];
  for (let i = 0; inter.length < max * 2 && lists.some((l) => l[i]); i++) for (const l of lists) if (l[i]) inter.push(l[i]);
  const scored = inter.filter((c) => c && c.title).map((c, i) => ({ c, s: cardScore(c, q), i }));
  return rankByScore(scored).slice(0, max);
};
