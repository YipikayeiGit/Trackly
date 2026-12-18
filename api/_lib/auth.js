// Verificación del usuario de Trackly en las funciones de Vercel.
//
// La app envía "Authorization: Bearer <ID token de Firebase>". Se verifica la
// firma RS256 con los certificados públicos de Google (sin dependencias y sin
// ninguna clave secreta).
//
// Modo (ver authMode más abajo):
//   soft   -> (solo con AUTH_MODE_OVERRIDE=soft) si llega token se verifica; si no llega se permite
//             (para versiones antiguas de la app que no lo envían).
//   strict -> (por defecto) sin token válido no se responde (401).
import crypto from 'node:crypto';

const CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let certCache = { certs: null, expires: 0 };

async function getCerts() {
  if (certCache.certs && Date.now() < certCache.expires) return certCache.certs;
  const res = await fetch(CERTS_URL);
  if (!res.ok) throw new Error('No se pudieron obtener los certificados');
  const certs = await res.json();
  const maxAge = Number((res.headers.get('cache-control') || '').match(/max-age=(\d+)/)?.[1] || 3600);
  certCache = { certs, expires: Date.now() + maxAge * 1000 };
  return certs;
}

const b64urlJson = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

export async function verifyFirebaseToken(token) {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error('FIREBASE_PROJECT_ID no configurado');

  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Token mal formado');
  const [h, p, s] = parts;
  const header = b64urlJson(h);
  const payload = b64urlJson(p);
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Algoritmo no válido');

  const certs = await getCerts();
  const cert = certs[header.kid];
  if (!cert) throw new Error('Certificado desconocido');

  const ok = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${h}.${p}`),
    crypto.createPublicKey(cert),
    Buffer.from(s, 'base64url')
  );
  if (!ok) throw new Error('Firma no válida');

  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) throw new Error('Audiencia no válida');
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) throw new Error('Emisor no válido');
  if (!payload.sub || typeof payload.sub !== 'string') throw new Error('Usuario no válido');
  if (payload.exp <= now - 30 || payload.iat > now + 300) throw new Error('Token caducado');
  return payload;
}

// Cabeceras CORS comunes. Devuelve true si la petición ya está respondida (OPTIONS).
export function handleCors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return true;
  }
  return false;
}

// Desde diciembre de 2026 el modo estricto va fijado aquí (todas las versiones en uso envían
// el token). Solo para una emergencia: AUTH_MODE_OVERRIDE=soft en Vercel lo vuelve a suavizar.
export function authMode() {
  return (process.env.AUTH_MODE_OVERRIDE || '').toLowerCase() === 'soft' ? 'soft' : 'strict';
}

export function isStrict() {
  return authMode() === 'strict';
}

// Devuelve el usuario (payload) o null. Si no está permitido, responde 401 y
// devuelve false: el handler debe terminar.
export async function requireUser(req, res) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

  if (!token) {
    if (isStrict()) {
      res.status(401).json({ error: 'Inicia sesión en Trackly' });
      return false;
    }
    return null; // modo suave: versión antigua de la app
  }

  try {
    return await verifyFirebaseToken(token);
  } catch (e) {
    if (!isStrict()) {
      // Modo suave: nunca bloquea (periodo de transición).
      console.warn('Token no verificado (modo suave):', e.message);
      return null;
    }
    res.status(401).json({ error: 'Sesión no válida' });
    return false;
  }
}

// Elimina de una respuesta cualquier aparición de nuestras claves (algunas APIs,
// como RAWG, devuelven la URL de la página siguiente con la clave incluida).
export function scrubSecrets(data, secrets) {
  let text = JSON.stringify(data);
  if (text === undefined) return data;
  for (const s of secrets) {
    if (s && s.length >= 8) text = text.split(s).join('REDACTED');
  }
  return JSON.parse(text);
}
