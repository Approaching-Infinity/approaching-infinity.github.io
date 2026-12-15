import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { get } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { decodeHTML } from 'entities';
import sharp from 'sharp';

const restricted = new BlockList();
for (const cidr of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16',
  '172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24','192.168.0.0/16',
  '198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3']) {
  const [address, bits] = cidr.split('/');
  restricted.addSubnet(address, Number(bits));
}

function publicURL(raw, base) {
  if (!raw) return;
  const url = URL.parse(decodeHTML(raw), base);
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port || url.hash ||
      !url.hostname.includes('.') || isIP(url.hostname) || url.hostname.startsWith('[') ||
      /(?:^|\.)(?:localhost|local|internal|home|test|invalid|onion)$/i.test(url.hostname) ||
      /(?:token|auth|key|sig|pass|secret|expires|credential)/i.test(url.search)) return;
  return url;
}

// Pin the connection to a public address. Never follow redirects, send credentials or execute page scripts.
async function publicBytes(url, type) {
  const { address } = await lookup(url.hostname, { family: 4 });
  if (restricted.check(address)) throw new Error('Not a public host');
  const max = type === 'image' ? 8000000 : 2500000;
  return new Promise((resolve, reject) => {
    const req = get(url, {
      agent: false, family: 4, signal: AbortSignal.timeout(9000),
      headers: { 'user-agent': 'Approaching-Infinity-Episode-Sync/1.0' },
      lookup: (_name, _options, done) => done(null, address, 4),
    }, res => {
      const mime = res.headers['content-type'] ?? '';
      if (res.statusCode !== 200 || !(type === 'image' ? /^image\/(jpeg|png|webp|avif)\b/i : /^text\/html/i).test(mime)) {
        res.destroy();
        return reject(new Error('Unexpected file type or status'));
      }
      const chunks = [];
      let size = 0;
      res.on('data', chunk => {
        size += chunk.length;
        if (size > max) return res.destroy(new Error('Response too large'));
        chunks.push(chunk);
      });
      res.on('error', reject);
      res.on('end', () => resolve(Buffer.concat(chunks)));
    });
    req.on('error', reject);
  });
}

const attr = (tag, field) => tag.match(new RegExp('\\s' + field + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i'))?.slice(1).find(Boolean);
const norm = text => text.toLowerCase().replace(/^(?:mr|ms|mrs|prof|dr)\.\s+/, '').normalize('NFKD')
  .replace(/\p{M}/gu, '').replace(/[^\p{L}\d]+/gu,' ').trim();
const domain = url => url.hostname.replace(/^www\./,'');
const links = (html, base) => [...new Set([...html.matchAll(/<a\s[^>]*>/gi)]
  .map(m => publicURL(attr(m[0], 'href'), base)?.href).filter(Boolean))].map(h => new URL(h));

export function profileLinks(html, guest) {
  const section = html.split(/Support and Connect with\s+/i)[1]?.split(/Follow Approaching Infinity|Disclaimer/i)[0];
  if (!section || !norm(section.split('<')[0]).split(' ').includes(norm(guest).split(' ')[0])) return [];
  return links(section).filter(url => !url.search &&
    !/(?:^|\.)(?:linkedin|youtube|x|twitter|facebook|instagram|tiktok|spotify|apple|amazon|linktr|youtu|threads)\./i.test(url.hostname)).slice(0, 3);
}

export function profileImage(html, page, guest) {
  const name = norm(guest);
  const candidates = new Map();
  const safe = html.replace(/<!--[\s\S]*?-->|<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  for (const [tag] of safe.matchAll(/<img\s[^>]*>/gi)) {
    const alt = norm(decodeHTML(attr(tag, 'alt') ?? ''));
    if (!(alt === name || alt.startsWith(name + ' ') || ['portrait of ', 'headshot of '].some(p => alt === p + name))) continue;
    if (/\b(and|with)\s+[A-Z][a-z]+\s+[A-Z][a-z]+/.test(attr(tag, 'alt')) || /\b(group|team|with|avatar|cartoon|illustration|logo|cover|banner|collage|button|tile|thumbnail|podcast|graphic|book|poster|video|interview)\b/.test(alt)) continue;
    let url = publicURL(attr(tag, 'src'), page);
    if (!url || (domain(url) !== domain(page) && !['static.wixstatic.com','cdn.shopify.com'].includes(url.hostname))) continue;
    const file = norm(url.pathname);
    if (url.hostname === 'static.wixstatic.com') url = new URL(url.href.split('/v1/')[0]);
    if (/\b(logo|banner|cover|thumbnail|podcast|poster|video)\b/.test(file)) continue;
    if (!/\b(headshot|portrait|profile)\b/.test(file + ' ' + alt) &&
        !(file.includes(name) && (alt === name || /\b(smiling|portrait)\b/.test(alt)))) continue;
    candidates.set(url.href, url);
  }
  return candidates.size === 1 ? candidates.values().next().value : undefined;
}

export async function findPortrait(item, html, guest, fetchBytes = publicBytes) {
  const declared = [item['podcast:person']].flat().filter(p => p?.['@_role'] === 'guest' &&
    norm(p['#text'] ?? '') === norm(guest));
  if (declared.length === 1) {
    const direct = publicURL(declared[0]['@_img']);
    if (direct && direct.href !== item['itunes:image']?.['@_href'] && !/logo|banner|thumbnail/i.test(direct.pathname)) {
      return { page: publicURL(declared[0]['@_href'])?.href || 'https://anchor.fm/s/aaecdd08/podcast/rss',
        url: direct, evidence: 'Named guest image supplied by the publisher.' };
    }
  }
  const matches = new Map();
  for (const site of profileLinks(html, guest)) {
    const pages = [site];
    for (const page of pages) {
      try {
        const text = (await fetchBytes(page, 'html')).toString('utf8');
        const url = profileImage(text, page, guest);
        if (url) {
          matches.set(url.href, { page: page.href, url, evidence: 'Guest section links to this site. Full name and portrait metadata agree.' });
          break;
        }
        if (page === site) {
          const bio = links(text, site).filter(u => domain(u) === domain(site) && !u.search && u.href !== site.href);
          const named = bio.find(u => norm(u.pathname).endsWith(norm(guest)));
          const about = bio.find(u => /\/(about|about-us|our-team)\/?$/i.test(u.pathname));
          if (named || about) pages.push(named ?? about);
          else if (text.includes('cdn.shopify.com') && /^[a-z]+(?: [a-z]+){1,3}$/.test(norm(guest))) {
            pages.push(new URL('/pages/' + norm(guest).replaceAll(' ', '-'), site));
          }
        }
      } catch { /* An unavailable or ambiguous profile is never a match. */ }
    }
  }
  return matches.size === 1 ? matches.values().next().value : undefined;
}

const sha = data => createHash('sha256').update(data).digest('hex');

export async function guestPortrait(item, notes, guest, slug, fetchBytes = publicBytes) {
  const match = await findPortrait(item, notes.html, guest, fetchBytes);
  if (!match) return;
  const original = await fetchBytes(match.url, 'image');
  const photo = sharp(original, { limitInputPixels: 24000000, failOn: 'warning' });
  const { width, height, format, pages } = await photo.metadata();
  if (!['jpeg', 'png', 'webp', 'heif'].includes(format) || pages > 1 || Math.min(width,height) < 240 ||
      width / height > 1.51 || height / width > 2.1) return;
  const data = await photo.autoOrient().resize(304, 304, { fit: 'cover', position: 'attention' })
    .webp({ quality: 85 }).toBuffer();
  const src = '/guests/' + slug + '-' + sha(data).slice(0, 12) + '.webp';
  return { data, visual: { src, alt: guest, kind: 'portrait' },
    source: { slug, asset: src, alt: guest, kind: 'portrait', source_page: match.page,
      image_url: match.url.href, identity_evidence: match.evidence,
      rights_status: 'Public source. Reuse rights have not been independently verified.',
      original_sha256: sha(original), delivery_sha256: sha(data),
      delivery_note: 'Automatic square crop, 304px WebP.' } };
}
