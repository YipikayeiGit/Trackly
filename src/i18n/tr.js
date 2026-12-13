// Traducción de los textos de la app nueva. La clave es el propio texto en español;
// si el idioma es inglés y existe traducción, se usa. Admite {0}, {1}… con valores.
import i18n from 'i18next';
import EN from './nuevo.en.json';

export const appLang = () => (String(i18n.language || 'es').startsWith('en') ? 'en' : 'es');

export const tr = (es, vars) => {
  let s = es;
  if (appLang() === 'en' && typeof EN[es] === 'string' && EN[es]) s = EN[es];
  if (vars && vars.length) s = s.replace(/\{(\d+)\}/g, (m, i) => (vars[i] === undefined || vars[i] === null ? '' : String(vars[i])));
  return s;
};

// Formato regional (fechas, números) y de las APIs según el idioma
export const locale = () => (appLang() === 'en' ? 'en-US' : 'es-ES');

// Campo de un contenido del servidor (lista, misión, temporada…) en el idioma de la app:
// en inglés usa "<campo>_en" si existe.
export const loc = (o, field = 'title') => {
  if (!o) return '';
  if (appLang() === 'en' && o[`${field}_en`]) return o[`${field}_en`];
  return o[field] || '';
};
