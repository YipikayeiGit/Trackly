// Compacta los elementos guardados de todos los usuarios (una vez).
// MODE=dry  -> solo calcula el ahorro.
// MODE=apply -> guarda copia de seguridad en backups/compact-<fecha>/users/{uid}
//               (solo accesible con permisos de administrador) y compacta cada
//               documento en una transacción.
// Solo imprime totales: nunca nombres, correos ni IDs.
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { compactUserData } from './compact-lib.mjs';

initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = getFirestore();
const MODE = process.env.MODE === 'apply' ? 'apply' : 'dry';
const backupRoot = `backups/compact-${new Date().toISOString().slice(0, 10)}`;

const users = await db.collection('users').get();
let totalBefore = 0, totalAfter = 0, docsChanged = 0, maxBefore = 0, maxAfter = 0, failures = 0;

for (const snap of users.docs) {
  const { changes, before, after } = compactUserData(snap.data());
  totalBefore += before; totalAfter += after;
  if (Object.keys(changes).length === 0) continue;
  docsChanged++;
  maxBefore = Math.max(maxBefore, Buffer.byteLength(JSON.stringify(snap.data())));
  if (MODE !== 'apply') continue;

  try {
    // Copia de seguridad de las listas originales
    const original = {};
    for (const f of Object.keys(changes)) original[f] = snap.data()[f];
    await db.doc(`${backupRoot}/users/${snap.id}`).set({ ...original, backedUpAt: new Date() });

    // Compactar dentro de una transacción (si el usuario escribe a la vez, se reintenta)
    await db.runTransaction(async (tx) => {
      const fresh = await tx.get(snap.ref);
      const res = compactUserData(fresh.data());
      if (Object.keys(res.changes).length) tx.update(snap.ref, res.changes);
    });
    const afterSnap = await snap.ref.get();
    maxAfter = Math.max(maxAfter, Buffer.byteLength(JSON.stringify(afterSnap.data())));
  } catch (e) {
    failures++;
    console.error('Fallo compactando un documento:', e.message);
  }
}

const kb = (b) => Math.round(b / 1024);
console.log(`Modo: ${MODE}`);
console.log(`Listas: ${kb(totalBefore)} KB -> ${kb(totalAfter)} KB (${Math.round((1 - totalAfter / Math.max(1, totalBefore)) * 100)}% menos)`);
console.log(`Documentos a compactar: ${docsChanged} de ${users.size}. Fallos: ${failures}`);
if (MODE === 'apply') console.log(`Documento más grande: ${kb(maxBefore)} KB antes; tras compactar el mayor de los cambiados ocupa ${kb(maxAfter)} KB`);
