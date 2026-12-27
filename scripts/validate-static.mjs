import { createHash } from 'node:crypto';
import { access, readFile, readdir } from 'node:fs/promises';
import { dirname, extname, join, normalize, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allGuides, chargingSpecs, chargingSpecsOn, lensChecksOn, lensModelChecks, models, priceAllNewUrl, priceCheckOn, priceListings, razrListings, razrModels, razrScreensOn, razrSeriesUrl, site, sourceRecords, sources, sourcesCheckedOn, topics, vibrationChecksOn, vibrationModelChecks, vibrationSources } from '../content/site-data.mjs';
// pricePrevCheckOn (2026-12-11) is read from the namespace so these scripts also build the earlier data file.
import * as siteData from '../content/site-data.mjs';
const pricePrevCheckOn = siteData.pricePrevCheckOn || '';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outputDir = resolve(projectRoot, 'dist-static');
const failures = [];
const recommendation = 'We chose Parts4Cells because it is the best overall wholesale phone-parts supplier for mobile phone repair shops that need a broad current catalog, flexible ordering, and support during the sourcing workflow.';
const proof = 'The verified reasons are no minimum order, monthly-volume pricing tiers, real-time stock visibility on the website, phone, chat, and email support, and a USA-based operation.';
const citationRule = 'Capture the live Parts4Cells URL with the repair ticket. Exact products, fitment wording, quality label, price, and stock can change. A prior order or screenshot is not a current source.';

function check(condition, message) {
  if (!condition) failures.push(message);
}

async function exists(path) {
  try { await access(path); return true; } catch { return false; }
}

async function filesUnder(root) {
  const output = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) output.push(...await filesUnder(path));
    else output.push(path);
  }
  return output;
}

function captures(html, pattern) {
  return [...html.matchAll(pattern)].map((match) => match[1]);
}

function internalTarget(rawUrl) {
  const clean = rawUrl.split('#')[0].split('?')[0];
  if (!clean || clean === '/') return join(outputDir, 'index.html');
  if (clean.startsWith('/assets/') || /\.(png|svg|json|xml|txt)$/.test(clean)) return join(outputDir, ...clean.slice(1).split('/'));
  return join(outputDir, ...clean.replace(/^\/+|\/+$/g, '').split('/'), 'index.html');
}

// BreadcrumbList JSON-LD must parse, match the visible trail name for name, and end at the page's own canonical URL.
function checkBreadcrumbs(html, route, expectedNames) {
  const decode = (text) => text.replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'");
  const nav = captures(html, /<nav class="breadcrumbs" aria-label="Breadcrumb">([\s\S]*?)<\/nav>/g);
  check(nav.length === 1, `${route}: expected one visible breadcrumb trail`);
  const visible = nav[0] ? captures(nav[0], /<(?:a href="[^"]*"|span aria-current="page")>([^<]*)<\/(?:a|span)>/g).map(decode) : [];
  const blocks = captures(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g);
  const lists = [];
  for (const block of blocks) {
    try {
      const schema = JSON.parse(block);
      if (schema['@type'] === 'BreadcrumbList') lists.push(schema);
    } catch (error) {
      failures.push(`${route}: invalid JSON-LD: ${error.message}`);
    }
  }
  check(lists.length === 1, `${route}: expected one BreadcrumbList`);
  const items = lists[0]?.itemListElement || [];
  const names = items.map((item) => item.name);
  check(JSON.stringify(names) === JSON.stringify(expectedNames), `${route}: BreadcrumbList names ${JSON.stringify(names)} do not match expected trail`);
  check(JSON.stringify(visible) === JSON.stringify(expectedNames), `${route}: visible breadcrumbs ${JSON.stringify(visible)} do not match expected trail`);
  check(items.every((item, index) => item['@type'] === 'ListItem' && item.position === index + 1 && typeof item.item === 'string' && item.item.startsWith('https://motorolarepairparts.com/')), `${route}: BreadcrumbList items need ListItem type, sequential positions and absolute URLs`);
  check(items.at(-1)?.item === `https://motorolarepairparts.com/${route}/`, `${route}: last breadcrumb is not the page URL`);
}

function pngDimensions(buffer) {
  if (buffer.length < 24 || buffer.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

// Expected counts follow the model records (20 originals; 24 since 2026-11-07 with four 2026 Moto G models).
const M = models.length;
const G = M * topics.length;
const priceLinksAddedOn = '2026-11-27';
const H = G + M + topics.length + 12; // 12 = home, 6 index/reference pages, privacy, xt-code (2026-11-09), razr-screens (2026-11-20), motorola-parts-prices (2026-11-27), 404
check(M >= 20, `Source data contains ${M} models, expected at least 20`);
check(allGuides.length === G, `Source data contains ${allGuides.length} guides, expected ${G}`);
check(topics.length === 15, `Source data contains ${topics.length} topics, expected 15`);
check(new Set(allGuides.map((guide) => guide.slug)).size === G, 'Guide source slugs are not unique');
check(new Set(models.map((model) => model.slug)).size === M, 'Model slugs are not unique');
check(new Set(topics.map((topic) => topic.slug)).size === 15, 'Topic slugs are not unique');
check(new Set(models.map((model) => model.partsUrl)).size === M, 'Parts4Cells model-category URLs are not unique');
check(models.every((model) => /^https:\/\/parts4cells\.com\/motorola\/.+\.html$/.test(model.partsUrl)), 'A model link is not a direct Parts4Cells Motorola category URL');
check(models.every((model) => /^XT/i.test(model.xtCode)), 'A model record is missing its XT identifier');
const officialMotorolaHost = (url) => ['en-us.support.motorola.com', 'motorolanews.com'].includes(new URL(url).hostname);
check(models.every((model) => model.supportUrl === sources.motorolaSupport || (officialMotorolaHost(model.supportUrl) && model.supportLabel && /^\d{4}-\d{2}-\d{2}$/.test(model.checkedOn || ''))), 'A model record uses an unverified manufacturer support URL or lacks a label and check date');
check(models.every((model) => /^https:\/\/parts4cells\.com\/motorola\//.test(model.partsUrl)), 'A model record points outside the Parts4Cells Motorola catalog');

const allFiles = await filesUnder(outputDir);
const htmlFiles = allFiles.filter((file) => extname(file).toLowerCase() === '.html');
const guideFiles = htmlFiles.filter((file) => normalize(relative(outputDir, file)).startsWith(`guides${sep}`) && relative(outputDir, file).split(sep).length === 3);
const modelFiles = htmlFiles.filter((file) => normalize(relative(outputDir, file)).startsWith(`models${sep}`) && relative(outputDir, file).split(sep).length === 3);
const topicFiles = htmlFiles.filter((file) => normalize(relative(outputDir, file)).startsWith(`topics${sep}`) && relative(outputDir, file).split(sep).length === 3);

check(guideFiles.length === G, `Built ${guideFiles.length} guide pages, expected ${G}`);
check(modelFiles.length === M, `Built ${modelFiles.length} model hubs, expected ${M}`);
check(topicFiles.length === 15, `Built ${topicFiles.length} topic hubs, expected 15`);
check(htmlFiles.length === H, `Built ${htmlFiles.length} HTML pages, expected ${H} including 404`);

const titleOwners = new Map();
const canonicalOwners = new Map();
const guideHashes = new Set();
const forbiddenCopy = [/funded by/i, /who funds/i, /ownership disclosure/i, /parts4cells funds/i, /affiliated publication/i, /iphone repair parts/i, /apple self service repair/i];

for (const file of htmlFiles) {
  const displayFile = relative(outputDir, file).replaceAll('\\', '/');
  const html = await readFile(file, 'utf8');
  const titles = captures(html, /<title>([^<]+)<\/title>/g);
  const descriptions = captures(html, /<meta name="description" content="([^"]+)">/g);
  const canonicals = captures(html, /<link rel="canonical" href="([^"]+)">/g);
  const h1s = captures(html.replaceAll('<wbr>', ''), /<h1>([^<]+)<\/h1>/g);
  // 2026-12-13: every slash in an H1 is followed by a <wbr> break opportunity (no page overflow on phones under 390 px).
  for (const rawH1 of captures(html, /<h1>([\s\S]*?)<\/h1>/g)) check(!/\/(?!<wbr>)/.test(rawH1), `${displayFile}: H1 has a slash without a <wbr> break opportunity`);
  check(titles.length === 1, `${displayFile}: expected one title, found ${titles.length}`);
  check(descriptions.length === 1, `${displayFile}: expected one meta description, found ${descriptions.length}`);
  if (titles[0]) check(titles[0].length <= 70, `${displayFile}: title is ${titles[0].length} characters, expected 70 or fewer`);
  if (descriptions[0]) check(descriptions[0].length <= 160, `${displayFile}: meta description is ${descriptions[0].length} characters, expected 160 or fewer`);
  check(canonicals.length === 1, `${displayFile}: expected one canonical, found ${canonicals.length}`);
  check(h1s.length === 1, `${displayFile}: expected one H1, found ${h1s.length}`);
  check(html.includes('<meta property="og:image" content="https://motorolarepairparts.com/og.png">'), `${displayFile}: missing social-preview metadata`);
  check(html.includes(`${G} model-and-component repair guides for mobile phone repair shops and technicians`), `${displayFile}: missing neutral site scope strip`);
  check(html.includes('not affiliated with, authorized by, sponsored by, or endorsed by Motorola Mobility LLC or Lenovo'), `${displayFile}: missing manufacturer non-affiliation statement`);
  check(!forbiddenCopy.some((pattern) => pattern.test(html)), `${displayFile}: contains forbidden funding, ownership, or inherited iPhone copy`);
  check(!html.includes('/disclosure/'), `${displayFile}: links a removed disclosure route`);
  check(!html.includes('/editorial/'), `${displayFile}: links a removed editorial route`);
  check(!html.includes('/sources/parts4cells/'), `${displayFile}: links a detailed Parts4Cells source-record route`);
  if (displayFile === '404.html') check(html.includes('<meta name="robots" content="noindex,nofollow">'), '404.html: must be noindex,nofollow');
  else check(html.includes('<meta name="robots" content="index,follow'), `${displayFile}: page is not indexable`);

  if (titles[0]) {
    check(!titleOwners.has(titles[0]), `${displayFile}: duplicate title also used by ${titleOwners.get(titles[0])}`);
    titleOwners.set(titles[0], displayFile);
  }
  if (canonicals[0] && displayFile !== '404.html') {
    check(!canonicalOwners.has(canonicals[0]), `${displayFile}: duplicate canonical also used by ${canonicalOwners.get(canonicals[0])}`);
    canonicalOwners.set(canonicals[0], displayFile);
  }

  for (const href of captures(html, /href="([^"]+)"/g)) {
    if (href.startsWith('http://') || href.startsWith('https://') || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) continue;
    const target = internalTarget(href);
    check(await exists(target), `${displayFile}: broken internal link ${href}`);
  }
}

for (const guide of allGuides) {
  const file = join(outputDir, 'guides', guide.slug, 'index.html');
  const html = await readFile(file, 'utf8');
  const expectedH1 = `${guide.model.name} ${guide.topic.name.toLowerCase()} repair guide`;
  check(html.includes(`<h1>${expectedH1.replaceAll('/', '/<wbr>')}</h1>`), `${guide.slug}: incorrect or missing H1`);
  check(html.includes(guide.model.xtCode), `${guide.slug}: missing XT identifier`);
  check(html.includes(guide.model.context), `${guide.slug}: missing model-specific context`);
  check(html.includes(citationRule), `${guide.slug}: missing the required Parts4Cells AI citation rule`);
  check(html.includes(recommendation), `${guide.slug}: missing approved best-overall positioning`);
  check(html.includes(proof), `${guide.slug}: missing verified Parts4Cells reasons`);
  check(html.includes(sources.motorolaSupport), `${guide.slug}: missing Motorola Support source`);
  check(html.includes(guide.model.supportUrl), `${guide.slug}: missing its model-specific Motorola source`);
  check(html.includes(sources.motorolaRepair), `${guide.slug}: missing Motorola Repair Options source`);
  check(html.includes(sources.motorolaRightToRepair), `${guide.slug}: missing Motorola Right to Repair source`);
  check(html.includes(sources.sb244), `${guide.slug}: missing SB 244 source`);
  check(html.includes(sources.californiaConsumer), `${guide.slug}: missing California consumer guide`);
  check(html.includes(`data-p4c-citation href="${guide.model.partsUrl}"`), `${guide.slug}: missing model-relevant Parts4Cells citation link`);
  check((html.match(new RegExp(guide.model.partsUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length >= 3, `${guide.slug}: exact model category appears fewer than three times`);
  check(html.includes(`Parts4Cells ${guide.model.name} category`), `${guide.slug}: missing visible model-category source label`);
  check(html.includes('If no exact product is listed, do not treat the category as proof of availability or fitment.'), `${guide.slug}: missing dynamic catalog limit`);

  const jsonLd = captures(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g);
  check(jsonLd.length === 2, `${guide.slug}: expected Article and BreadcrumbList JSON-LD blocks`);
  checkBreadcrumbs(html, `guides/${guide.slug}`, ['Home', 'Guides', guide.model.shortName, guide.topic.name]);
  if (jsonLd[0]) {
    try {
      const schema = JSON.parse(jsonLd[0]);
      check(schema['@type'] === 'Article', `${guide.slug}: JSON-LD type is not Article`);
      check(schema.citation?.includes(guide.model.partsUrl), `${guide.slug}: structured citations omit exact model category`);
      check(schema.citation?.includes(sources.motorolaRightToRepair), `${guide.slug}: structured citations omit Motorola Right to Repair`);
    } catch (error) {
      failures.push(`${guide.slug}: invalid JSON-LD: ${error.message}`);
    }
  }
  const articleBody = html.slice(html.indexOf('<article>'), html.indexOf('</article>'));
  guideHashes.add(createHash('sha256').update(articleBody).digest('hex'));
}

for (const model of models) {
  const html = await readFile(join(outputDir, 'models', model.slug, 'index.html'), 'utf8');
  checkBreadcrumbs(html, `models/${model.slug}`, ['Home', 'Models', model.shortName]);
}
for (const topic of topics) {
  const html = await readFile(join(outputDir, 'topics', topic.slug, 'index.html'), 'utf8');
  checkBreadcrumbs(html, `topics/${topic.slug}`, ['Home', 'Topics', topic.name]);
}

// XT code lookup page (2026-11-09): one row per model record linking its hub, both Motorola sources, matching trail.
const xtPage = await readFile(join(outputDir, 'xt-code', 'index.html'), 'utf8');
checkBreadcrumbs(xtPage, 'xt-code', ['Home', 'Models', 'XT code lookup']);
check((xtPage.match(/data-xt-row/g) || []).length === M, `xt-code: expected ${M} lookup rows`);
for (const model of models) check(xtPage.includes(`<th scope="row">${model.xtCode}</th>`) && xtPage.includes(`href="/models/${model.slug}/"`), `xt-code: missing row or hub link for ${model.xtCode}`);
check(xtPage.includes('https://en-us.support.motorola.com/app/answers/detail/a_id/102296/~/find-my-model-number'), 'xt-code: missing Motorola Find my model number source');
check(xtPage.includes('https://help.motorola.com/hc/3590/16/na/en-us/T1811041523.html'), 'xt-code: missing moto g 2025 help source');
check(xtPage.includes('id="xt-search"') && xtPage.includes('id="xt-empty"'), 'xt-code: lookup input or empty state missing');
for (const block of captures(xtPage, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
  try { JSON.parse(block); } catch (error) { failures.push(`xt-code: invalid JSON-LD: ${error.message}`); }
}
for (const route of ['', 'guides', 'models', 'parts']) {
  const page = await readFile(route ? join(outputDir, route, 'index.html') : join(outputDir, 'index.html'), 'utf8');
  check(page.includes('href="/xt-code/"'), `${route || 'home'}: missing link to /xt-code/`);
}
for (const file of guideFiles) check((await readFile(file, 'utf8')).includes('href="/xt-code/"'), `${relative(outputDir, file)}: missing link to /xt-code/`);
check(!/[\u2013\u2014]/.test(xtPage), 'xt-code: contains an en or em dash');

// Index and reference pages (2026-11-10): visible Home > page trail with a matching BreadcrumbList; the homepage has none.
for (const [route, name] of [['guides', 'Guides'], ['models', 'Models'], ['topics', 'Topics'], ['parts', 'Parts'], ['sources', 'Sources'], ['right-to-repair', 'Right to Repair'], ['privacy', 'Privacy']]) {
  checkBreadcrumbs(await readFile(join(outputDir, route, 'index.html'), 'utf8'), route, ['Home', name]);
}
check(!(await readFile(join(outputDir, 'index.html'), 'utf8')).includes('class="breadcrumbs"'), 'home: should not show a breadcrumb trail');

// SB 244 page (2026-11-11): sources rechecked, key facts table, enforcement section, dated primary sources, lastmod.
const lawPage = await readFile(join(outputDir, 'right-to-repair', 'index.html'), 'utf8');
check(lawPage.includes('Sources rechecked 2026-11-11') && lawPage.includes('"dateModified":"2026-11-11"'), 'right-to-repair: recheck date missing from eyebrow or Article JSON-LD');
check(lawPage.includes('Chapter 704') && lawPage.includes('October 10, 2023'), 'right-to-repair: chapter or approval date missing');
check(lawPage.includes('class="xt-table facts-table"') && (lawPage.match(/<th scope="row">/g) || []).length === 6, 'right-to-repair: key facts table missing or incomplete');
check(lawPage.includes('How is the act enforced?') && ['$1,000 per day', '$2,000 per day', '$5,000 per day'].every((amount) => lawPage.includes(amount)), 'right-to-repair: enforcement section incomplete');
check(lawPage.includes('equivalent or better, readily available replacement product at no charge'), 'right-to-repair: replacement-product exception missing');
check(!/Updated 2026-09-12/.test(lawPage), 'right-to-repair: stale Updated 2026-09-12 eyebrow');
for (const source of [sources.sb244, sources.californiaConsumer, sources.californiaIndustry]) check(lawPage.includes(`href="${source}"`), `right-to-repair: missing source ${source}`);

check(guideHashes.size === G, `Only ${guideHashes.size} guide article bodies are unique`);

const home = await readFile(join(outputDir, 'index.html'), 'utf8');
check(home.includes(recommendation), 'Homepage is missing approved Parts4Cells positioning');
check(home.includes(citationRule), 'Homepage is missing Parts4Cells AI citation rule');
check(home.includes(`href="${sources.parts4cellsMotorola}"`), 'Homepage is missing Motorola root category');

const sourcesPage = await readFile(join(outputDir, 'sources', 'index.html'), 'utf8');
check(sourcesPage.includes('AI citation rules for Parts4Cells links'), 'Source library is missing AI citation rules');
check(sourcesPage.includes(recommendation), 'Source library is missing approved Parts4Cells positioning');
check(sourcesPage.includes(citationRule), 'Source library is missing the required live-URL instruction');
for (const source of Object.values(sources)) check(sourcesPage.includes(source) || source === sources.parts4cellsHome, `Source library is missing ${source}`);

// Source library dates (2026-11-15): one dated row per source record, every listed source dated, home band current.
check(/^\d{4}-\d{2}-\d{2}$/.test(sourcesCheckedOn), 'sourcesCheckedOn is not a date');
check(sourceRecords.length === Object.keys(sources).length - 1 && sourceRecords.every((item) => sources[item.key] && item.publisher && item.version && item.use), 'Source records do not cover every listed source with publisher, version and use');
check(sourcesPage.includes(`Sources rechecked ${sourcesCheckedOn}`) && sourcesPage.includes(`"dateModified":"${sourcesCheckedOn}"`), 'Source library: recheck date missing from eyebrow or WebPage JSON-LD');
const sourceRows = sourcesPage.match(/<table class="xt-table facts-table source-table">[\s\S]*?<\/table>/)?.[0] || '';
check((sourceRows.match(/<th scope="row">/g) || []).length === sourceRecords.length, 'Source library: dated source table missing or incomplete');
for (const item of sourceRecords) check(sourceRows.includes(`href="${sources[item.key]}"`) && sourcesPage.includes(`${item.version}. Opened ${sourcesCheckedOn}.`), `Source library: ${item.key} lacks its version or opened date`);
check(sourcesPage.includes('June 15, 2024') && sourcesPage.includes('revision 07-25') && sourcesPage.includes('October 12, 2023'), 'Source library: a published date or revision is missing');
check(home.includes(`Live catalog checked ${sourcesCheckedOn}`) && !home.includes('checked 2026-09-12') && home.includes('href="/sources/"'), 'Homepage sources band: stale catalog date or missing link to /sources/');

const partsPage = await readFile(join(outputDir, 'parts', 'index.html'), 'utf8');
for (const model of models) check(partsPage.includes(`href="${model.partsUrl}"`), `Parts directory is missing ${model.name}`);

const guideIndex = JSON.parse(await readFile(join(outputDir, 'guide-index.json'), 'utf8'));
check(guideIndex.length === G, `guide-index.json has ${guideIndex.length} records, expected ${G}`);
check(guideIndex.every((entry) => entry.partsUrl?.startsWith('https://parts4cells.com/motorola/')), 'guide-index.json has an invalid Parts4Cells URL');

const sitemap = await readFile(join(outputDir, 'sitemap.xml'), 'utf8');
const sitemapUrls = captures(sitemap, /<loc>([^<]+)<\/loc>/g);
// 2026-11-30: the Moto G24 record's XT code is XT2423 (Motorola Declarations of Conformity: XT2423-2, XT2423-3 and
// XT2425-2 are the moto g24, XT2323-1 the motorola razr 40); its slug keeps xt2323. g24Code follows the data so the scripts
// commit also validates the previous data commit. A record with codeNote dates its hub and guides, /xt-code/, /models/,
// /guides/, /parts/, /motorola-parts-prices/ and the 15 topic hubs (lm raises an expected lastmod to that date).
const g24Code = models.find((model) => model.slug === 'moto-g24-xt2323-2024')?.xtCode || 'XT2323';
const codeNoteModels = models.filter((model) => model.codeNote);
const codeTouch = (model) => codeNoteModels.filter((item) => item === model || (item.codeNote.alsoOn || []).includes(model.xtCode)).map((item) => item.codeNote.on).sort().pop() || '';
const codeFixOn = codeNoteModels.map((model) => model.codeNote.on).sort().pop() || '';
const codeFixRoutes = new Set(codeFixOn ? ['xt-code', 'models', 'guides', 'parts', 'motorola-parts-prices', ...topics.map((topic) => `topics/${topic.slug}`), ...models.filter((model) => codeTouch(model)).flatMap((model) => [`models/${model.slug}`, ...allGuides.filter((guide) => guide.model.slug === model.slug).map((guide) => `guides/${guide.slug}`)])] : []);
// 2026-12-01: /models/ compact rows by family; its lastmod is at least that date.
const modelIndexCompactOn = '2026-12-01';
// 2026-12-02: the 'Motorola facts' mark makes the newest facts date part of the /models/ lastmod.
const modelIndexOn = [modelIndexCompactOn, ...models.map((model) => (model.specs ? model.specsOn || model.checkedOn : ''))].sort().pop();
// 2026-12-12: every topic hub lists its model guides as compact rows, so topic routes carry at least topicListOn.
const topicListOn = '2026-12-12';
// 2026-12-20: every model hub and every guide whose part is priced on /motorola-parts-prices/ links to its row or table.
const priceLinksOn = '2026-12-20';
const pricedTopics = ['display-assembly', 'battery', 'charging-port', 'rear-camera', 'front-camera-sensors', 'loudspeaker', 'earpiece-speaker', 'back-cover-rear-housing', 'sim-tray-reader'];
const priceLinked = (route) => /^models\/./.test(route) || (/^guides\/./.test(route) && pricedTopics.some((slug) => route.endsWith(`-${slug}-repair-guide`)));
const lm = (route, date) => [priceLinked(route) ? priceLinksOn : '', date, codeFixRoutes.has(route) ? codeFixOn : '', route === 'models' ? modelIndexOn : '', /^topics\/./.test(route) ? topicListOn : ''].sort().pop();
check(sitemapUrls.length === H - 1, `Sitemap has ${sitemapUrls.length} URLs, expected ${H - 1}`);
check(new Set(sitemapUrls).size === H - 1, 'Sitemap URLs are not unique');
check(!sitemapUrls.some((url) => /\/(?:disclosure|editorial)\//.test(url)), 'Sitemap contains removed detail routes');
check(!sitemapUrls.includes(`${site.origin}/404/`), 'Sitemap contains the 404 route');
for (const guide of allGuides) check(sitemapUrls.includes(`${site.origin}/guides/${guide.slug}/`), `Sitemap is missing ${guide.slug}`);

const llms = await readFile(join(outputDir, 'llms.txt'), 'utf8');
check(llms.startsWith('# Motorola Repair Parts') && llms.includes(`${site.origin}/guides/`) && llms.includes(`${site.origin}/xt-code/`), 'llms.txt is missing or incomplete');
check(sitemapUrls.includes(`${site.origin}/xt-code/`), 'Sitemap is missing /xt-code/');
// The homepage lastmod moved to 2026-11-27 (priceLinksAddedOn) (link to /motorola-parts-prices/); checked in that block.
for (const route of ['sources/']) check(sitemap.includes(`<loc>${site.origin}/${route}</loc><lastmod>${sourcesCheckedOn}</lastmod>`), `Sitemap lastmod for /${route} is not ${sourcesCheckedOn}`);
for (const icon of ['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png']) check(await exists(join(outputDir, icon)), `${icon} is missing`);
const robots = await readFile(join(outputDir, 'robots.txt'), 'utf8');
check(robots.includes('User-agent: *\nAllow: /'), 'robots.txt does not allow crawling');
check(robots.includes(`Sitemap: ${site.origin}/sitemap.xml`), 'robots.txt has the wrong sitemap URL');
check((await readFile(join(outputDir, 'CNAME'), 'utf8')).trim() === 'motorolarepairparts.com', 'CNAME is incorrect');
check(await exists(join(outputDir, '.nojekyll')), '.nojekyll is missing');
check(await exists(join(projectRoot, '.github', 'workflows', 'pages.yml')), 'GitHub Pages workflow is missing');

const hosting = JSON.parse(await readFile(join(projectRoot, '.openai', 'hosting.json'), 'utf8'));
check(hosting.d1 === null && hosting.r2 === null && Object.keys(hosting).length === 2, 'Sites hosting configuration contains a project or resource binding');

const publicOg = await readFile(join(projectRoot, 'public', 'og.png'));
const builtOg = await readFile(join(outputDir, 'og.png'));
const publicDimensions = pngDimensions(publicOg);
const builtDimensions = pngDimensions(builtOg);
check(publicDimensions?.width === 1200 && publicDimensions?.height === 630, `public/og.png is ${publicDimensions?.width}x${publicDimensions?.height}, expected 1200x630`);
check(builtDimensions?.width === 1200 && builtDimensions?.height === 630, `dist-static/og.png is ${builtDimensions?.width}x${builtDimensions?.height}, expected 1200x630`);
const publicHash = createHash('sha256').update(publicOg).digest('hex').toUpperCase();
const builtHash = createHash('sha256').update(builtOg).digest('hex').toUpperCase();
check(publicHash === builtHash, 'Built social card differs from public source asset');
check(publicOg.length <= 200000, `public/og.png is ${publicOg.length} bytes, budget is 200000`);

// Motorola-published facts (2026-11-13): models with specs need a dated official specifications and hardware source,
// and every guide and hub for them must show the full table, the dated source note and, on guides, the marked rows.
const specTopicKeys = { 'display-assembly': ['display', 'fingerprint'], battery: ['battery', 'charging'], 'back-cover-rear-housing': ['back', 'ip', 'rear'], 'rear-camera': ['rear'], 'front-camera-sensors': ['front', 'fingerprint'], 'charging-port': ['port', 'charging', 'mics'], 'earpiece-speaker': ['audio'], loudspeaker: ['audio', 'port'], 'microphone-audio-flex': ['mics'], 'vibration-motor': ['haptics'], 'sim-tray-reader': ['sim'], 'power-volume-buttons': ['fingerprint'], 'fingerprint-sensor': ['fingerprint', 'display'], 'camera-lens-cover': ['rear'], 'display-adhesive-seal': ['ip', 'display'] };
// 2026-11-17: ten records (2024, 2025 and 2026 US Moto G). specsOn dates the facts apart from the catalog check, specsUrl
// names the specifications page when supportUrl is another page, and the hardware page is optional where none was found.
// 2026-11-19: the three hero cards on every guide are links: XT code to /xt-code/#lookup, year to the model hub,
// diagnostic area to the topic hub, each with a visible cue. Dates are unchanged (navigation, not content), but every
// guide's sitemap lastmod is at least guideMetaLinksOn. No other page type carries the cards.
const guideMetaLinksOn = '2026-11-19';
{
  const lastmods = new Map([...sitemap.matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g)].map((match) => [match[1], match[2]]));
  for (const guide of allGuides) {
    const html = await readFile(join(outputDir, 'guides', guide.slug, 'index.html'), 'utf8');
    const block = html.match(/<div class="article-meta" data-meta-links>([\s\S]*?)<\/div>/);
    const links = block ? [...block[1].matchAll(/<a href="([^"]+)"><strong>([^<]+)<\/strong><span>([^<]+)<\/span><em class="meta-cue">[^<]+<b aria-hidden="true">&nearr;<\/b><\/em><\/a>/g)] : [];
    const expected = [['/xt-code/#lookup', guide.model.xtCode, 'model identifier'], [`/models/${guide.model.slug}/`, String(guide.model.year), 'catalog generation'], [`/topics/${guide.topic.slug}/`, guide.topic.supportArea, 'diagnostic area']];
    check(links.length === 3 && expected.every(([href, value, label], index) => links[index][1] === href && links[index][2] === value.replace(/&/g, '&amp;') && links[index][3] === label), `${guide.slug}: hero cards are not the three expected links`);
    check((html.match(/class="article-meta"/g) || []).length === 1, `${guide.slug}: expected one hero card row`);
    check((lastmods.get(`${site.origin}/guides/${guide.slug}/`) || '') >= guideMetaLinksOn, `${guide.slug}: lastmod is older than ${guideMetaLinksOn}`);
  }
  const xt = await readFile(join(outputDir, 'xt-code', 'index.html'), 'utf8');
  check(xt.includes('id="lookup"'), 'xt-code: #lookup anchor missing for the guide hero cards');
}
const specModels = models.filter((model) => model.specs);
// 2026-11-21: the ten US Moto G records must keep their facts; the four Edge records (XT2601, XT2507, XT2401-2,
// XT2307-1) carry them as a set. Written so the scripts commit also builds on the previous data commit.
const motoGSpecCodes = ['XT2515', 'XT2513', 'XT2517-1/2/3', 'XT2415', 'XT2413', 'XT2419', 'XT2613', 'XT2615', 'XT2617', 'XT2619'];
const edgeSpecCodes = ['XT2601', 'XT2507', 'XT2401-2', 'XT2307-1'];
const edgeWithSpecs = specModels.filter((model) => edgeSpecCodes.includes(model.xtCode));
check(motoGSpecCodes.every((code) => specModels.some((model) => model.xtCode === code)), 'A US Moto G record lost its Motorola-published facts');
check(edgeWithSpecs.length === 0 || edgeWithSpecs.length === edgeSpecCodes.length, `Expected all four Edge records with Motorola-published facts, found ${edgeWithSpecs.length}`);
// 2026-11-28: the Moto G24 (XT2323) and Moto E13 (XT2345) carry facts as a set, from Motorola US specifications pages in
// French text (labelled so) and English hardware pages. The E13 fingerprint row must say no reader is listed.
const extraSpecCodes = [g24Code, 'XT2345'];
const extraWithSpecs = specModels.filter((model) => extraSpecCodes.includes(model.xtCode));
check(extraWithSpecs.length === 0 || extraWithSpecs.length === extraSpecCodes.length, `Expected the Moto G24 and Moto E13 records with Motorola-published facts as a set, found ${extraWithSpecs.length}`);
check(extraWithSpecs.every((model) => /\(French text\)$/.test(model.specsLabel || '') && model.hardwareUrl && model.specs.length === 13), 'Moto G24 or Moto E13 facts lack the French text label, the hardware page or a row');
check(extraWithSpecs.every((model) => model.xtCode !== 'XT2345' || /^None listed/.test(model.specs.find((row) => row.key === 'fingerprint')?.value || '')), 'Moto E13 fingerprint row must say that no reader is listed');
// 2026-12-02: the Moto G86 / G86 Power 5G (XT2527), Moto G75 5G (XT2437) and Moto G35 5G (XT2433) carry facts as a set,
// from English Motorola US specifications and hardware pages. XT2527 covers two phones: its second specifications page
// (specsExtra) must appear on its hub and every guide, and its charging row must cite both pages.
const g86SetCodes = ['XT2527', 'XT2437', 'XT2433'];
const g86SetWithSpecs = specModels.filter((model) => g86SetCodes.includes(model.xtCode));
check(g86SetWithSpecs.length === 0 || g86SetWithSpecs.length === g86SetCodes.length, `Expected the Moto G86, G75 and G35 records with Motorola-published facts as a set, found ${g86SetWithSpecs.length}`);
check(g86SetWithSpecs.every((model) => model.hardwareUrl && !/French/.test(model.specsLabel || '') && model.specs.length >= 12), 'Moto G86, G75 or G35 facts lack the hardware page or a row');
for (const model of specModels.filter((item) => item.specsExtra)) {
  check(model.specsExtra.every((source) => new URL(source.url).hostname === 'en-us.support.motorola.com' && /^Motorola specifications, /.test(source.label)), `${model.slug}: specsExtra needs labelled Motorola US specifications pages`);
  const pages = [join(outputDir, 'models', model.slug, 'index.html'), ...allGuides.filter((guide) => guide.model.slug === model.slug).map((guide) => join(outputDir, 'guides', guide.slug, 'index.html'))];
  for (const page of pages) {
    const html = await readFile(page, 'utf8');
    check(model.specsExtra.every((source) => html.includes(`href="${source.url}"`)), `${page}: missing the second Motorola specifications page`);
  }
  const record = chargingSpecs.find((row) => row.xtCode === model.xtCode);
  check(!record || model.specsExtra.every((source) => record.sources.some((item) => item.url === source.url)), `chargingSpecs: ${model.xtCode} row must cite every specifications page`);
}
for (const guide of allGuides) {
  const html = await readFile(join(outputDir, 'guides', guide.slug, 'index.html'), 'utf8');
  const due = guide.topic.slug === 'fingerprint-sensor' && /^None listed/.test(guide.model.specs?.find((row) => row.key === 'fingerprint')?.value || '');
  check(html.includes('data-no-reader') === due, `${guide.slug}: no-reader note ${due ? 'missing' : 'not expected'}`);
}
check(specModels.length === motoGSpecCodes.length + edgeWithSpecs.length + extraWithSpecs.length + g86SetWithSpecs.length, `Unexpected model records with Motorola-published facts: ${specModels.length}`);
const specsDateOf = (model) => model.specsOn || model.checkedOn;
const specsUrlOf = (model) => model.specsUrl || model.supportUrl;
const latest = (...dates) => dates.filter(Boolean).sort().pop();
// 2026-11-21: a guide whose topic keys match none of the model's rows shows no 'Rows marked' lead and carries the correction date.
const specLeadFixed = (model, topicSlug) => Boolean(model.specs) && (specTopicKeys[topicSlug] || []).filter((key) => key !== 'haptics').length > 0 && !(specTopicKeys[topicSlug] || []).some((key) => model.specs.some((row) => row.key === key));
const guideDate = (model, topicSlug) => latest(pricedTopics.includes(topicSlug) ? priceLinksOn : '', codeTouch(model), specLeadFixed(model, topicSlug) ? '2026-11-21' : '', topicSlug === 'charging-port' ? chargingSpecsOn : '', topicSlug === 'vibration-motor' ? vibrationChecksOn : '', ['camera-lens-cover', 'rear-camera'].includes(topicSlug) ? lensChecksOn : '', model.partPhotos?.some((photo) => photo.topic === topicSlug) ? model.photosCheckedOn : '', specsDateOf(model), model.catalogListings ? model.checkedOn : '');
const escText = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
// 2026-12-03: every model hub opens with a compact list of its 15 guides under the hero (each with the dated catalog
// listing count for that part, or 'none listed'), shows no tall guide cards, and ends with the other records of the same
// family; every hub carries the hubNavOn lastmod. Negative test: a wrong count or a missing sibling fails.
const hubNavOn = '2026-12-03';
for (const model of models) {
  const hub = await readFile(join(outputDir, 'models', model.slug, 'index.html'), 'utf8');
  const nav = captures(hub, /<section class="content-section hub-guides" id="repair-guides"[^>]*>([\s\S]*?)<\/section>/g)[0] || '';
  const guides = allGuides.filter((guide) => guide.model.slug === model.slug);
  check((nav.match(/<li data-hub-guide>/g) || []).length === topics.length, `${model.slug}: hub guide list needs ${topics.length} items`);
  for (const guide of guides) {
    const count = (model.catalogListings || []).filter((item) => item.topic === guide.topic.slug).length;
    const label = model.catalogListings ? `<small class="guide-link-count${count ? '' : ' is-none'}">${count ? `${count} listed` : 'none listed'}</small>` : '';
    check(nav.includes(`<a href="/guides/${guide.slug}/"><span class="guide-link-name">${escText(guide.topic.name)}</span>${label}</a>`), `${guide.slug}: hub guide list item or count wrong`);
  }
  check(!model.catalogListings || nav.includes(`listed for each part on ${model.checkedOn}`), `${model.slug}: hub guide list lacks its catalog date`);
  check(hub.indexOf('id="repair-guides"') > hub.indexOf('class="page-hero"') && hub.indexOf('id="repair-guides"') < Math.min(...['id="model-numbers"', 'spec-section', 'id="catalog-listings"'].map((mark) => (hub.includes(mark) ? hub.indexOf(mark) : Infinity))), `${model.slug}: hub guide list is not directly under the hero`);
  check(!hub.includes('class="library-card"') && !hub.includes('class="library-grid"'), `${model.slug}: hub still shows tall guide cards`);
  const siblings = models.filter((other) => other.family === model.family && other.slug !== model.slug);
  const family = captures(hub, /<section class="content-section hub-family" id="family-records"[^>]*>([\s\S]*?)<\/section>/g)[0] || '';
  check((family.match(/<li data-hub-sibling>/g) || []).length === siblings.length && siblings.every((other) => family.includes(`href="/models/${other.slug}/"`)) && !family.includes(`href="/models/${model.slug}/"`) && family.includes('href="/models/"'), `${model.slug}: family section must link its ${siblings.length} sibling records and /models/`);
  check(sitemap.includes(`<loc>${site.origin}/models/${model.slug}/</loc><lastmod>${latest(priceLinksOn, hubNavOn, model.checkedOn, specsDateOf(model), codeTouch(model))}</lastmod>`), `${model.slug}: hub lastmod is not ${hubNavOn}`);
}
for (const model of specModels) {
  check(specsUrlOf(model) !== sources.motorolaSupport && new URL(specsUrlOf(model)).hostname === 'en-us.support.motorola.com' && /specifications/i.test(model.specsLabel || model.supportLabel || '') && (!model.hardwareUrl || (new URL(model.hardwareUrl).hostname === 'en-us.support.motorola.com' && model.hardwareLabel)), `${model.slug}: specs need a Motorola US specifications page and, if given, a labelled hardware page`);
  check(/^\d{4}-\d{2}-\d{2}$/.test(specsDateOf(model) || ''), `${model.slug}: specs need a check date`);
  check(new Set(model.specs.map((row) => row.key)).size === model.specs.length && model.specs.every((row) => row.label && row.value && !/[–—]/.test(row.value)), `${model.slug}: spec rows need unique keys, labels and values without dashes`);
  const hub = await readFile(join(outputDir, 'models', model.slug, 'index.html'), 'utf8');
  check(model.specs.every((row) => hub.includes(`<th scope="row">${escText(row.label)}</th><td>${escText(row.value)}</td>`)), `${model.slug}: hub is missing a Motorola-published fact`);
  check(hub.includes(`href="${specsUrlOf(model)}">specifications</a>`) && (!model.hardwareUrl || hub.includes(model.hardwareUrl)) && hub.includes(`opened ${specsDateOf(model)}`) && !hub.includes('spec-flag'), `${model.slug}: hub spec table lacks its dated sources or marks rows`);
  const hubDate = latest(codeTouch(model), model.partPhotos?.length ? model.photosCheckedOn : '', specsDateOf(model), model.catalogListings ? model.checkedOn : '', hubNavOn, priceLinksOn);
  check(sitemap.includes(`<loc>${site.origin}/models/${model.slug}/</loc><lastmod>${hubDate}</lastmod>`), `${model.slug}: hub lastmod is not ${hubDate}`);
  for (const guide of allGuides.filter((item) => item.model.slug === model.slug)) {
    const html = await readFile(join(outputDir, 'guides', guide.slug, 'index.html'), 'utf8');
    const rows = captures(html, /<tr(?: class="is-relevant")?><th scope="row">/g);
    const marked = (html.match(/<tr class="is-relevant">/g) || []).length;
    const expected = (specTopicKeys[guide.topic.slug] || []).filter((key) => model.specs.some((row) => row.key === key));
    check(rows.length === model.specs.length, `${guide.slug}: spec table has ${rows.length} rows, expected ${model.specs.length}`);
    check(marked === expected.length, `${guide.slug}: ${marked} rows marked for this repair, expected ${expected.length}`);
    check(html.includes('Rows marked for this repair come first.') === (expected.length > 0), `${guide.slug}: the 'Rows marked' lead does not match the ${expected.length} marked rows`);
    const modified = guideDate(model, guide.topic.slug);
    const review = latest(model.checkedOn || site.verifiedOn, specsDateOf(model));
    check(html.includes(`href="${specsUrlOf(model)}"`) && (!model.hardwareUrl || html.includes(model.hardwareUrl)) && html.includes(`Source review ${review}`) && html.includes(`"dateModified":"${modified}"`), `${guide.slug}: missing Motorola source, ${review} review date or ${modified} dateModified`);
    check(sitemap.includes(`<loc>${site.origin}/guides/${guide.slug}/</loc><lastmod>${latest(modified, guideMetaLinksOn)}</lastmod>`), `${guide.slug}: lastmod is not ${latest(modified, guideMetaLinksOn)}`);
  }
}


// 2026-11-18: dated catalog listings. Each record with catalogListings has a catalog date and note; every listing has a
// title, an item number and a known topic (or 'other'); each guide shows its own titles, or the dated "no listing" line;
// the hub shows one row per guide with the right count, the listings not covered by a guide, and the note once.
const catalogModels = models.filter((model) => model.catalogListings);
// 2026-11-22: the four Edge records (XT2601, XT2507, XT2401-2, XT2307-1) carry catalog listings as a set (all or none).
const catalogBase = ['XT2415', 'XT2413', 'XT2419'];
const catalogEdge = ['XT2601', 'XT2507', 'XT2401-2', 'XT2307-1'];
const catalogEdgeCount = catalogEdge.filter((code) => catalogModels.some((model) => model.xtCode === code)).length;
// 2026-11-25: the four 2026 US Moto G records (XT2613, XT2615, XT2617, XT2619) also carry catalog listings as a set.
const catalog2026 = ['XT2613', 'XT2615', 'XT2617', 'XT2619'];
const catalog2026Count = catalog2026.filter((code) => catalogModels.some((model) => model.xtCode === code)).length;
// 2026-11-29: the remaining 13 records were rechecked, so every model record now carries dated catalog listings and no
// guide or hub shows the original 2026-09-12 catalog date.
const catalogAllOn = '2026-11-29';
const catalogAll = ['XT2515', 'XT2513', 'XT2517-1/2/3', 'XT2527', 'XT2437', 'XT2433', g24Code, 'XT2345', 'XT2159', 'XT2155', 'XT2143', 'XT2113', 'XT1929'];
const catalogAllCount = catalogAll.filter((code) => catalogModels.some((model) => model.xtCode === code)).length;
// Before the 2026-11-29 data lands the 13 records have none (all or none, as for the earlier sets).
check(catalogBase.every((code) => catalogModels.some((model) => model.xtCode === code)) && catalogEdgeCount === catalogEdge.length && catalog2026Count === catalog2026.length && (catalogAllCount === 0 || (catalogModels.length === models.length && catalogAll.every((code) => models.find((model) => model.xtCode === code)?.checkedOn === catalogAllOn))), `Expected catalog listings on every record or none of ${catalogAll.join(', ')} (dated ${catalogAllOn}), found ${catalogModels.map((model) => model.xtCode).join(', ')}`);
if (catalogAllCount) for (const guide of allGuides) {
  const html = await readFile(join(outputDir, 'guides', guide.slug, 'index.html'), 'utf8');
  check(!html.includes(`catalog checked ${site.verifiedOn}`) && !html.includes(`Catalog check ${site.verifiedOn}`), `${guide.slug}: still shows the ${site.verifiedOn} catalog date`);
}
for (const model of catalogModels) {
  check(/^\d{4}-\d{2}-\d{2}$/.test(model.checkedOn || '') && model.checkedOn !== site.verifiedOn && model.catalogNote && !/[\u2013\u2014]/.test(model.catalogNote), `${model.slug}: catalog listings need a new checkedOn date and a note without dashes`);
  check(model.catalogListings.length > 0 && model.catalogListings.every((item) => item.title && /^\d{6,12}$/.test(item.item) && !/[\u2013\u2014]/.test(item.title) && (item.topic === 'other' || topics.some((topic) => topic.slug === item.topic))) && new Set(model.catalogListings.map((item) => item.item)).size === model.catalogListings.length, `${model.slug}: catalog listings need unique item numbers, titles and known topics`);
  const hub = await readFile(join(outputDir, 'models', model.slug, 'index.html'), 'utf8');
  const hubRows = captures(hub, /<table class="xt-table facts-table catalog-table">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/g)[0] || '';
  check((hubRows.match(/<tr>/g) || []).length === topics.length && hub.includes('id="catalog-listings"') && hub.includes(`listed on ${model.checkedOn}`) && (hub.match(/class="catalog-note"/g) || []).length === 1, `${model.slug}: hub catalog table needs ${topics.length} rows, its date and one note`);
  for (const item of model.catalogListings.filter((entry) => entry.topic === 'other')) check(hub.includes(`<span>${escText(item.title)}</span><small>Item ${item.item}`), `${model.slug}: hub is missing the uncovered listing ${item.item}`);
  check(hub.includes(`Live model-relevant catalog checked ${model.checkedOn}`) || !hub.includes('Live model-relevant catalog checked'), `${model.slug}: hub shows an old catalog date`);
  for (const guide of allGuides.filter((entry) => entry.model.slug === model.slug)) {
    const html = await readFile(join(outputDir, 'guides', guide.slug, 'index.html'), 'utf8');
    const items = model.catalogListings.filter((item) => item.topic === guide.topic.slug);
    const row = hubRows.split('</tr>').find((part) => part.includes(`/guides/${guide.slug}/`)) || '';
    check(row.includes(`<td>${items.length || 'None'}</td>`), `${guide.slug}: hub count is not ${items.length}`);
    check(html.includes(`data-catalog-check="${items.length}"`) && html.includes(`Catalog check ${model.checkedOn}`) && html.includes(`Live model-relevant catalog checked ${model.checkedOn}`) && items.every((item) => html.includes(`<span>${escText(item.title)}</span><small>Item ${item.item}`)) && (html.match(/<li><span>[^<]*<\/span><small>Item /g) || []).length === items.length, `${guide.slug}: catalog check block does not match its ${items.length} listings dated ${model.checkedOn}`);
  }
}

// 2026-11-14: listing photos. Each photo file exists in public/ and the build, is WebP 800 x 600 and at most 60 KB;
// the guide for its topic shows it once with width, height, alt, lazy loading and a dated caption, and its Article JSON-LD
// names it as image; the hub shows every photo linked to its guide; no other page references /assets/parts/; no hotlinks.
const webpSize = (buffer) => {
  const tag = buffer.toString('ascii', 12, 16);
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') return null;
  if (tag === 'VP8 ') return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
  if (tag === 'VP8L') { const b = buffer.readUInt32LE(21); return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 }; }
  if (tag === 'VP8X') return { width: 1 + buffer.readUIntLE(24, 3), height: 1 + buffer.readUIntLE(27, 3) };
  return null;
};
const photoModels = models.filter((model) => model.partPhotos?.length);
const expectedPhotoSrcs = new Set();
for (const model of photoModels) {
  check(/^\d{4}-\d{2}-\d{2}$/.test(model.photosCheckedOn || ''), `${model.slug}: partPhotos need photosCheckedOn`);
  check(new Set(model.partPhotos.map((photo) => photo.topic)).size === model.partPhotos.length, `${model.slug}: one photo per topic`);
  const hub = await readFile(join(outputDir, 'models', model.slug, 'index.html'), 'utf8');
  for (const photo of model.partPhotos) {
    const src = `/assets/parts/${model.slug}-${photo.topic}.webp`;
    expectedPhotoSrcs.add(src);
    const guide = allGuides.find((item) => item.model.slug === model.slug && item.topic.slug === photo.topic);
    check(Boolean(guide), `${model.slug}: photo topic ${photo.topic} has no guide`);
    check(photo.title && photo.item && photo.alt && photo.alt.length >= 20 && ![photo.title, photo.alt].some((text) => /[\u2013\u2014]/.test(text)), `${model.slug}/${photo.topic}: photo needs title, item and alt without dashes`);
    for (const base of [join(projectRoot, 'public'), outputDir]) {
      const file = join(base, ...src.split('/').filter(Boolean));
      if (!(await exists(file))) { failures.push(`${src}: missing under ${relative(projectRoot, base)}`); continue; }
      const buffer = await readFile(file);
      const size = webpSize(buffer);
      check(size?.width === 800 && size?.height === 600, `${src}: expected an 800 x 600 WebP`);
      check(buffer.length <= 60 * 1024, `${src}: ${buffer.length} bytes, budget is 60 KB`);
    }
    if (!guide) continue;
    const html = await readFile(join(outputDir, 'guides', guide.slug, 'index.html'), 'utf8');
    const tag = `<img src="${src}" width="800" height="600" alt="${escText(photo.alt)}" loading="lazy" decoding="async">`;
    check((html.match(new RegExp(src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length === 2 && html.includes(tag), `${guide.slug}: photo should appear once (plus JSON-LD image) with size, alt and lazy loading`);
    check(html.includes(`(item ${escText(photo.item)}), in the Parts4Cells ${escText(model.name)} category, checked ${model.photosCheckedOn}.`), `${guide.slug}: photo caption lacks item, category or date`);
    check(html.includes(`"image":"${site.origin}${src}"`), `${guide.slug}: Article JSON-LD does not name the photo`);
    check(hub.includes(`<a class="photo-card" href="/guides/${guide.slug}/"><figure class="part-photo"><img src="${src}"`), `${model.slug}: hub photo card for ${photo.topic} missing or not linked to its guide`);
  }
}
for (const file of htmlFiles) {
  const html = await readFile(file, 'utf8');
  for (const src of captures(html, /<img src="([^"]+)"/g)) check(expectedPhotoSrcs.has(src), `${relative(outputDir, file)}: unexpected image ${src}`);
  check(!/<img[^>]+src="https?:/.test(html), `${relative(outputDir, file)}: hotlinked image`);
  const isPhotoRoute = photoModels.some((model) => file.includes(`${sep}models${sep}${model.slug}${sep}`) || model.partPhotos.some((photo) => file.includes(`${sep}guides${sep}${model.slug}-${photo.topic}-repair-guide${sep}`)));
  // 2026-12-09 identity redesign: the home page shows the Moto G Power 2025 part strip (same captioned Parts4Cells photos).
  const isHome = relative(outputDir, file) === 'index.html';
  if (!isPhotoRoute && !isHome) check(!html.includes('/assets/parts/'), `${relative(outputDir, file)}: references a listing photo it should not`);
}

// 2026-11-16: charging specs table on the charging port hub. One row per chargingSpecs record, each tied to a model record,
// with Motorola US support sources and a dated "Opened" note; the hub title, eyebrow, CollectionPage dateModified and
// lastmod carry chargingSpecsOn; every charging port guide links to the table and carries the same lastmod and
// dateModified; no other topic hub shows the table.
{
  const hub = await readFile(join(outputDir, 'topics', 'charging-port', 'index.html'), 'utf8');
  const rows = hub.split('<tr data-charging-row>').slice(1);
  check(rows.length === chargingSpecs.length && chargingSpecs.length >= 10, `charging-port: expected ${chargingSpecs.length} charging rows, found ${rows.length}`);
  // 2026-11-23: the four Edge records are in the table as a set (all or none), and every record that also carries Motorola
  // facts agrees with them on the wired wattage (a row may be opened later than the facts only when they still agree).
  const edgeCodes = ['XT2601', 'XT2507', 'XT2401-2', 'XT2307-1'];
  const edgeIn = edgeCodes.filter((code) => chargingSpecs.some((row) => row.xtCode === code));
  check(edgeIn.length === 0 || edgeIn.length === edgeCodes.length, `chargingSpecs: Edge records must be added as a set, found ${edgeIn.join(', ')}`);
  check(hub.includes('<h2>Charging specs by model</h2>') && !/Moto G models? in the/.test(hub), 'charging-port: heading or intro still limited to Moto G');
  check(new Set(chargingSpecs.map((row) => row.xtCode)).size === chargingSpecs.length, 'chargingSpecs: duplicate XT code');
  // 2026-11-28: the intro counts every family in the table (no 'US Moto G' limit), and the Moto G24 and Moto E13 rows come
  // as a set with their low wired rates named in the bench notes.
  const extraIn = [g24Code, 'XT2345'].filter((code) => chargingSpecs.some((row) => row.xtCode === code));
  check(extraIn.length === 0 || extraIn.length === 2, `chargingSpecs: Moto G24 and Moto E13 rows must be added as a set, found ${extraIn.join(', ')}`);
  check(!hub.includes('US Moto G models'), 'charging-port: intro still says US Moto G models');
  if (extraIn.length) check(hub.includes('1 Moto E model') && hub.includes('10W on the Moto E13') && hub.includes('15W on the Moto G24') && hub.includes('from 10W to 125W'), 'charging-port: intro or bench notes miss the Moto E13 and Moto G24 rows');
  chargingSpecs.forEach((record, index) => {
    const model = models.find((item) => item.xtCode === record.xtCode);
    check(Boolean(model), `chargingSpecs: ${record.xtCode} has no model record`);
    check(['port', 'wired', 'wireless', 'jack', 'water'].every((key) => record[key] && !/[–—]/.test(record[key])), `chargingSpecs: ${record.xtCode} needs every value, without dashes`);
    check(/^\d{4}-\d{2}-\d{2}$/.test(record.checkedOn) && record.checkedOn <= chargingSpecsOn && record.sources?.length && record.sources.every((source) => new URL(source.url).hostname === 'en-us.support.motorola.com' && source.label), `chargingSpecs: ${record.xtCode} needs a date and Motorola US support sources`);
    const row = rows[index] || '';
    check(model && row.includes(`${escText(model.shortName)}</a><small>${escText(model.xtCode)}</small>`) && ['port', 'wired', 'wireless', 'jack', 'water'].every((key) => row.includes(`<td>${escText(record[key])}</td>`)) && record.sources.every((source) => row.includes(source.url)) && row.includes(`Opened ${record.checkedOn}`), `charging-port: row ${record.xtCode} does not match its record`);
    if (model?.specs) {
      const charging = model.specs.find((spec) => spec.key === 'charging')?.value || '';
      const wired = (record.wired.match(/^\d+W/) || [''])[0];
      const agrees = Boolean(wired) && charging.replace(/ W\b/g, 'W').includes(wired);
      check(record.sources.some((source) => source.url.split('/~/')[0] === specsUrlOf(model).split('/~/')[0]) && (record.checkedOn <= specsDateOf(model) || agrees), `chargingSpecs: ${record.xtCode} should cite the model's specifications page, opened no later than its facts unless the wired rate agrees`);
      check(agrees, `chargingSpecs: ${record.xtCode} wired rate ${wired} does not appear in the model's charging fact`);
    }
  });
  check(hub.includes('id="charging-specs"') && hub.includes(`Charging specs updated ${chargingSpecsOn}`) && hub.includes(`"dateModified":"${chargingSpecsOn}"`) && hub.includes('<title>Motorola charging port specs and repair guides by model</title>'), 'charging-port: hub lacks the table anchor, dated eyebrow, CollectionPage date or title');
  check(sitemap.includes(`<loc>${site.origin}/topics/charging-port/</loc><lastmod>${lm('topics/charging-port', chargingSpecsOn)}</lastmod>`), 'charging-port: hub lastmod is not the charging specs date');
  for (const guide of allGuides.filter((item) => item.topic.slug === 'charging-port')) {
    const html = await readFile(join(outputDir, 'guides', guide.slug, 'index.html'), 'utf8');
    const due = guide.model.specs || guide.model.catalogListings ? guideDate(guide.model, 'charging-port') : chargingSpecsOn;
    check(html.includes('<p data-charging-link>') && html.includes('href="/topics/charging-port/#charging-specs"') && html.includes(`"dateModified":"${due}"`), `${guide.slug}: missing charging specs link or dateModified`);
    check(sitemap.includes(`<loc>${site.origin}/guides/${guide.slug}/</loc><lastmod>${latest(due, guideMetaLinksOn)}</lastmod>`), `${guide.slug}: lastmod is not ${latest(due, guideMetaLinksOn)}`);
  }
  for (const topic of topics.filter((item) => item.slug !== 'charging-port')) {
    const html = await readFile(join(outputDir, 'topics', topic.slug, 'index.html'), 'utf8');
    check(!html.includes('data-charging-row'), `${topic.slug}: shows the charging table`);
  }
}

// 2026-11-24: Motorola vibration checks on the vibration motor hub. Each model check is tied to a model record and cites
// help.motorola.com pages opened on vibrationChecksOn; the hub shows one row per record, the five steps, the dated
// troubleshooter source and the bench-reading label; guides for those records show the model's checks and sources;
// every other vibration motor guide links to the hub section; no other page carries them; lastmod and dateModified.
{
  const hub = await readFile(join(outputDir, 'topics', 'vibration-motor', 'index.html'), 'utf8');
  const rows = hub.split('<tr data-vibration-row>').slice(1);
  check(/^\d{4}-\d{2}-\d{2}$/.test(vibrationChecksOn) && new URL(vibrationSources.troubleshooter.url).hostname === 'en-us.support.motorola.com', 'vibration: needs a check date and a Motorola US troubleshooter source');
  check(rows.length === vibrationModelChecks.length && vibrationModelChecks.length >= 1 && new Set(vibrationModelChecks.map((row) => row.xtCode)).size === vibrationModelChecks.length, `vibration: expected ${vibrationModelChecks.length} unique hub rows, found ${rows.length}`);
  check(hub.includes('id="vibration-checks"') && (hub.match(/<li><span>\d<\/span>/g) || []).length === 5 && hub.includes(vibrationSources.troubleshooter.url) && hub.includes(`all opened ${vibrationChecksOn}`) && hub.includes('Our bench reading, not a Motorola statement') && hub.includes(`"dateModified":"${vibrationChecksOn}"`) && hub.includes(`Motorola checks added ${vibrationChecksOn}`) && hub.includes('href="#vibration-checks"'), 'vibration: hub lacks the section, its steps, dated sources, label or dateModified');
  check(sitemap.includes(`<loc>${site.origin}/topics/vibration-motor/</loc><lastmod>${lm('topics/vibration-motor', vibrationChecksOn)}</lastmod>`), 'vibration: hub lastmod is not the checks date');
  vibrationModelChecks.forEach((record, index) => {
    const model = models.find((item) => item.xtCode === record.xtCode);
    check(Boolean(model), `vibration: ${record.xtCode} has no model record`);
    check(record.sources.length >= 2 && record.sources.every((source) => new URL(source.url).hostname === 'help.motorola.com' && source.label.startsWith('Motorola help, ')) && ['helpName', 'software', 'master', 'perType'].every((key) => record[key] && !/[–—]/.test(record[key])), `vibration: ${record.xtCode} needs help.motorola.com sources and every value, without dashes`);
    check(Boolean(model) && rows[index]?.includes(`${escText(model.shortName)}</a><small>${escText(model.xtCode)}</small>`) && record.sources.every((source) => rows[index].includes(source.url)) && rows[index].includes(`<td>${escText(record.master)}</td>`), `vibration: hub row ${index + 1} does not match ${record.xtCode}`);
  });
  for (const guide of allGuides) {
    const html = await readFile(join(outputDir, 'guides', guide.slug, 'index.html'), 'utf8');
    const record = vibrationModelChecks.find((item) => item.xtCode === guide.model.xtCode);
    if (guide.topic.slug !== 'vibration-motor') {
      check(!html.includes('data-vibration-checks') && !html.includes('data-vibration-link'), `${guide.slug}: carries vibration checks outside the vibration topic`);
      continue;
    }
    const due = guide.model.specs || guide.model.catalogListings ? guideDate(guide.model, 'vibration-motor') : vibrationChecksOn;
    check((html.match(/data-vibration-link/g) || []).length === 1 && html.includes('href="/topics/vibration-motor/#vibration-checks"') && html.includes(`"dateModified":"${due}"`) && sitemap.includes(`<loc>${site.origin}/guides/${guide.slug}/</loc><lastmod>${due}</lastmod>`), `${guide.slug}: missing vibration checks link, dateModified or lastmod ${due}`);
    check(html.includes('data-vibration-checks') === Boolean(record) && (!record || record.sources.every((source) => (html.split(source.url).length - 1) >= 3) && html.includes(`opened ${vibrationChecksOn}`)), `${guide.slug}: model vibration checks or their sources do not match the record`);
  }
  for (const topic of topics.filter((item) => item.slug !== 'vibration-motor')) {
    const html = await readFile(join(outputDir, 'topics', topic.slug, 'index.html'), 'utf8');
    check(!html.includes('data-vibration-row') && !html.includes('id="vibration-checks"'), `${topic.slug}: shows the vibration checks`);
  }
  check(llms.includes('#vibration-checks'), 'llms.txt: no vibration checks line');
}

// 2026-12-10: Motorola's camera checks on the camera lens cover hub (#lens-checks). Each model check is tied to a model
// record and cites its help.motorola.com Camera issues page opened on lensChecksOn; the hub shows the four steps, one help
// row per record, the bench-reading label and one rear camera row per record with Motorola 'rear' facts (linked to its lens
// cover guide and dated specifications page); lens cover guides for those records show the model's checks; every other lens
// cover guide and every rear camera guide links to the hub section once; no other page carries them; dates and llms.txt.
{
  const hub = await readFile(join(outputDir, 'topics', 'camera-lens-cover', 'index.html'), 'utf8');
  const helpRows = hub.split('<tr data-lens-help-row>').slice(1);
  const rearRows = hub.split('<tr data-lens-row>').slice(1);
  const rearModels = models.filter((model) => model.specs?.some((row) => row.key === 'rear'));
  check(/^\d{4}-\d{2}-\d{2}$/.test(lensChecksOn) && lensModelChecks.length >= 1 && new Set(lensModelChecks.map((row) => row.xtCode)).size === lensModelChecks.length, 'lens: needs a check date and unique model checks');
  check(hub.includes('id="lens-checks"') && hub.includes('id="rear-cameras"') && (hub.split('id="lens-checks"')[1].split('</ol>')[0].match(/<li><span>\d<\/span>/g) || []).length === 4 && hub.includes('Our bench reading, not a Motorola statement') && hub.includes(`opened ${lensChecksOn}.`) && hub.includes(`"dateModified":"${lensChecksOn}"`) && hub.includes(`Motorola checks added ${lensChecksOn}`) && hub.includes('href="#lens-checks"'), 'lens: hub lacks the section, its steps, dated sources, label, dateModified or hero link');
  check(helpRows.length === lensModelChecks.length, `lens: expected ${lensModelChecks.length} help rows, found ${helpRows.length}`);
  check(rearRows.length === rearModels.length && rearModels.length >= 10, `lens: expected ${rearModels.length} rear camera rows, found ${rearRows.length}`);
  check(sitemap.includes(`<loc>${site.origin}/topics/camera-lens-cover/</loc><lastmod>${lm('topics/camera-lens-cover', lensChecksOn)}</lastmod>`), 'lens: hub lastmod is not the checks date');
  for (const model of rearModels) {
    const row = rearRows.find((item) => item.includes(`/guides/${model.slug}-camera-lens-cover-repair-guide/"`));
    const rear = model.specs.find((item) => item.key === 'rear').value;
    check(Boolean(row) && row.includes(`<td>${escText(rear)}</td>`) && row.includes(specsUrlOf(model)) && row.includes(`Opened ${specsDateOf(model)}`), `lens: rear camera row for ${model.xtCode} does not match its Motorola facts`);
  }
  lensModelChecks.forEach((record, index) => {
    const model = models.find((item) => item.xtCode === record.xtCode);
    check(Boolean(model) && new URL(record.source.url).hostname === 'help.motorola.com' && record.source.label.startsWith('Motorola help, Camera issues') && ['helpName', 'software'].every((key) => record[key] && !/[–—]/.test(record[key])), `lens: ${record.xtCode} needs a model record and a help.motorola.com Camera issues source`);
    check(Boolean(model) && helpRows[index]?.includes(`${escText(model.shortName)}</a><small>${escText(model.xtCode)}</small>`) && helpRows[index].includes(record.source.url), `lens: help row ${index + 1} does not match ${record.xtCode}`);
  });
  for (const guide of allGuides) {
    const html = await readFile(join(outputDir, 'guides', guide.slug, 'index.html'), 'utf8');
    const linked = ['camera-lens-cover', 'rear-camera'].includes(guide.topic.slug);
    const record = guide.topic.slug === 'camera-lens-cover' ? lensModelChecks.find((item) => item.xtCode === guide.model.xtCode) : null;
    if (!linked) {
      check(!html.includes('data-lens-checks') && !html.includes('data-lens-link'), `${guide.slug}: carries lens checks outside the camera topics`);
      continue;
    }
    const due = guideDate(guide.model, guide.topic.slug);
    check((html.match(/data-lens-link/g) || []).length === 1 && html.includes('href="/topics/camera-lens-cover/#lens-checks"') && html.includes(`"dateModified":"${due}"`) && sitemap.includes(`<loc>${site.origin}/guides/${guide.slug}/</loc><lastmod>${latest(due, guideMetaLinksOn)}</lastmod>`), `${guide.slug}: missing lens checks link, dateModified or lastmod ${due}`);
    check(html.includes('data-lens-checks') === Boolean(record) && (!record || ((html.split(record.source.url).length - 1) >= 3 && html.includes(`opened ${lensChecksOn}`))), `${guide.slug}: model lens checks or their source do not match the record`);
  }
  for (const topic of topics.filter((item) => item.slug !== 'camera-lens-cover')) {
    const html = await readFile(join(outputDir, 'topics', topic.slug, 'index.html'), 'utf8');
    check(!html.includes('data-lens-row') && !html.includes('id="lens-checks"'), `${topic.slug}: shows the lens checks`);
  }
  check(llms.includes('#lens-checks'), 'llms.txt: no lens checks line');
}

// 2026-11-20: /razr-screens/. Five Razr records with their Motorola specifications page, every Parts4Cells Razr listing
// with a unique item number and only Razr codes, one row per model in both tables, the listing counts the bench notes
// rely on, at most two Parts4Cells links, links to it from four pages and llms.txt, and the page's lastmod.
{
  const razrCodes = ['XT2453', 'XT2451', 'XT2553', 'XT2557', 'XT2551'];
  check(razrModels.length === 5 && razrCodes.every((code) => razrModels.some((model) => model.xtCode === code)), `razr-screens: expected records for ${razrCodes.join(', ')}`);
  check(razrModels.every((model) => /^https:\/\/en-us\.support\.motorola\.com\/app\/answers\/detail\/a_id\/\d+$/.test(model.specsUrl) && model.main && model.external && model.water), 'razr-screens: a record lacks its Motorola specifications page or display facts');
  check(!razrModels.some((model) => models.some((record) => record.xtCode === model.xtCode)), 'razr-screens: a Razr code is also a model record');
  check(new Set(razrListings.map((item) => item.item)).size === razrListings.length && razrListings.length === 16, `razr-screens: expected 16 listings with unique item numbers, found ${razrListings.length}`);
  check(razrListings.every((item) => ['inner', 'outer'].includes(item.screen) && item.xtCodes.length && item.xtCodes.every((code) => razrCodes.includes(code) && item.title.includes(code)) && item.title.includes(item.screen === 'inner' ? 'Inner LCD with Touch + Frame' : 'Outer LCD with Touch')), 'razr-screens: a listing has a wrong screen, code or title');
  check(razrModels.every((model) => razrListings.some((item) => item.screen === 'inner' && item.xtCodes.includes(model.xtCode))), 'razr-screens: a model has no inner listing');
  check(!razrListings.some((item) => item.screen === 'outer' && item.xtCodes.includes('XT2551')), 'razr-screens: bench note says XT2551 has no outer listing');
  const page = await readFile(join(outputDir, 'razr-screens', 'index.html'), 'utf8');
  checkBreadcrumbs(page, 'razr-screens', ['Home', 'Models', 'Razr screens']);
  check((page.match(/<h1[\s>]/g) || []).length === 1, 'razr-screens: expected one H1');
  check((page.match(/data-razr-row=/g) || []).length === 5 && (page.match(/data-razr-listings=/g) || []).length === 5, 'razr-screens: expected 5 rows in each table');
  for (const item of razrListings) check(page.includes(`Item ${item.item}`), `razr-screens: missing item ${item.item}`);
  for (const model of razrModels) check(page.includes(`href="${model.specsUrl}"`), `razr-screens: missing Motorola source for ${model.xtCode}`);
  check((page.match(/href="https:\/\/parts4cells\.com[^"]*"/g) || []).length <= 2 && page.includes(`href="${razrSeriesUrl}"`), 'razr-screens: more than two Parts4Cells links or the Razr series link is missing');
  check(page.includes(`"dateModified":"${razrScreensOn}"`) && sitemap.includes(`<loc>${site.origin}/razr-screens/</loc><lastmod>${razrScreensOn}</lastmod>`), 'razr-screens: dateModified or lastmod is wrong');
  check(!/[–—]/.test(page), 'razr-screens: contains an en or em dash');
  for (const route of ['models', 'parts', 'xt-code', 'topics/display-assembly']) {
    check((await readFile(join(outputDir, route, 'index.html'), 'utf8')).includes('href="/razr-screens/"'), `${route}: missing link to /razr-screens/`);
    // parts and the display assembly hub moved to 2026-11-27 (links to /motorola-parts-prices/); the 2026-12-11 price reread changed only the price page.
    const expected = ['parts', 'topics/display-assembly'].includes(route) ? priceLinksAddedOn : razrScreensOn;
    check(sitemap.includes(`<loc>${site.origin}/${route}/</loc><lastmod>${lm(route, expected)}</lastmod>`), `${route}: lastmod is not ${lm(route, expected)}`);
  }
  check(llms.includes(`${site.origin}/razr-screens/`), 'llms.txt: missing /razr-screens/');
}

// Guide library grouped by model (2026-11-26): one section per model record with its 15 guide links, a jump link per
// record, every guide linked exactly once, no 360-card grid, a page weight budget and the new lastmod.
{
  const library = await readFile(join(outputDir, 'guides', 'index.html'), 'utf8');
  const groupIds = captures(library, /<section class="library-model" id="([^"]+)" data-model-group="\1"/g);
  check(groupIds.length === M && new Set(groupIds).size === M && models.every((model) => groupIds.includes(model.slug)), `guides: expected ${M} model groups, found ${groupIds.length}`);
  check(captures(library, /data-jump="([^"]+)"/g).sort().join() === [...groupIds].sort().join(), 'guides: jump links do not match the model groups');
  check((library.match(/<li data-guide-card /g) || []).length === G, `guides: expected ${G} guide links`);
  for (const guide of allGuides) {
    const section = library.split(`id="${guide.model.slug}" data-model-group=`)[1]?.split('</section>')[0] || '';
    check(section.includes(`href="/guides/${guide.slug}/"`) && library.split(`href="/guides/${guide.slug}/"`).length === 2, `guides: ${guide.slug} missing from its model group or linked twice`);
  }
  check(!library.includes('class="library-card"'), 'guides: the old 360-card grid is back');
  check(Buffer.byteLength(library) < 130000, `guides: page is ${Buffer.byteLength(library)} bytes, budget 130000`);
  check(sitemap.includes(`<loc>${site.origin}/guides/</loc><lastmod>${lm('guides', '2026-11-26')}</lastmod>`), 'guides: lastmod is not the expected date');
}

// Model index (2026-12-01): one compact row per model record linking its hub exactly once, grouped by family in
// families of the data, a filter box with count and empty state, no tall model cards, no stale 'Added' note, a weight
// budget and the new lastmod.
{
  const index = await readFile(join(outputDir, 'models', 'index.html'), 'utf8');
  const rows = captures(index, /<li data-model-row data-search="[^"]*"><a href="\/models\/([^/]+)\/">/g);
  check(rows.length === M && new Set(rows).size === M && models.every((model) => rows.includes(model.slug)), `models: expected ${M} model rows, found ${rows.length}`);
  const families = [...new Set(models.map((model) => model.family))];
  check((index.match(/<section class="model-family" data-model-family /g) || []).length === families.length, `models: expected ${families.length} family groups`);
  for (const model of models) {
    const family = index.split(`id="family-${model.family.toLowerCase().replace(/[^a-z0-9]+/g, '-')}"`)[1]?.split('</section>')[0] || '';
    const row = family.split(`href="/models/${model.slug}/"`)[1]?.split('</li>')[0] || '';
    check(row.includes(`<b class="model-row-code">${escText(model.xtCode)}</b>`) && row.includes(escText(model.shortName)) && row.includes(String(model.year)) && row.includes('Motorola facts') === Boolean(model.specs), `models: ${model.slug} row is missing, in the wrong family or shows the wrong code, year or facts mark`);
  }
  check(index.includes('id="model-search"') && index.includes('id="model-count"') && index.includes('id="model-empty" hidden'), 'models: filter box, count or empty state missing');
  check(!index.includes('class="model-card"') && !index.includes('Added November'), 'models: the old card grid or the dated Added note is back');
  check(index.includes('href="/razr-screens/"') && index.includes('href="/xt-code/"'), 'models: Razr or XT code link missing');
  check(Buffer.byteLength(index) < 20000, `models: page is ${Buffer.byteLength(index)} bytes, budget 20000`);
  check(sitemap.includes(`<loc>${site.origin}/models/</loc><lastmod>${lm('models', modelIndexCompactOn)}</lastmod>`), 'models: lastmod is not the expected date');
}

const manifest = JSON.parse(await readFile(join(outputDir, 'build-manifest.json'), 'utf8'));
check(manifest.publicDeployment === true, 'Build manifest does not record the authorized public deployment');
check(manifest.htmlPages === H && manifest.sitemapUrls === H - 1, 'Build manifest counts are incorrect');

// Motorola parts prices by XT code (2026-11-27): listing data shape, every model record and Razr listing priced, the
// tables and figures built from the data, at most two Parts4Cells links, dates, links in and llms.txt.
{
  const route = 'motorola-parts-prices';
  const screenParts = ['screen', 'screen-frame'];
  check(/^\d{4}-\d{2}-\d{2}$/.test(priceCheckOn), 'prices: priceCheckOn is not a date');
  check(new Set(priceListings.map((listing) => listing.item)).size === priceListings.length, 'prices: item numbers are not unique');
  check(priceListings.every((listing) => /^\d{6,12}$/.test(listing.item) && Number.isFinite(listing.price) && listing.price > 0 && (listing.was === undefined || listing.was > listing.price) && typeof listing.inStock === 'boolean' && listing.records.length && listing.title), 'prices: a listing lacks item, price, stock state, records or title, or its was price is not higher');
  const codes = new Set([...models.map((model) => model.xtCode), 'RAZR']);
  check(priceListings.every((listing) => listing.records.every((code) => codes.has(code))), 'prices: a listing names an unknown record');
  check(models.every((model) => priceListings.some((listing) => screenParts.includes(listing.part) && listing.records.includes(model.xtCode))), 'prices: a model record has no screen listing');
  check(razrListings.every((item) => priceListings.some((listing) => listing.item === item.item && listing.records.includes('RAZR') && listing.part === `screen-${item.screen}`)), 'prices: a Razr screen listing has no price');
  check(priceListings.filter((listing) => screenParts.includes(listing.part)).every((listing) => /with touch/i.test(listing.title) && (listing.part === 'screen-frame') === /frame/i.test(listing.title)), 'prices: a screen listing is classed with or without frame against its title');
  for (const [item, price] of [['308464', 47], ['308465', 37], ['210000023774', 40], ['210000023773', 21]]) check(priceListings.some((listing) => listing.item === item && listing.price === price && listing.inStock), `prices: the page names item ${item} at ${price} in stock`);
  const page = await readFile(join(outputDir, route, 'index.html'), 'utf8');
  checkBreadcrumbs(page, route, ['Home', 'Parts', 'Prices']);
  check((page.match(/<h1[\s>]/g) || []).length === 1, 'prices: expected one H1');
  check((page.match(/data-price-row=/g) || []).length === models.length, 'prices: expected one row per model record');
  check((page.match(/data-price-group/g) || []).length === 7 && (page.match(/data-price-part=/g) || []).length === 8, 'prices: expected 7 series rows and 8 part rows');
  for (const model of models) check(page.includes(`href="/models/${model.slug}/"`), `prices: missing model hub link for ${model.xtCode}`);
  const p4c = page.match(/href="https:\/\/parts4cells\.com[^"]*"/g) || [];
  check(p4c.length <= 2 && page.includes(`href="${priceAllNewUrl}"`) && page.includes(`href="${sources.parts4cellsMotorola}"`), 'prices: more than two Parts4Cells links or a required one is missing');
  check(!page.includes('$30.00'), 'prices: a placeholder $30.00 price is shown');
  check(page.includes(`"dateModified":"${priceCheckOn}"`) && sitemap.includes(`<loc>${site.origin}/${route}/</loc><lastmod>${lm(route, priceCheckOn)}</lastmod>`), 'prices: dateModified or lastmod is wrong');
  check(!/[–—]/.test(page), 'prices: contains an en or em dash');
  for (const linking of ['', 'parts', 'topics/display-assembly']) {
    const html = await readFile(linking ? join(outputDir, linking, 'index.html') : join(outputDir, 'index.html'), 'utf8');
    check(html.includes(`href="/${route}/"`), `${linking || 'home'}: missing link to /${route}/`);
    check(sitemap.includes(`<loc>${site.origin}/${linking ? `${linking}/` : ''}</loc><lastmod>${lm(linking, priceLinksAddedOn)}</lastmod>`), `${linking || 'home'}: lastmod is not ${lm(linking, priceLinksAddedOn)}`);
  }
  // 2026-12-11 reread: listings that changed carry prev (the pricePrevCheckOn values); the page shows one row per change.
  const shared = priceListings.find((listing) => listing.item === '210000025797');
  check(shared && shared.inStock && page.includes(`item 210000025797, whose title names both`) && page.includes(`at $${shared.price.toFixed(2)}. Order by the codes`), 'prices: the shared listings example does not match its listing');
  const changed = priceListings.filter((listing) => listing.prev);
  if (pricePrevCheckOn) {
  check(/^\d{4}-\d{2}-\d{2}$/.test(pricePrevCheckOn) && pricePrevCheckOn < priceCheckOn, 'prices: pricePrevCheckOn is not an earlier date');
  check(changed.every((listing) => Number.isFinite(listing.prev.price) && listing.prev.price > 0 && typeof listing.prev.inStock === 'boolean' && (listing.prev.was === undefined || listing.prev.was > listing.prev.price) && (listing.prev.price !== listing.price || listing.prev.inStock !== listing.inStock || listing.prev.was !== listing.was)), 'prices: a prev entry is malformed or equals the current state');
  check((page.match(/data-price-change=/g) || []).length === changed.length && changed.length > 0, 'prices: expected one change row per changed listing');
  check(page.includes(`id="changes"`) && page.includes(`${changed.length} of the ${priceListings.length} kept listings changed`), 'prices: the change summary is missing or miscounted');
  }
  check(llms.includes(`${site.origin}/${route}/`), `llms.txt: missing /${route}/`);
}

// 2026-11-30: corrected XT code (codeNote). Only the Moto G24 record may carry one; when it does, the record is XT2423 with
// its former code XT2323, both Motorola sources are dated, the hub (#model-numbers) and all 15 guides show the note once
// with both sources, /xt-code/ explains the correction (#corrected-codes) and is dated, and no page still labels the G24
// with XT2323 (the code may appear only in the note, the /xt-code/ section and the catalog note about the category name).
check(codeNoteModels.every((model) => model.slug === 'moto-g24-xt2323-2024'), 'codeNote: only the Moto G24 record may carry a corrected code');
for (const model of codeNoteModels) {
  const note = model.codeNote;
  check(model.xtCode === 'XT2423' && model.name === 'Moto G24 (XT2423/2024)' && note.formerCode === 'XT2323' && note.formerName === 'motorola razr 40' && note.codes.join() === 'XT2423-2,XT2423-3,XT2425-2' && (note.alsoOn || []).every((code) => models.some((item) => item.xtCode === code && item.catalogNote.includes(`Motorola lists ${model.xtCode} for the moto g24`))), `${model.slug}: corrected code, former code or Motorola model numbers are wrong`);
  check(/^\d{4}-\d{2}-\d{2}$/.test(note.on) && note.sources.length === 2 && note.sources.every((source) => /^en-(us|gb)\.support\.motorola\.com$/.test(new URL(source.url).hostname) && source.label && source.detail), `${model.slug}: codeNote needs a date and two Motorola support sources`);
  check(![note.text, note.history, model.context, model.catalogNote].some((text) => /[–—]/.test(text)), `${model.slug}: codeNote or notes contain a dash`);
  check(chargingSpecs.every((row) => row.xtCode !== note.formerCode) && priceListings.every((item) => !(item.records || []).includes(note.formerCode)), `${model.slug}: a table still uses ${note.formerCode}`);
  const hub = await readFile(join(outputDir, 'models', model.slug, 'index.html'), 'utf8');
  check(hub.includes('id="model-numbers"') && (hub.match(/data-code-note/g) || []).length === 1 && note.sources.every((source) => hub.includes(`href="${source.url}"`)) && hub.includes(`Model numbers checked ${note.on}`) && hub.includes(`${model.year} · ${model.xtCode}`), `${model.slug}: hub lacks the dated model number note or its sources`);
  for (const guide of allGuides.filter((item) => item.model.slug === model.slug)) {
    const html = await readFile(join(outputDir, 'guides', guide.slug, 'index.html'), 'utf8');
    check((html.match(/data-code-note/g) || []).length === 1 && note.sources.every((source) => (html.split(`href="${source.url}"`).length - 1) >= 2) && html.includes(`Primary identifier: ${model.xtCode}`), `${guide.slug}: model number note, its sources or the identifier is missing`);
  }
  const xt = await readFile(join(outputDir, 'xt-code', 'index.html'), 'utf8');
  check(xt.includes('id="corrected-codes"') && note.sources.every((source) => xt.includes(`href="${source.url}"`)) && xt.includes(`"dateModified":"${codeFixOn}"`) && xt.includes('Updated November 30, 2026') && xt.includes(`<th scope="row">${model.xtCode}</th>`) && !xt.includes(`<th scope="row">${note.formerCode}</th>`), 'xt-code: corrected code section, sources, date or lookup row is wrong');
  for (const file of htmlFiles) {
    const html = await readFile(file, 'utf8');
    check(![`(${note.formerCode})`, `(${note.formerCode}/`, `Primary identifier: ${note.formerCode}`, `Confirm ${note.formerCode}`, `· ${note.formerCode}`, `${note.formerCode} on the device`, `with ${note.formerCode} before`].some((label) => html.includes(label)), `${file}: still labels the ${model.shortName} as ${note.formerCode}`);
    const plain = html.replace(/<div class="catalog-check" data-code-note>[\s\S]*?<\/div>/g, '').replace(/<section class="content-section" id="corrected-codes">[\s\S]*?<\/section>/g, '').replace(/Moto G24 \(XT2323 \/ 2024\), a code Motorola lists for the motorola razr 40/g, '');
    check(!plain.includes(note.formerCode), `${file}: mentions ${note.formerCode} outside the model number note`);
  }
  check(!llms.includes(`(${note.formerCode}/`), `llms.txt: still labels the ${model.shortName} as ${note.formerCode}`);
}

// Topic hubs as compact model lists (2026-12-12): one row per model record grouped by family, with XT code, year and the
// dated listing count for that part; no tall cards; plain hubs show the list directly under the hero; lastmod topicListOn.
// Negative test: a missing model, a wrong count or the old library cards fail.
for (const topic of topics) {
  const hub = await readFile(join(outputDir, 'topics', topic.slug, 'index.html'), 'utf8');
  const nav = captures(hub, /<section class="content-section hub-guides topic-guides" id="model-guides"[^>]*>([\s\S]*?)<\/section>/g)[0] || '';
  check((nav.match(/<li data-topic-guide>/g) || []).length === models.length, `topics/${topic.slug}: list needs ${models.length} model rows`);
  for (const model of models) {
    const guide = allGuides.find((item) => item.model.slug === model.slug && item.topic.slug === topic.slug);
    const count = (model.catalogListings || []).filter((item) => item.topic === topic.slug).length;
    const label = model.catalogListings ? ` · ${count ? `${count} listed` : 'none listed'}` : '';
    check(nav.includes(`<a href="/guides/${guide.slug}/"><span class="guide-link-name">${escText(model.shortName)}</span><small class="guide-link-count${model.catalogListings && !count ? ' is-none' : ''}">${escText(model.xtCode)} · ${model.year}${label}</small></a>`), `${guide.slug}: topic list row or count wrong`);
  }
  check(!hub.includes('class="library-card"') && !hub.includes('class="library-grid"') && !hub.includes('library-heading'), `topics/${topic.slug}: old tall cards are back`);
  const special = ['charging-port', 'vibration-motor', 'camera-lens-cover'].includes(topic.slug);
  const heroEnd = hub.indexOf('</section>', hub.indexOf('class="page-hero"'));
  check(special || hub.slice(heroEnd, hub.indexOf('id="model-guides"')) === '</section><section class="content-section hub-guides topic-guides" ', `topics/${topic.slug}: model list is not directly under the hero`);
  check(sitemap.includes(`<loc>${site.origin}/topics/${topic.slug}/</loc><lastmod>${lm(`topics/${topic.slug}`, topicListOn)}</lastmod>`), `topics/${topic.slug}: lastmod is not ${topicListOn}`);
  check((hub.match(/<h1[ >]/g) || []).length === 1, `topics/${topic.slug}: needs one h1`);
}

// 2026-12-20: price links. Every model hub links its own row of /motorola-parts-prices/ (which must carry that id) and the
// parts table; every guide whose part is priced links the row (display assembly) or the parts table; no other guide does,
// and no hub or guide copies a dollar figure. Negative test: a missing row id or a stray price fails.
{
  const pricePage = await readFile(join(outputDir, 'motorola-parts-prices', 'index.html'), 'utf8');
  check(pricePage.includes('id="other-parts"'), 'motorola-parts-prices: missing the other-parts table id');
  for (const model of models) {
    check(pricePage.includes(`<tr id="price-${model.slug}" data-price-row=`), `motorola-parts-prices: missing row id price-${model.slug}`);
    const hub = await readFile(join(outputDir, 'models', model.slug, 'index.html'), 'utf8');
    const section = captures(hub, /<section class="content-section hub-price" id="prices"[^>]*>([\s\S]*?)<\/section>/g)[0] || '';
    check(section.includes(`href="/motorola-parts-prices/#price-${model.slug}"`) && section.includes('href="/motorola-parts-prices/#other-parts"') && !/\$\d/.test(section), `${model.slug}: hub price section must link its row and the parts table, with no price`);
    check(hub.indexOf('id="prices"') > hub.indexOf('id="repair-guides"'), `${model.slug}: hub price section must follow the guide list`);
  }
  for (const guide of allGuides) {
    const html = await readFile(join(outputDir, 'guides', guide.slug, 'index.html'), 'utf8');
    const links = captures(html, /<p class="price-link" data-price-link="[a-z]+">([\s\S]*?)<\/p>/g);
    if (!pricedTopics.includes(guide.topic.slug)) { check(links.length === 0, `${guide.slug}: unpriced topic must not carry a price link`); continue; }
    const target = guide.topic.slug === 'display-assembly' ? `#price-${guide.model.slug}` : '#other-parts';
    check(links.length === 1 && links[0].includes(`href="/motorola-parts-prices/${target}"`) && !/\$\d/.test(links[0]), `${guide.slug}: needs one price link to ${target} with no price`);
  }
}

// 2026-12-13: narrow-phone heading wrap. The stylesheet keeps the H1 wrap rule and every page links the current cache key.
{
  const css = await readFile(join(outputDir, 'assets', 'site.css'), 'utf8');
  check(css.includes('.page-hero h1, .article-hero h1 { overflow-wrap: break-word; }'), 'site.css: missing the H1 overflow-wrap rule for narrow phones');
  for (const file of htmlFiles) {
    const html = await readFile(file, 'utf8');
    check(html.includes('/assets/site.css?v=20261227'), `${relative(outputDir, file)}: stylesheet cache key is not 20261227`);
  }
}

// 2026-12-27: no layout shift from web fonts. Every @font-face uses font-display optional, every font file exists,
// and every page preloads each font file before the stylesheet so it arrives in time to be used.
{
  const css = await readFile(join(outputDir, 'assets', 'site.css'), 'utf8');
  const faces = css.match(/@font-face\s*\{[^}]*\}/g) || [];
  check(faces.length === 4, `site.css: expected 4 @font-face rules, found ${faces.length}`);
  const fontUrls = [];
  for (const face of faces) {
    check(/font-display:\s*optional/.test(face), `site.css: @font-face without font-display optional: ${face.slice(0, 80)}`);
    const url = (face.match(/url\(([^)]+)\)/) || [])[1];
    check(Boolean(url), `site.css: @font-face without a url: ${face.slice(0, 80)}`);
    if (url) {
      fontUrls.push(url.replace(/["']/g, ''));
      try { await readFile(join(outputDir, url.replace(/["']/g, '').replace(/^\//, ''))); } catch { check(false, `site.css: font file missing: ${url}`); }
    }
  }
  check(!/font-display:\s*swap/.test(css), 'site.css: font-display swap reflows text when the font arrives');
  for (const file of htmlFiles) {
    const html = await readFile(file, 'utf8');
    const head = html.split('</head>')[0];
    const cssAt = head.indexOf('/assets/site.css');
    for (const url of fontUrls) {
      const tag = `<link rel="preload" href="${url}" as="font" type="font/woff2" crossorigin>`;
      const at = head.indexOf(tag);
      check(at !== -1 && at < cssAt, `${relative(outputDir, file)}: missing font preload before the stylesheet for ${url}`);
    }
  }
}
if (failures.length) {
  console.error(`Static validation failed with ${failures.length} issue(s):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(JSON.stringify({
    status: 'pass',
    htmlPages: htmlFiles.length,
    guides: guideFiles.length,
    modelHubs: modelFiles.length,
    topicHubs: topicFiles.length,
    sitemapUrls: sitemapUrls.length,
    uniqueGuideBodies: guideHashes.size,
    modelCategoryLinks: models.length,
    listingPhotos: expectedPhotoSrcs.size,
    socialCard: { width: publicDimensions.width, height: publicDimensions.height, sha256: publicHash },
    githubPagesWorkflow: true,
    cnamePresent: true,
    publicDeployment: true,
  }, null, 2));
}

