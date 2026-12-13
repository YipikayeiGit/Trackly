// Noticias de cine, series, juegos y libros a partir de los RSS públicos de
// varios medios en español. Solo se devuelven titulares, enlace, medio, fecha
// e imagen: el artículo se lee en la web del medio.
import { handleCors, requireUser } from './_lib/auth.js';

// Medios en inglés (para la app en inglés)
const FEEDS_EN = [
  { url: 'https://variety.com/feed/', source: 'Variety', cats: ['movie', 'tv'] },
  { url: 'https://www.hollywoodreporter.com/feed/', source: 'The Hollywood Reporter', cats: ['movie', 'tv'] },
  { url: 'https://collider.com/feed/', source: 'Collider', cats: ['movie', 'tv'] },
  { url: 'https://www.polygon.com/rss/index.xml', source: 'Polygon', cats: ['game'] },
  { url: 'https://www.eurogamer.net/feed', source: 'Eurogamer', cats: ['game'] },
  { url: 'https://lithub.com/feed/', source: 'Literary Hub', cats: ['book'] },
  { url: 'https://bookriot.com/feed/', source: 'Book Riot', cats: ['book'] },
];

const FEEDS = [
  { url: 'https://www.espinof.com/feedburner.xml', source: 'Espinof', cats: ['movie', 'tv'] },
  { url: 'https://www.sensacine.com/rss/noticias.xml', source: 'SensaCine', cats: ['movie', 'tv'] },
  { url: 'https://vandal.elespanol.com/xml.cgi', source: 'Vandal', cats: ['game'] },
  { url: 'https://www.3djuegos.com/feedburner.xml', source: '3DJuegos', cats: ['game'] },
  { url: 'https://www.zendalibros.com/feed/', source: 'Zenda', cats: ['book'] },
];

const PER_FEED = 25;
const TV_HINTS = /\b(serie|series|temporada|episodio|cap[ií]tulo|showrunner|miniserie)\b/i;

const decode = (s) => String(s || '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&');

const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? decode(m[1]).trim() : '';
};
const attr = (xml, name, a) => {
  const m = xml.match(new RegExp(`<${name}\\s[^>]*${a}=["']([^"']+)["']`, 'i'));
  return m ? decode(m[1]) : '';
};
const stripHtml = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const isHttp = (u) => /^https?:\/\//i.test(u || '');

const parseFeed = (xml, feed) => {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return blocks.slice(0, PER_FEED).map((b) => {
    const title = stripHtml(tag(b, 'title'));
    let link = tag(b, 'link');
    if (!isHttp(link)) link = attr(b, 'link', 'href');
    const rawDesc = tag(b, 'description') || tag(b, 'summary') || tag(b, 'content:encoded');
    let image = attr(b, 'media:content', 'url') || attr(b, 'media:thumbnail', 'url') || attr(b, 'enclosure', 'url');
    if (!isHttp(image)) {
      const m = rawDesc.match(/<img[^>]+src=["']([^"']+)["']/i) || tag(b, 'content:encoded').match(/<img[^>]+src=["']([^"']+)["']/i);
      image = m ? decode(m[1]) : '';
    }
    const date = Date.parse(tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date')) || 0;
    let cats = feed.cats;
    if (cats.length > 1) cats = TV_HINTS.test(title) ? ['tv'] : ['movie'];
    return {
      title: title.slice(0, 220),
      summary: stripHtml(rawDesc).slice(0, 220),
      link: isHttp(link) ? link : null,
      image: isHttp(image) ? image.replace(/^http:/i, 'https:') : null,
      source: feed.source,
      category: cats[0],
      date,
    };
  }).filter((n) => n.title && n.link);
};

const fetchFeed = async (feed) => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const r = await fetch(feed.url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TracklyNews/1.0)', Accept: 'application/rss+xml, application/xml, text/xml, */*' },
    });
    if (!r.ok) return { items: [], ok: false };
    // Algunos medios (p. ej. Vandal) sirven el RSS en ISO-8859-1
    const buf = Buffer.from(await r.arrayBuffer());
    const head = buf.subarray(0, 200).toString('latin1');
    const enc = ((r.headers.get('content-type') || '').match(/charset=([\w-]+)/i)?.[1]
      || head.match(/encoding=["']([\w-]+)["']/i)?.[1] || 'utf-8').toLowerCase();
    let text;
    try { text = new TextDecoder(enc).decode(buf); } catch (e) { text = buf.toString('utf8'); }
    return { items: parseFeed(text, feed), ok: true };
  } catch (e) {
    return { items: [], ok: false };
  } finally {
    clearTimeout(timer);
  }
};

export default async function handler(req, res) {
  if (handleCors(req, res)) return;
  if ((await requireUser(req, res)) === false) return;
  res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=3600');

  const lang = String((req.query && req.query.lang) || 'es').startsWith('en') ? 'en' : 'es';
  const feeds = lang === 'en' ? FEEDS_EN : FEEDS;
  const results = await Promise.all(feeds.map(fetchFeed));
  const seen = new Set();
  const items = results
    .flatMap((r) => r.items)
    .filter((n) => (seen.has(n.link) ? false : seen.add(n.link)))
    .sort((a, b) => b.date - a.date);

  res.json({
    items,
    sources: feeds.map((f, i) => ({ source: f.source, ok: results[i].ok, count: results[i].items.length })),
    generatedAt: Date.now(),
  });
}
