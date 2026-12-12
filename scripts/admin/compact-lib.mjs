// Misma regla que compactSavedItem de la app (src/services/storageService.js):
// la sinopsis se guarda una vez en `description`; overview y description_raw
// se eliminan (misma sinopsis repetida; se conserva la versión en texto plano).
export function compactItem(saved) {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return saved;
  const out = { ...saved };
  // Si hay versión en texto plano (description_raw, p. ej. juegos de RAWG),
  // es la que se conserva: es la misma sinopsis sin etiquetas HTML.
  const desc = out.description_raw || out.description || out.overview || '';
  out.description = desc;
  delete out.description_raw;
  if (!out.overview || out.overview === desc || out.overview === saved.description) delete out.overview;
  return out;
}

// Campos de listas del documento de usuario (arrays de elementos con id)
export function listFields(data) {
  return Object.keys(data).filter((k) => {
    const v = data[k];
    return Array.isArray(v) && v.length > 0 && v.every((it) => it && typeof it === 'object' && 'id' in it);
  });
}

// Devuelve { changes, before, after } sin escribir nada
export function compactUserData(data) {
  const changes = {};
  let before = 0, after = 0;
  for (const f of listFields(data)) {
    const orig = data[f];
    const next = orig.map(compactItem);
    const b = Buffer.byteLength(JSON.stringify(orig));
    const a = Buffer.byteLength(JSON.stringify(next));
    before += b; after += a;
    if (a < b) changes[f] = next;
  }
  return { changes, before, after };
}
