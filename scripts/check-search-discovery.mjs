import assert from 'node:assert/strict';
import { access, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { XMLParser, XMLValidator } from 'fast-xml-parser';

const dir = process.argv[2] || 'dist';
const verificationTag = /<meta name="google-site-verification" content="[\w-]+">/;
if (process.argv.includes('--review')) {
  const robots = await readFile(join(dir, 'robots.txt'), 'utf8');
  assert.equal(robots, 'User-agent: *\nDisallow: /\n');
  const html = await readFile(join(dir, 'index.html'), 'utf8');
  assert.ok(html.includes('noindex,nofollow'), 'Review pages must retain noindex');
  assert.ok(!html.includes('rel="sitemap"'), 'Review layout must not advertise a sitemap');
  assert.doesNotMatch(html, verificationTag, 'Review layout must not advertise production ownership');
  await assert.rejects(access(join(dir, 'sitemap-index.xml')), { code: 'ENOENT' }, 'Review build must not emit a sitemap');
  console.log('Search discovery checks passed for the review build.');
  process.exit(0);
}

const home = 'https://approaching-infinity.github.io';
const parser = new XMLParser({ isArray: name => name === 'sitemap' || name === 'url' });
const readXml = async (file) => {
  const xml = await readFile(join(dir, file), 'utf8');
  assert.equal(XMLValidator.validate(xml), true, `${file}: valid XML`);
  return parser.parse(xml);
};

const robots = await readFile(join(dir, 'robots.txt'), 'utf8');
assert.equal(robots, `User-agent: *\nAllow: /\n\nSitemap: ${home}/sitemap-index.xml\n`);
const index = await readXml('sitemap-index.xml');
assert.ok(index.sitemapindex?.sitemap.length, 'Sitemap index lists at least one sitemap');

const seen = new Set();
for (const { loc } of index.sitemapindex.sitemap) {
  const sitemap = new URL(loc);
  assert.equal(sitemap.origin, home);
  assert.match(sitemap.pathname, /^\/sitemap-\d+\.xml$/);
  const result = await readXml(sitemap.pathname.slice(1));
  for (const { loc: url } of result.urlset.url) {
    const page = new URL(url);
    assert.equal(page.origin, home);
    assert.ok(page.pathname.endsWith('/') && !page.search && !page.hash, `${url}: static page URL`);
    assert.ok(!seen.has(url), `${url}: no duplicate sitemap entries`);
    seen.add(url);
    const html = await readFile(join(dir, page.pathname.slice(1), 'index.html'), 'utf8');
    assert.ok(html.includes(`<link rel="canonical" href="${url}">`), `${url}: self-canonical HTML`);
    assert.equal(verificationTag.test(html.split('</head>')[0]), page.pathname === '/', `${url}: only the home page has Google verification in its head`);
    assert.ok(!/<meta\b[^>]*name="robots"[^>]*content="[^"]*noindex/i.test(html), `${url}: not a noindex page`);
  }
}

for (const route of ['/', '/episodes/', '/resources/']) {
  assert.ok(seen.has(home + route), `${route}: sitemap includes the public hub`);
}
for (const episode of await readdir(join(dir, 'episodes'), { withFileTypes: true })) {
  if (episode.isDirectory()) {
    assert.ok(seen.has(`${home}/episodes/${episode.name}/`), `${episode.name}: sitemap includes the episode`);
  }
}
console.log(`Search discovery checks passed: ${seen.size} public URLs match their generated canonical pages.`);
