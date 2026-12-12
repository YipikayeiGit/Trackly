// Informe de actividad de Trackly.
// SOLO publica números agregados: nunca nombres, correos ni IDs,
// porque los registros de Actions de un repo público son visibles.
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { appendFileSync } from 'node:fs';

const DAYS = Number(process.env.DAYS || 15);
const ROUTINE_MIN_DAYS = 3; // días distintos con actividad para considerarlo "uso habitual"
const now = Date.now();
const since = now - DAYS * 86400000;

initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = getFirestore();

const toMs = (v) => {
  if (!v) return 0;
  if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
  if (typeof v === 'string') return Date.parse(v) || 0;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (v._seconds) return v._seconds * 1000;
  return 0;
};
const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);
const LISTS = ['watchedMovies', 'watchedTVShows', 'playedGames', 'readBooks'];

// Cuentas (Authentication)
let total = 0, anon = 0, signedIn = 0, newAccounts = 0;
let pageToken;
do {
  const res = await getAuth().listUsers(1000, pageToken);
  for (const u of res.users) {
    total++;
    if (u.providerData.length === 0) anon++;
    if (Date.parse(u.metadata.lastSignInTime || u.metadata.lastRefreshTime || 0) >= since) signedIn++;
    if (Date.parse(u.metadata.creationTime) >= since) newAccounts++;
  }
  pageToken = res.pageToken;
} while (pageToken);

// Actividad real (Firestore)
const activeDays = new Map(); // uid -> Set(días)
const mark = (uid, ms) => {
  if (ms < since || ms > now + 86400000) return;
  if (!activeDays.has(uid)) activeDays.set(uid, new Set());
  activeDays.get(uid).add(dayKey(ms));
};
let itemsChanged = 0;
const versions = {}; // versión de la app entre usuarios activos
const users = await db.collection('users').get();
for (const doc of users.docs) {
  const d = doc.data();
  mark(doc.id, toMs(d.lastUpdated));
  mark(doc.id, toMs(d.lastActiveAt));
  for (const list of LISTS) {
    for (const it of Array.isArray(d[list]) ? d[list] : []) {
      const ms = Math.max(toMs(it?.updatedAt), toMs(it?.timestamp), toMs(it?.addedAt));
      if (ms >= since) { itemsChanged++; mark(doc.id, ms); }
    }
  }
}
const custom = await db.collection('customLists').get();
for (const doc of custom.docs) {
  const d = doc.data();
  const owner = d.userId || d.ownerId || d.uid;
  if (owner) mark(owner, toMs(d.updatedAt));
}

for (const doc of users.docs) {
  if (!activeDays.has(doc.id)) continue;
  const v = doc.data().appVersion || '1.0.18 o anterior';
  versions[v] = (versions[v] || 0) + 1;
}
// Datos técnicos para la auditoría (solo números)
const legacy = {};
for (const c of ['movies','tvshows','games','books','music','userMovies','userTVShows','userGames','userBooks','userMusic','customLists','friendRequests','publicProfiles']) {
  legacy[c] = (await db.collection(c).count().get()).data().count;
}
let maxBytes = 0, sumBytes = 0, withFriends = 0, maxItems = 0, docsWithData = 0;
for (const doc of users.docs) {
  const d = doc.data();
  const bytes = Buffer.byteLength(JSON.stringify(d));
  maxBytes = Math.max(maxBytes, bytes); sumBytes += bytes;
  if (Array.isArray(d.friends) && d.friends.length) withFriends++;
  const n = LISTS.reduce((a, l) => a + (Array.isArray(d[l]) ? d[l].length : 0), 0);
  if (n) docsWithData++;
  maxItems = Math.max(maxItems, n);
}
// Peso por campo dentro de los elementos de las listas (solo tamaños)
const fieldBytes = {};
let itemCount = 0;
for (const doc of users.docs) {
  const d = doc.data();
  for (const l of LISTS) for (const it of (Array.isArray(d[l]) ? d[l] : [])) {
    if (!it || typeof it !== 'object') continue;
    itemCount++;
    for (const [k, v] of Object.entries(it)) fieldBytes[k] = (fieldBytes[k] || 0) + Buffer.byteLength(JSON.stringify(v ?? null));
  }
}
const fieldRows = Object.entries(fieldBytes).sort((a, b) => b[1] - a[1]).slice(0, 30)
  .map(([k, b]) => `| ${k} | ${Math.round(b / Math.max(1, itemCount))} B/elemento |`).join('\n');
const otherTop = {};
for (const doc of users.docs) for (const [k, v] of Object.entries(doc.data())) otherTop[k] = (otherTop[k] || 0) + Buffer.byteLength(JSON.stringify(v ?? null));
const topRows = Object.entries(otherTop).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, b]) => `| ${k} | ${Math.round(b / 1024)} KB total |`).join('\n');
const techRows = Object.entries(legacy).map(([c, n]) => `| Colección ${c} | ${n} docs |`).join('\n');
const versionRows = Object.entries(versions).sort().map(([v, n]) => `| ${v} | ${n} |`).join('\n');
const active = activeDays.size;
const routine = [...activeDays.values()].filter((s) => s.size >= ROUTINE_MIN_DAYS).length;
const once = [...activeDays.values()].filter((s) => s.size === 1).length;

const report = `## Actividad de Trackly (últimos ${DAYS} días)

| Dato | Número |
|---|---|
| Cuentas totales | ${total} (de ellas ${anon} de invitado) |
| Documentos de usuario en Firestore | ${users.size} |
| Han iniciado sesión o abierto la app | ${signedIn} |
| Cuentas nuevas | ${newAccounts} |
| **Han cambiado algo en sus listas** | **${active}** |
| **Uso habitual (actividad en ${ROUTINE_MIN_DAYS}+ días distintos)** | **${routine}** |
| Solo actividad un día | ${once} |
| Elementos añadidos o modificados | ${itemsChanged} |

### Versión de la app (usuarios activos)

| Versión | Usuarios |
|---|---|
${versionRows || '| - | 0 |'}

### Datos técnicos

| Dato | Valor |
|---|---|
| Documento de usuario más grande | ${Math.round(maxBytes / 1024)} KB (límite 1024 KB) |
| Tamaño medio | ${Math.round(sumBytes / Math.max(1, users.size) / 1024 * 10) / 10} KB |
| Usuarios con algún elemento en listas | ${docsWithData} |
| Máximo de elementos de un usuario | ${maxItems} |
| Usuarios con amigos | ${withFriends} |
${techRows}

### Peso por campo (${itemCount} elementos)

| Campo | Media |
|---|---|
${fieldRows}

### Campos del documento de usuario

| Campo | Total |
|---|---|
${topRows}
`;
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
