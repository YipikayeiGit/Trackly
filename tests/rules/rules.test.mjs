// Pruebas de las reglas de Firestore con el emulador (se ejecutan en GitHub Actions).
import { test, before, after } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment, assertSucceeds, assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where, addDoc, orderBy,
} from 'firebase/firestore';

let env;
const RULES = process.env.RULES_FILE || 'firestore.rules';
const LEGACY = RULES.includes('transition'); // lectura de /users abierta
const db = (uid, opts) => (uid ? env.authenticatedContext(uid, opts) : env.unauthenticatedContext()).firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'trackly-rules-test',
    firestore: { rules: readFileSync(`../../${RULES}`, 'utf8') },
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const a = ctx.firestore();
    await setDoc(doc(a, 'users/alice'), { displayName: 'Alice', email: 'a@x.com', friends: ['bob'], watchedMovies: [] });
    await setDoc(doc(a, 'users/bob'), { displayName: 'Bob', email: 'b@x.com', friends: ['alice'] });
    await setDoc(doc(a, 'users/eve'), { displayName: 'Eve', email: 'e@x.com', friends: ['alice'] }); // se declara amiga sola
    await setDoc(doc(a, 'users/carol'), { displayName: 'Carol', email: 'c@x.com' }); // sin campo friends
    await setDoc(doc(a, 'publicProfiles/alice'), { displayName: 'Alice', keywords: ['a', 'al'], photoURL: null, stats: {} });
    await setDoc(doc(a, 'friendRequests/r1'), { senderId: 'carol', receiverId: 'alice', status: 'pendiente' });
    await setDoc(doc(a, 'customLists/l1'), { userId: 'alice', name: 'Lista', createdAt: 1, items: [] });
    await setDoc(doc(a, 'movies/m1'), { userId: 'alice', title: 'X' });
    await setDoc(doc(a, 'publicData/app_version'), { version: '1.0.0' });
    await setDoc(doc(a, 'publicData/globalCounts'), { counts: {} });
  });
});
after(async () => env && env.cleanup());

test('usuarios: dueño y amigos confirmados leen; el resto no', async () => {
  await assertSucceeds(getDoc(doc(db('alice'), 'users/alice')));
  await assertSucceeds(getDoc(doc(db('bob'), 'users/alice')));
  const strict = LEGACY ? assertSucceeds : assertFails;
  await strict(getDoc(doc(db('eve'), 'users/alice')));   // amistad no confirmada por Alice
  await strict(getDoc(doc(db('carol'), 'users/alice')));
  await assertFails(getDoc(doc(db(null), 'users/alice')));
  await strict(getDoc(doc(db('anon', { firebase: { sign_in_provider: 'anonymous' } }), 'users/alice')));
  await strict(getDoc(doc(db('alice'), 'users/carol'))); // Carol no tiene a Alice
});

test('usuarios: nadie puede descargar la colección entera', async () => {
  const strict = LEGACY ? assertSucceeds : assertFails;
  await strict(getDocs(collection(db('alice'), 'users')));
  await strict(getDocs(collection(db('carol'), 'users')));
  await assertFails(getDocs(collection(db(null), 'users')));
});

test('usuarios: solo el dueño escribe', async () => {
  await assertSucceeds(updateDoc(doc(db('alice'), 'users/alice'), { friends: ['bob', 'carol'] }));
  await assertFails(updateDoc(doc(db('bob'), 'users/alice'), { friends: ['bob', 'eve'] }));
  await assertFails(setDoc(doc(db('eve'), 'users/carol'), { displayName: 'hack' }));
  await assertSucceeds(setDoc(doc(db('newuser'), 'users/newuser'), { displayName: 'Nuevo', friends: [] }));
  // restaurar
  await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), 'users/alice'), { friends: ['bob'] }));
});

test('perfil público: cualquiera con sesión lee; solo el dueño escribe y sin campos extra', async () => {
  await assertSucceeds(getDoc(doc(db('carol'), 'publicProfiles/alice')));
  await assertSucceeds(getDocs(query(collection(db('carol'), 'publicProfiles'), where('keywords', 'array-contains', 'al'))));
  await assertFails(getDoc(doc(db(null), 'publicProfiles/alice')));
  await assertFails(setDoc(doc(db('carol'), 'publicProfiles/alice'), { displayName: 'x', keywords: [] }));
  await assertSucceeds(setDoc(doc(db('bob'), 'publicProfiles/bob'), { displayName: 'Bob', keywords: ['b', 'bo'], photoURL: null, stats: { movies: 1 }, updatedAt: 1 }));
  await assertFails(setDoc(doc(db('bob'), 'publicProfiles/bob'), { displayName: 'Bob', keywords: [], email: 'b@x.com' }));
  await assertFails(setDoc(doc(db('bob'), 'publicProfiles/bob'), { displayName: 'B'.repeat(61), keywords: [] }));
});

test('solicitudes: no se pueden falsificar', async () => {
  // Eve intenta fabricar una solicitud "aceptada" de Alice hacia ella
  await assertFails(setDoc(doc(db('eve'), 'friendRequests/fake'), { senderId: 'alice', receiverId: 'eve', status: 'aceptada' }));
  await assertFails(setDoc(doc(db('eve'), 'friendRequests/fake2'), { senderId: 'eve', receiverId: 'alice', status: 'aceptada' }));
  await assertSucceeds(addDoc(collection(db('eve'), 'friendRequests'), { senderId: 'eve', receiverId: 'alice', status: 'pendiente', createdAt: 1 }));
  await assertFails(addDoc(collection(db('eve'), 'friendRequests'), { senderId: 'eve', receiverId: 'eve', status: 'pendiente' }));
  // El remitente no puede aceptar su propia solicitud
  await assertFails(updateDoc(doc(db('carol'), 'friendRequests/r1'), { status: 'aceptada' }));
  // Un tercero no la ve
  await assertFails(getDoc(doc(db('bob'), 'friendRequests/r1')));
  // Consultas que hace la app
  await assertSucceeds(getDocs(query(collection(db('alice'), 'friendRequests'), where('receiverId', '==', 'alice'), where('status', '==', 'pendiente'))));
  await assertSucceeds(getDocs(query(collection(db('carol'), 'friendRequests'), where('senderId', '==', 'carol'), where('status', '==', 'aceptada'))));
  await assertFails(getDocs(query(collection(db('carol'), 'friendRequests'), where('status', '==', 'pendiente'))));
  // El destinatario acepta, sin poder cambiar quién es quién
  await assertFails(updateDoc(doc(db('alice'), 'friendRequests/r1'), { status: 'aceptada', senderId: 'eve' }));
  await assertSucceeds(updateDoc(doc(db('alice'), 'friendRequests/r1'), { status: 'aceptada', updatedAt: 1 }));
});

test('listas personalizadas: dueño y amigos confirmados', async () => {
  await assertSucceeds(getDoc(doc(db('bob'), 'customLists/l1')));
  await assertFails(getDoc(doc(db('eve'), 'customLists/l1')));
  await assertSucceeds(getDocs(query(collection(db('alice'), 'customLists'), where('userId', '==', 'alice'), orderBy('createdAt', 'desc'))));
  await assertSucceeds(getDocs(query(collection(db('bob'), 'customLists'), where('userId', '==', 'alice'))));
  await assertFails(getDocs(query(collection(db('eve'), 'customLists'), where('userId', '==', 'alice'))));
  // Eve intenta quedarse con la lista de Alice
  await assertFails(setDoc(doc(db('eve'), 'customLists/l1'), { userId: 'eve', name: 'mía' }));
  await assertFails(deleteDoc(doc(db('eve'), 'customLists/l1')));
  await assertSucceeds(updateDoc(doc(db('alice'), 'customLists/l1'), { name: 'Nueva' }));
  await assertSucceeds(setDoc(doc(db('eve'), 'customLists/l2'), { userId: 'eve', name: 'Mía', createdAt: 2 }));
});

test('colecciones de elementos: dueño y amigos confirmados', async () => {
  await assertSucceeds(getDocs(query(collection(db('bob'), 'movies'), where('userId', '==', 'alice'))));
  await assertFails(getDocs(query(collection(db('eve'), 'movies'), where('userId', '==', 'alice'))));
  await assertFails(setDoc(doc(db('eve'), 'movies/m1'), { userId: 'eve' }));
  await assertSucceeds(setDoc(doc(db('eve'), 'movies/m2'), { userId: 'eve' }));
});

test('datos públicos: lectura libre, escritura bloqueada', async () => {
  await assertSucceeds(getDoc(doc(db(null), 'publicData/app_version')));
  await assertSucceeds(getDoc(doc(db('carol'), 'publicData/globalCounts')));
  await assertFails(setDoc(doc(db('alice'), 'publicData/app_version'), { version: '9.9.9' }));
  await assertFails(setDoc(doc(db('alice'), 'appState/public'), { x: 1 }));
  await assertFails(setDoc(doc(db('alice'), 'otraColeccion/x'), { x: 1 }));
});
