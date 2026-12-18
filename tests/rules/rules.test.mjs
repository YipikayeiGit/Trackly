// Pruebas de las reglas de Firestore con el emulador (se ejecutan en GitHub Actions).
import { test, before, after } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment, assertSucceeds, assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where, addDoc, orderBy, writeBatch,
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

test('me gusta: solo el dueño y sus amigos, y cada uno solo se marca a sí mismo', async () => {
  const aid = 'reactions/alice_movie_550';
  await assertFails(setDoc(doc(db('eve'), aid), { ownerId: 'alice', likes: ['eve'] })); // Alice no tiene a Eve
  await assertFails(setDoc(doc(db('bob'), aid), { ownerId: 'alice', likes: ['bob', 'carol'] }));
  await assertFails(setDoc(doc(db('bob'), aid), { ownerId: 'bob', likes: ['bob'] }));
  await assertSucceeds(setDoc(doc(db('bob'), aid), { ownerId: 'alice', likes: ['bob'], commentCount: 0, updatedAt: 1 }));
  await assertSucceeds(getDoc(doc(db('alice'), aid)));
  await assertSucceeds(getDoc(doc(db('bob'), aid)));
  await assertFails(getDoc(doc(db('eve'), aid)));
  await assertFails(getDoc(doc(db('carol'), aid)));
  // Alice se añade; no puede quitar a Bob
  await assertSucceeds(updateDoc(doc(db('alice'), aid), { likes: ['bob', 'alice'] }));
  await assertFails(updateDoc(doc(db('alice'), aid), { likes: [] }));
  // Bob se quita a sí mismo
  await assertSucceeds(updateDoc(doc(db('bob'), aid), { likes: ['alice'] }));
  await assertFails(updateDoc(doc(db('bob'), aid), { likes: ['alice'], hack: true }));
  await assertFails(deleteDoc(doc(db('alice'), aid)));
});

test('comentarios: amigos del dueño, máximo 280 caracteres, borra el autor o el dueño', async () => {
  const c = 'reactions/alice_movie_550/comments';
  await assertSucceeds(setDoc(doc(db('bob'), `${c}/c1`), { authorId: 'bob', authorName: 'Bob', text: '¡Qué buena!', createdAt: 1 }));
  await assertFails(setDoc(doc(db('bob'), `${c}/c2`), { authorId: 'alice', authorName: 'Alice', text: 'suplantado', createdAt: 1 }));
  await assertFails(setDoc(doc(db('bob'), `${c}/c3`), { authorId: 'bob', authorName: 'Bob', text: 'x'.repeat(281), createdAt: 1 }));
  await assertFails(setDoc(doc(db('bob'), `${c}/c4`), { authorId: 'bob', authorName: 'Bob', text: '', createdAt: 1 }));
  await assertFails(setDoc(doc(db('eve'), `${c}/c5`), { authorId: 'eve', authorName: 'Eve', text: 'hola', createdAt: 1 }));
  await assertSucceeds(getDocs(collection(db('alice'), c)));
  await assertFails(getDocs(collection(db('eve'), c)));
  await assertFails(updateDoc(doc(db('bob'), `${c}/c1`), { text: 'editado' }));
  await assertFails(deleteDoc(doc(db('carol'), `${c}/c1`)));
  await assertSucceeds(deleteDoc(doc(db('alice'), `${c}/c1`)));
  await assertSucceeds(setDoc(doc(db('bob'), `${c}/c6`), { authorId: 'bob', authorName: 'Bob', text: 'otra', createdAt: 1 }));
  await assertSucceeds(deleteDoc(doc(db('bob'), `${c}/c6`)));
});

test('recomendaciones: solo a quien te tiene como amigo; el destinatario solo cambia el estado', async () => {
  const rec = (from, to, extra = {}) => ({
    fromId: from, fromName: 'X', toId: to, message: 'Mírala',
    item: { type: 'movie', id: 550, title: 'El club de la lucha', image: null, year: '1999' },
    status: 'new', createdAt: 1, ...extra,
  });
  await assertSucceeds(setDoc(doc(db('bob'), 'recommendations/r1'), rec('bob', 'alice')));
  await assertFails(setDoc(doc(db('eve'), 'recommendations/r2'), rec('eve', 'alice'))); // Alice no tiene a Eve
  await assertFails(setDoc(doc(db('bob'), 'recommendations/r3'), rec('alice', 'bob')));
  await assertFails(setDoc(doc(db('bob'), 'recommendations/r4'), rec('bob', 'alice', { status: 'added' })));
  await assertFails(setDoc(doc(db('bob'), 'recommendations/r5'), rec('bob', 'alice', { message: 'x'.repeat(201) })));
  await assertSucceeds(getDoc(doc(db('alice'), 'recommendations/r1')));
  await assertFails(getDoc(doc(db('carol'), 'recommendations/r1')));
  await assertSucceeds(getDocs(query(collection(db('alice'), 'recommendations'), where('toId', '==', 'alice'))));
  await assertFails(getDocs(collection(db('alice'), 'recommendations')));
  await assertSucceeds(updateDoc(doc(db('alice'), 'recommendations/r1'), { status: 'added', updatedAt: 2 }));
  await assertFails(updateDoc(doc(db('alice'), 'recommendations/r1'), { message: 'cambiado' }));
  await assertFails(updateDoc(doc(db('bob'), 'recommendations/r1'), { status: 'seen' }));
  await assertSucceeds(deleteDoc(doc(db('alice'), 'recommendations/r1')));
});

test('denuncias y puntos', async () => {
  await assertSucceeds(addDoc(collection(db('bob'), 'reports'), { reporterId: 'bob', kind: 'comment', path: 'reactions/a/comments/c', reason: 'spam', createdAt: 1 }));
  await assertFails(addDoc(collection(db('bob'), 'reports'), { reporterId: 'alice', kind: 'comment', path: 'x', reason: 'spam' }));
  await assertFails(getDocs(collection(db('bob'), 'reports')));
  await assertSucceeds(getDoc(doc(db('carol'), 'gamification/alice')));
  await assertFails(setDoc(doc(db('alice'), 'gamification/alice'), { points: 999999 }));
});

test('amistad: al aceptar, los dos pueden interactuar al momento aunque el otro no haya abierto la app', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const a = ctx.firestore();
    await setDoc(doc(a, 'users/dave'), { displayName: 'Dave', friends: [] }); // aún no tiene a Frank
    await setDoc(doc(a, 'users/frank'), { displayName: 'Frank', friends: [] });
    await setDoc(doc(a, 'friendRequests/rDF'), { senderId: 'dave', receiverId: 'frank', status: 'pendiente' });
    await setDoc(doc(a, 'friendRequests/rDE'), { senderId: 'dave', receiverId: 'eve', status: 'pendiente' });
  });
  const frank = db('frank');
  // Con la solicitud aún pendiente no se puede crear la amistad (ni el que la envía)
  await assertFails(setDoc(doc(db('dave'), 'friendships/dave_frank'), { members: ['dave', 'frank'], requestId: 'rDF' }));
  // Frank acepta: solicitud, amistad y su lista, todo a la vez
  const b = writeBatch(frank);
  b.update(doc(frank, 'friendRequests/rDF'), { status: 'aceptada' });
  b.set(doc(frank, 'friendships/dave_frank'), { members: ['dave', 'frank'], requestId: 'rDF' });
  b.update(doc(frank, 'users/frank'), { friends: ['dave'] });
  await assertSucceeds(b.commit());
  // Frank ya puede ver a Dave, darle me gusta y comentar, aunque Dave no le tenga en su lista
  await assertSucceeds(getDoc(doc(frank, 'users/dave')));
  await assertSucceeds(setDoc(doc(frank, 'reactions/dave_movie_1'), { ownerId: 'dave', likes: ['frank'], commentCount: 0 }));
  await assertSucceeds(addDoc(collection(frank, 'reactions/dave_movie_1/comments'), { authorId: 'frank', authorName: 'Frank', authorPhoto: null, text: 'hola' }));
  // Y Dave igual con lo de Frank
  await assertSucceeds(setDoc(doc(db('dave'), 'reactions/frank_movie_2'), { ownerId: 'frank', likes: ['dave'], commentCount: 0 }));
  // Ambos leen la amistad; un tercero no
  await assertSucceeds(getDoc(doc(db('dave'), 'friendships/dave_frank')));
  await assertFails(getDoc(doc(db('eve'), 'friendships/dave_frank')));
  // Nadie se inventa amistades: sin solicitud aceptada, con id desordenado o con otra persona
  await assertFails(setDoc(doc(db('eve'), 'friendships/alice_eve'), { members: ['alice', 'eve'], requestId: 'r1' }));
  await assertFails(setDoc(doc(db('eve'), 'friendships/dave_eve'), { members: ['dave', 'eve'], requestId: 'rDE' }));
  await assertFails(setDoc(doc(db('eve'), 'friendships/eve_frank'), { members: ['eve', 'frank'], requestId: 'rDF' }));
  await assertFails(setDoc(doc(db('dave'), 'friendships/frank_dave'), { members: ['frank', 'dave'], requestId: 'rDF' }));
  // Quien envió la solicitud no puede aceptarla él mismo
  await assertFails(updateDoc(doc(db('dave'), 'friendRequests/rDE'), { status: 'aceptada' }));
  // Cualquiera de los dos rompe la amistad, y entonces se corta el acceso
  await assertFails(deleteDoc(doc(db('eve'), 'friendships/dave_frank')));
  const r = writeBatch(frank);
  r.delete(doc(frank, 'friendships/dave_frank'));
  r.update(doc(frank, 'users/frank'), { friends: [] });
  await assertSucceeds(r.commit());
  await assertFails(setDoc(doc(db('dave'), 'reactions/frank_movie_3'), { ownerId: 'frank', likes: ['dave'], commentCount: 0 }));
  await assertFails(setDoc(doc(frank, 'reactions/dave_movie_4'), { ownerId: 'dave', likes: ['frank'], commentCount: 0 }));
});
