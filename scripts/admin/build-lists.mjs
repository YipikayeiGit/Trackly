// Publica el contenido de content/ en Firestore:
//  - content/lists.json    -> publicData/lists (listas públicas resueltas contra TMDB)
//  - content/missions.json -> publicData/missions (temporadas y misiones)
// TMDB se consulta a través del proxy de Vercel de Trackly: aquí no hay ninguna clave.
import { readFileSync } from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { authFetch } from './vercel-auth.mjs';

const API = 'https://track-all-verce.vercel.app/api/tmdb';
const LANG = 'es-ES';

const tmdb = async (endpoint, params = {}) => {
  const url = `${API}?endpoint=${encodeURIComponent(endpoint)}&params=${encodeURIComponent(JSON.stringify({ language: LANG, ...params }))}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const r = await authFetch(url);
    if (r.ok) return r.json();
    if (attempt === 3) throw new Error(`TMDB ${endpoint}: HTTP ${r.status}`);
    await new Promise((res) => setTimeout(res, 1500 * attempt));
  }
};

const toItem = (x) => ({
  id: x.id,
  title: String(x.title || x.name || '').slice(0, 200),
  year: String(x.release_date || x.first_air_date || '').slice(0, 4),
  image: x.poster_path || null,
});

const pages = async (endpoint, params, n) => {
  const out = [];
  for (let p = 1; p <= (n || 1); p++) {
    const d = await tmdb(endpoint, { ...params, page: p });
    out.push(...(d?.results || []));
    if (!d || p >= (d.total_pages || 1)) break;
  }
  return out;
};

const IGDB = 'https://track-all-verce.vercel.app/api/igdb';
const igdb = async (query, endpoint = 'games') => {
  const r = await authFetch(IGDB, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'query', endpoint, query }) });
  if (!r.ok) throw new Error(`IGDB: HTTP ${r.status}`);
  return r.json();
};
const igdbItem = (g) => ({
  id: g.id,
  title: String(g.name || '').slice(0, 200),
  year: g.first_release_date ? String(new Date(g.first_release_date * 1000).getUTCFullYear()) : '',
  image: g.cover?.url ? `https:${g.cover.url.replace('t_thumb', 't_cover_big')}` : null,
});

const BOOKS = 'https://track-all-verce.vercel.app/api/googlebooks';
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const gbooks = async (params) => {
  // Google Books limita las peticiones seguidas: pausa y reintentos
  for (let attempt = 0; attempt < 4; attempt++) {
    await sleep(350 + attempt * 1500);
    const r = await authFetch(`${BOOKS}?endpoint=${encodeURIComponent('/volumes')}&params=${encodeURIComponent(JSON.stringify(params))}`);
    if (r.ok) {
      const j = await r.json();
      if (!j?.error) return j;
    }
  }
  return null;
};

const resolvers = {
  // Libros (Google Books): primero edición en español, si no cualquiera
  async books_titles(s) {
    const out = [];
    for (const [title, author] of s.items) {
      const q = `intitle:"${title}"${author ? ` inauthor:"${author}"` : ''}`;
      let d = await gbooks({ q, maxResults: '5', printType: 'books', langRestrict: 'es' });
      if (!d?.items?.length) d = await gbooks({ q, maxResults: '5', printType: 'books' });
      // Fuera resúmenes y guías; mejor si el autor coincide y tiene portada
      const ok = (d?.items || []).filter((x) => !/resumen|summary|gu[ií]a de lectura|an[aá]lisis de/i.test(x.volumeInfo?.title || ''));
      const byAuthor = ok.filter((x) => !author || (x.volumeInfo?.authors || []).some((a) => a.toLowerCase().includes(author.toLowerCase())));
      const v = byAuthor.find((x) => x.volumeInfo?.imageLinks?.thumbnail) || ok.find((x) => x.volumeInfo?.imageLinks?.thumbnail) || byAuthor[0] || ok[0];
      if (!v) { console.warn(`  No encontrado: ${title}`); continue; }
      const thumb = v.volumeInfo?.imageLinks?.thumbnail || v.volumeInfo?.imageLinks?.smallThumbnail || null;
      out.push({
        _game: true,
        id: v.id,
        title: String(v.volumeInfo?.title || title).slice(0, 200),
        year: String(v.volumeInfo?.publishedDate || '').slice(0, 4),
        image: thumb ? thumb.replace(/^http:/, 'https:') : null,
      });
    }
    return out;
  },
  // Juegos (IGDB): los ids coinciden con los que guarda la app
  async igdb(s) {
    return (await igdb(`fields name,cover.url,first_release_date; ${s.query}`)).map(igdbItem).map((x) => ({ ...x, _game: true }));
  },
  // IGDB cambió "category" por "game_type": se prueba uno, luego el otro y, si no, sin filtrar
  // (0 = juego principal, 8 = remake, 9 = remasterización)
  async _gamesByIds(ids, extra, fields) {
    for (const typeFilter of ['& game_type = (0,8,9)', '& category = (0,8,9)', '']) {
      const out = [];
      for (let i = 0; i < ids.length; i += 200) {
        out.push(...await igdb(`fields ${fields}; where id = (${ids.slice(i, i + 200).join(',')}) & version_parent = null & cover != null ${extra} ${typeFilter}; limit 200;`));
      }
      console.log(`    ${ids.length} ids -> ${out.length} juegos (${typeFilter || 'sin filtro de tipo'})`);
      if (out.length) return out;
    }
    return [];
  },
  // Juegos de una compañía (por nombre exacto), los más valorados por la gente
  async igdb_company(s) {
    const c = (await igdb(`fields id,name; where name = "${s.name.replace(/"/g, '')}";`, 'companies'))[0];
    if (!c) { console.warn(`  Compañía no encontrada: ${s.name}`); return []; }
    const role = s.role === 'developer' ? 'developer = true' : s.role === 'publisher' ? 'publisher = true' : '(developer = true | publisher = true)';
    const inv = await igdb(`fields game; where company = ${c.id} & ${role}; limit 500;`, 'involved_companies');
    const ids = [...new Set(inv.map((x) => x.game).filter(Boolean))];
    console.log(`    ${c.name} (id ${c.id}): ${ids.length} juegos asociados`);
    const out = await resolvers._gamesByIds(ids, `& total_rating_count >= ${s.minVotes || 50}`, 'name,cover.url,first_release_date,total_rating_count');
    return out.sort((a, b) => (b.total_rating_count || 0) - (a.total_rating_count || 0)).map((g) => ({ ...igdbItem(g), _game: true }));
  },
  // Saga: franquicia o serie de IGDB por nombre, en orden de salida (solo juegos principales y remakes)
  async igdb_saga(s) {
    const name = s.name.replace(/"/g, '');
    let ids = [];
    const fr = (await igdb(`fields id,name,games; where name = "${name}";`, 'franchises'))[0];
    if (fr?.games?.length) ids = fr.games;
    else {
      const col = (await igdb(`fields id,name,games; where name = "${name}";`, 'collections'))[0];
      ids = col?.games || [];
    }
    if (!ids.length) { console.warn(`  Saga no encontrada: ${s.name}`); return []; }
    const out = await resolvers._gamesByIds(ids, `& first_release_date != null & total_rating_count >= ${s.minVotes || 5}`, 'name,cover.url,first_release_date,total_rating_count');
    const exclude = (s.exclude || []).map((x) => x.toLowerCase());
    const match = (s.match || []).map((x) => x.toLowerCase());
    // Fuera los cruces con otras sagas (Smash Bros., Marvel vs. Capcom…) y lo que se pida excluir
    return out.filter((g) => !exclude.some((x) => g.name.toLowerCase().includes(x)) && (!match.length || match.some((x) => g.name.toLowerCase().includes(x))))
      .filter((g) => !/remaster|hd edition|definitive edition|hd collection|collection$/i.test(g.name))
      .sort((a, b) => a.first_release_date - b.first_release_date)
      // Mismo nombre en menos de 8 años = relanzamiento: se queda el original
      .filter((g, i, arr) => !arr.slice(0, i).some((p) => p.name.toLowerCase() === g.name.toLowerCase() && g.first_release_date - p.first_release_date < 8 * 365 * 86400))
      .map((g) => ({ ...igdbItem(g), _game: true }));
  },
  async igdb_titles(s) {
    const out = [];
    for (const [name, year] of s.items) {
      const r = await igdb(`search "${name.replace(/"/g, '')}"; fields name,cover.url,first_release_date,total_rating_count; where version_parent = null & cover != null; limit 10;`);
      const pick = (r || []).filter((g) => !year || (g.first_release_date && Math.abs(new Date(g.first_release_date * 1000).getUTCFullYear() - year) <= 1))
        .sort((a, b) => (b.total_rating_count || 0) - (a.total_rating_count || 0))[0];
      if (pick) out.push({ ...igdbItem(pick), _game: true });
      else console.warn(`  No encontrado: ${name}`);
    }
    return out;
  },
  async collection(s) {
    let hit = s.id ? { id: s.id } : null;
    if (!hit) {
      const c = await tmdb('/search/collection', { query: s.collection });
      hit = (c?.results || []).find((x) => !/lego/i.test(x.name)) || null;
    }
    if (!hit) throw new Error(`Saga no encontrada: ${s.collection}`);
    const d = await tmdb(`/collection/${hit.id}`);
    return (d?.parts || []).filter((p) => p.release_date && p.release_date <= new Date().toISOString().slice(0, 10))
      .sort((a, b) => String(a.release_date).localeCompare(String(b.release_date)));
  },
  tmdb_pages: (s) => pages(s.endpoint, s.params || {}, s.pages),
  discover: (s) => pages(s.endpoint, s.params || {}, s.pages),
  async titles(s, list) {
    const out = [];
    const endpoint = list.type === 'tv' ? '/search/tv' : '/search/movie';
    for (const [query, year] of s.items) {
      const yearKey = list.type === 'tv' ? 'first_air_date_year' : 'primary_release_year';
      let d = null;
      for (const y of year ? [year, year + 1, year - 1] : [null]) {
        d = await tmdb(endpoint, y ? { query, [yearKey]: y } : { query });
        if (d?.results?.length) break;
      }
      if (d?.results?.length) out.push(d.results[0]);
      else console.warn(`  No encontrado: ${query} (${year || ''})`);
    }
    return out;
  },
  async keyword(s) {
    const k = await tmdb('/search/keyword', { query: s.keyword });
    const hit = (k?.results || []).find((x) => x.name.toLowerCase() === s.keyword.toLowerCase()) || k?.results?.[0];
    if (!hit) throw new Error(`Palabra clave no encontrada: ${s.keyword}`);
    return pages('/discover/movie', { with_keywords: String(hit.id), sort_by: s.sort_by || 'vote_count.desc' }, s.pages);
  },
  async company(s) {
    const c = await tmdb('/search/company', { query: s.company });
    const hit = (c?.results || []).find((x) => x.name.toLowerCase() === s.company.toLowerCase()) || c?.results?.[0];
    if (!hit) throw new Error(`Productora no encontrada: ${s.company}`);
    return pages('/discover/movie', { with_companies: String(hit.id), sort_by: s.sort_by || 'vote_count.desc' }, s.pages);
  },
  async director(s) {
    const p = await tmdb('/search/person', { query: s.person });
    const person = (p?.results || []).find((x) => x.known_for_department === 'Directing') || p?.results?.[0];
    if (!person) throw new Error(`Persona no encontrada: ${s.person}`);
    const credits = await tmdb(`/person/${person.id}/movie_credits`);
    return (credits?.crew || [])
      .filter((c) => c.job === 'Director' && c.release_date && c.release_date <= new Date().toISOString().slice(0, 10)
        && !(c.genre_ids || []).includes(99))
      // order: 'release' -> filmografía completa por orden de estreno; si no, las más conocidas primero
      .sort((a, b) => (s.order === 'release' ? a.release_date.localeCompare(b.release_date) : (b.vote_count || 0) - (a.vote_count || 0)));
  },
};

const { lists: defs } = JSON.parse(readFileSync('../../content/lists.json', 'utf8'));
const missions = JSON.parse(readFileSync('../../content/missions.json', 'utf8'));
delete missions._info;
const home = JSON.parse(readFileSync('../../content/home.json', 'utf8'));
delete home._info;
// "enabled": false apaga una lista, temporada, misión o sección sin borrarla
const on = (x) => x && x.enabled !== false;
missions.seasons = (missions.seasons || []).filter(on);
const liveSeasons = new Set(missions.seasons.map((x) => x.id));
missions.missions = (missions.missions || []).filter((m) => on(m) && (!m.season || liveSeasons.has(m.season)));
home.sections = (home.sections || []).filter(on);

// Todo lo que se ve en la app tiene que estar en español e inglés
const sinIngles = [
  ...defs.filter(on).filter((l) => !l.title_en || (l.description && !l.description_en)).map((l) => `lista ${l.id}`),
  ...missions.missions.filter((m) => !m.title_en || (m.description && !m.description_en) || (m.badge && !m.badge.name_en)).map((m) => `misión ${m.id}`),
  ...missions.seasons.filter((x) => !x.title_en || (x.badge && !x.badge.name_en)).map((x) => `temporada ${x.id}`),
  ...home.sections.filter((x) => !x.title_en).map((x) => `sección ${x.id}`),
];
if (sinIngles.length) throw new Error(`Falta la versión en inglés (title_en, description_en, name_en) en: ${sinIngles.join(', ')}`);

const lists = {};
for (const def of defs.filter(on)) {
  const resolve = resolvers[def.source?.kind];
  if (!resolve) throw new Error(`Tipo de fuente desconocido en ${def.id}`);
  const raw = await resolve(def.source, def);
  const seen = new Set();
  const items = [];
  for (const x of raw) {
    if (!x || seen.has(x.id)) continue;
    seen.add(x.id);
    items.push(x._game ? { id: x.id, title: x.title, year: x.year, image: x.image } : toItem(x));
    if (def.limit && items.length >= def.limit) break;
  }
  const { source, limit, ...meta } = def;
  lists[def.id] = { ...meta, items };
  console.log(`Lista ${def.id}: ${items.length} elementos`);
  // Títulos visibles en el registro para revisar que la lista es la correcta (son datos públicos de TMDB)
  console.log(`  ${items.slice(0, 12).map((i) => `${i.title} (${i.year})`).join(' · ')}`);
}

// Comprobar que las misiones apuntan a listas que existen
for (const m of missions.missions) {
  // Las listas imdb-* las publica la tarea de IMDb
  if (m.listId && !lists[m.listId] && !m.listId.startsWith('imdb-')) throw new Error(`La misión ${m.id} usa una lista que no existe: ${m.listId}`);
}

for (const h of home.sections) {
  if (h.source?.kind === 'list' && !lists[h.source.listId] && !String(h.source.listId).startsWith('imdb-')) throw new Error(`La sección ${h.id} usa una lista que no existe: ${h.source.listId}`);
  if (!h.start || !h.end || !h.title) throw new Error(`A la sección ${h.id} le falta título o fechas`);
}

const size = Buffer.byteLength(JSON.stringify(lists));
if (size > 900_000) throw new Error(`Las listas ocupan demasiado (${size} bytes)`);

if (process.env.DRY_RUN) {
  console.log(`Simulación: ${Math.round(size / 1024)} KB, no se escribe nada.`);
  process.exit(0);
}

initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = getFirestore();
// Conservar las listas que publica la tarea de IMDb
const prev = (await db.doc('publicData/lists').get()).data()?.lists || {};
for (const [k, v] of Object.entries(prev)) if (k.startsWith('imdb-')) lists[k] = v;
await db.doc('publicData/lists').set({ lists, updatedAt: FieldValue.serverTimestamp() });
await db.doc('publicData/missions').set({ ...missions, updatedAt: FieldValue.serverTimestamp() });
await db.doc('publicData/home').set({ ...home, updatedAt: FieldValue.serverTimestamp() });
console.log(`Publicado: ${Object.keys(lists).length} listas (${Math.round(size / 1024)} KB) y ${missions.missions.length} misiones.`);
