// Puente entre Zap TV (la app de la tele) y Trackly.
//
// La tele NO tiene cuenta de Trackly ni ninguna clave: solo conoce un identificador aleatorio
// largo ("linkId") que Trackly le da al vincular. Con él, y solo a través de esta función,
// puede dejar avisos de "he visto esto" en la bandeja del usuario y leer o cambiar Tu lista Zap.
// Las reglas de Firestore (zapPairing, zapLinks, zapLists) imponen esos mismos límites aunque
// alguien llamase a Firestore directamente. Aquí se habla con Firestore SIN credenciales
// (como un cliente sin sesión), así que esta función no tiene más poder que la propia tele.
import tls from 'node:tls';
import crypto from 'node:crypto';
import { handleCors, requireUser } from './_lib/auth.js';

const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
const ID_RE = /^[A-Za-z0-9_-]{32,64}$/;
const MAX_ITEMS = 400;

const base = () => {
  const p = process.env.FIREBASE_PROJECT_ID;
  if (!p) throw new Error('FIREBASE_PROJECT_ID no configurado');
  return `https://firestore.googleapis.com/v1/projects/${p}/databases/(default)/documents`;
};

// ---------- Valores de Firestore REST ----------
function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  return { mapValue: { fields: toFields(v) } };
}
function toFields(o) {
  const f = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined) f[k] = toValue(v);
  return f;
}
function fromValue(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
  return null;
}
function fromFields(f) {
  const o = {};
  for (const [k, v] of Object.entries(f || {})) o[k] = fromValue(v);
  return o;
}

async function fsGet(path) {
  const r = await fetch(`${base()}/${path}`);
  if (r.status === 404 || r.status === 403) return null;
  if (!r.ok) throw new Error(`Firestore ${r.status}`);
  const d = await r.json();
  return { data: fromFields(d.fields), updateTime: d.updateTime };
}

async function fsCreate(coll, id, data) {
  const r = await fetch(`${base()}/${coll}?documentId=${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: toFields(data) }),
  });
  if (r.status === 409) return 'exists';
  if (!r.ok) throw new Error(`Firestore ${r.status}`);
  return 'ok';
}

// Cambia solo los campos indicados; con updateTime, falla si alguien escribió antes (para reintentar)
async function fsPatch(path, data, updateTime) {
  const q = Object.keys(data).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`);
  if (updateTime) q.push(`currentDocument.updateTime=${encodeURIComponent(updateTime)}`);
  const r = await fetch(`${base()}/${path}?${q.join('&')}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: toFields(data) }),
  });
  if (r.status === 400 || r.status === 409 || r.status === 412) return 'conflict';
  if (!r.ok) throw new Error(`Firestore ${r.status}`);
  return 'ok';
}

// ---------- TMDB: completar id, título en español y póster ----------
const str = (s, n) => (typeof s === 'string' ? s.trim().slice(0, n) : '');
const int = (n) => (Number.isInteger(n) && n > 0 && n < 1e9 ? n : undefined);

async function tmdb(endpoint, params) {
  const key = process.env.TMDB_API_KEY;
  if (!key) return null;
  const q = new URLSearchParams({ api_key: key, language: 'es-ES', ...params });
  try {
    const r = await fetch(`https://api.themoviedb.org/3${endpoint}?${q}`);
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

async function resolve(it) {
  const type = it.type === 'tv' ? 'tv' : 'movie';
  let tmdbId = int(it.tmdbId);
  let title = str(it.title, 200);
  let year = int(it.year);
  let poster = str(it.poster, 120) || undefined;
  if (!tmdbId && title) {
    const params = { query: title };
    if (year) params[type === 'tv' ? 'first_air_date_year' : 'year'] = String(year);
    let d = await tmdb(`/search/${type}`, params);
    if (!d?.results?.length && year) d = await tmdb(`/search/${type}`, { query: title });
    const hit = d?.results?.[0];
    if (hit) {
      tmdbId = hit.id;
      poster = hit.poster_path || poster;
      year = year || int(Number(String(hit.release_date || hit.first_air_date || '').slice(0, 4)));
    }
  } else if (tmdbId && !poster) {
    const d = await tmdb(`/${type}/${tmdbId}`, {});
    if (d) {
      poster = d.poster_path || undefined;
      title = title || d.title || d.name || '';
      year = year || int(Number(String(d.release_date || d.first_air_date || '').slice(0, 4)));
    }
  }
  const slug = title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  const key = tmdbId ? `${type}:${tmdbId}` : `${type}:t:${slug}-${year || 0}`;
  return { key, type, tmdbId, title, year, poster };
}

// ---------- Orden "reproducir" a la tele (MQTT, el mismo canal que "Ver en compañía") ----------
// Cliente MQTT 3.1.1 mínimo sobre TLS, sin dependencias. El tema sale de un hash del vínculo,
// así que solo quien conoce el vínculo puede hablar con esa tele.
const MQTT_HOST = 'broker.emqx.io';
const remoteTopic = (linkId) => 'zaptv/remote/' + crypto.createHash('sha256').update(`zaptv-remote-v1:${linkId}`).digest('hex').slice(0, 32);

const mLen = (n) => { const b = []; do { let x = n % 128; n = Math.floor(n / 128); if (n > 0) x |= 128; b.push(x); } while (n > 0); return Buffer.from(b); };
const mStr = (s) => { const b = Buffer.from(s, 'utf8'); const l = Buffer.alloc(2); l.writeUInt16BE(b.length); return Buffer.concat([l, b]); };
const mPacket = (head, body) => Buffer.concat([Buffer.from([head]), mLen(body.length), body]);

function sendToTv(linkId, payload, waitMs = 6000) {
  const topic = remoteTopic(linkId);
  const nonce = crypto.randomBytes(8).toString('hex');
  const msg = JSON.stringify({ ...payload, nonce });
  return new Promise((resolve) => {
    let buf = Buffer.alloc(0);
    let done = false;
    const sock = tls.connect({ host: MQTT_HOST, port: 8883, servername: MQTT_HOST });
    const finish = (r) => {
      if (done) return;
      done = true;
      try { sock.write(Buffer.from([0xe0, 0x00])); } catch { /* nada */ }
      sock.end();
      resolve(r);
    };
    const timer = setTimeout(() => finish({ acked: false }), waitMs);
    sock.on('error', () => { clearTimeout(timer); finish({ acked: false, error: true }); });
    sock.on('secureConnect', () => {
      const id = 'trk-' + crypto.randomBytes(6).toString('hex');
      const vh = Buffer.concat([mStr('MQTT'), Buffer.from([4, 0x02, 0, 30])]);
      sock.write(mPacket(0x10, Buffer.concat([vh, mStr(id)])));
    });
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 2) return;
        let mult = 1; let len = 0; let i = 1; let b;
        do { if (i >= buf.length) return; b = buf[i++]; len += (b & 127) * mult; mult *= 128; } while (b & 128);
        if (buf.length < i + len) return;
        const type = buf[0] >> 4;
        const body = buf.subarray(i, i + len);
        buf = buf.subarray(i + len);
        if (type === 2) { // CONNACK → suscribirse a la respuesta
          if (body[1] !== 0) { clearTimeout(timer); finish({ acked: false, error: true }); return; }
          sock.write(mPacket(0x82, Buffer.concat([Buffer.from([0, 1]), mStr(topic + '/ack'), Buffer.from([0])])));
        } else if (type === 9) { // SUBACK → mandar la orden
          sock.write(mPacket(0x30, Buffer.concat([mStr(topic), Buffer.from(msg, 'utf8')])));
        } else if (type === 3) { // respuesta de la tele
          const tl = body.readUInt16BE(0);
          const data = body.subarray(2 + tl).toString('utf8'); // QoS 0: sin identificador
          let j = null;
          try { j = JSON.parse(data); } catch { j = null; }
          if (j && j.nonce === nonce) { clearTimeout(timer); finish({ acked: true, ok: !!j.ok, msg: str(j.msg, 200), title: str(j.title, 200) }); return; }
        }
      }
    });
  });
}

// ---------- Vínculo ----------
async function getLink(linkId) {
  if (!ID_RE.test(linkId || '')) return null;
  const l = await fsGet(`zapLinks/${linkId}`);
  return l && l.data.owner ? l.data : null;
}

async function editList(link, fn) {
  for (let i = 0; i < 4; i++) {
    const cur = await fsGet(`zapLists/${link.listKey}`);
    if (!cur) return null;
    const items = Array.isArray(cur.data.items) ? cur.data.items : [];
    const next = fn(items.slice());
    if (!next) return items;
    const r = await fsPatch(`zapLists/${link.listKey}`, { items: next.slice(0, MAX_ITEMS), updatedAt: Date.now() }, cur.updateTime);
    if (r === 'ok') return next;
  }
  throw new Error('Lista ocupada');
}

export default async function handler(req, res) {
  if (handleCors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Solo POST' });
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  try {
    switch (b.op) {
      case 'ping': {
        const v = await fsGet('publicData/app_version');
        return res.json({ ok: true, firestore: !!v });
      }

      case 'pair-start': {
        if (!CODE_RE.test(b.code || '')) return res.status(400).json({ error: 'Código no válido' });
        const r = await fsCreate('zapPairing', b.code, { deviceName: str(b.device, 40) || 'Zap TV', createdAt: Date.now() });
        return res.json({ ok: r === 'ok', taken: r === 'exists' });
      }

      case 'pair-poll': {
        if (!CODE_RE.test(b.code || '')) return res.status(400).json({ error: 'Código no válido' });
        const p = await fsGet(`zapPairing/${b.code}`);
        if (!p) return res.json({ expired: true });
        if (p.data.owner && ID_RE.test(p.data.linkId || '')) {
          const link = await getLink(p.data.linkId);
          if (link) return res.json({ linkId: p.data.linkId });
        }
        return res.json({ waiting: true });
      }

      case 'status': {
        const link = await getLink(b.link);
        return res.json(link ? { ok: true, deviceName: link.deviceName || '' } : { revoked: true });
      }

      case 'watched': {
        const link = await getLink(b.link);
        if (!link) return res.json({ revoked: true });
        const list = (Array.isArray(b.items) ? b.items : []).slice(0, 20);
        let sent = 0;
        for (const raw of list) {
          const it = await resolve(raw || {});
          if (!it.title) continue;
          const season = it.type === 'tv' ? int(raw.season) : undefined;
          const episode = it.type === 'tv' ? int(raw.episode) : undefined;
          const at = int(raw.at) || Date.now();
          const id = `${it.key.replace(/[:/]/g, '_')}${season ? `_s${season}e${episode || 0}` : ''}`.slice(0, 80);
          const r = await fsCreate(`zapLinks/${b.link}/events`, id, {
            key: it.key, type: it.type, tmdbId: it.tmdbId, title: it.title, year: it.year, poster: it.poster,
            season, episode, at, kids: raw.kids === true ? true : undefined,
          });
          if (r === 'ok') sent++;
        }
        if (sent) await fsPatch(`zapLinks/${b.link}`, { lastSeen: Date.now() }).catch(() => {});
        return res.json({ ok: true, sent });
      }

      case 'list-get': {
        const link = await getLink(b.link);
        if (!link) return res.json({ revoked: true });
        const l = await fsGet(`zapLists/${link.listKey}`);
        return res.json({ items: l?.data?.items || [], updatedAt: l?.data?.updatedAt || 0 });
      }

      case 'list-add': {
        const link = await getLink(b.link);
        if (!link) return res.json({ revoked: true });
        const it = await resolve(b.item || {});
        if (!it.title) return res.status(400).json({ error: 'Falta el título' });
        const entry = { ...it, addedAt: Date.now(), from: 'zap', src: str(b.item?.src, 20) };
        const items = await editList(link, (xs) => (xs.some((x) => x.key === it.key) ? null : [entry, ...xs]));
        return res.json({ ok: true, item: entry, items: items || [] });
      }

      case 'list-remove': {
        const link = await getLink(b.link);
        if (!link) return res.json({ revoked: true });
        const key = str(b.key, 80);
        const items = await editList(link, (xs) => (xs.some((x) => x.key === key) ? xs.filter((x) => x.key !== key) : null));
        return res.json({ ok: true, items: items || [] });
      }

      // La tele dice cuáles de la lista puede reproducir ya (y desde dónde)
      case 'list-avail': {
        const link = await getLink(b.link);
        if (!link) return res.json({ revoked: true });
        const avail = b.avail && typeof b.avail === 'object' ? b.avail : {};
        const items = await editList(link, (xs) => {
          let changed = false;
          const next = xs.map((x) => {
            const src = str(avail[x.key] || '', 20);
            if ((x.src || '') === src) return x;
            changed = true;
            return { ...x, src };
          });
          return changed ? next : null;
        });
        return res.json({ ok: true, items: items || [] });
      }

      // La tele sube qué tiene (Plex/IPTV y calidad) para que Trackly lo enseñe en "Dónde verla"
      case 'catalog': {
        const link = await getLink(b.link);
        if (!link) return res.json({ revoked: true });
        const idx = typeof b.idx === 'string' ? b.idx.slice(0, 890000) : '';
        if (!/^[a-z0-9=;,.]*$/.test(idx)) return res.status(400).json({ error: 'Índice no válido' });
        const count = Number.isInteger(b.count) ? b.count : 0;
        const r = await fsPatch(`zapCatalog/${b.link}`, { idx, count, updatedAt: Date.now() });
        return res.json({ ok: r === 'ok' });
      }

      // Desde Trackly (con sesión): reproducir algo en la tele vinculada
      case 'play': {
        const user = await requireUser(req, res);
        if (user === false) return;
        const uid = user?.sub || user?.user_id;
        if (!uid) return res.status(401).json({ error: 'Inicia sesión en Trackly' });
        const link = await getLink(b.link);
        if (!link || link.owner !== uid) return res.status(404).json({ error: 'Esa tele no está conectada' });
        const r = await sendToTv(b.link, {
          cmd: 'play',
          type: b.type === 'tv' ? 'tv' : 'movie',
          tmdbId: int(b.tmdbId),
          title: str(b.title, 200),
          year: int(b.year),
        });
        return res.json(r);
      }

      default:
        return res.status(400).json({ error: 'Operación desconocida' });
    }
  } catch (e) {
    console.error('zap:', e.message);
    return res.status(500).json({ error: 'Error interno' });
  }
}
