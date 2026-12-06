import { readFileSync, realpathSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const hasText = (value) => typeof value === 'string' && value.trim().length > 0;
const record = (value) => value && typeof value === 'object' && !Array.isArray(value);
const slug = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const finite = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const localImage = /^media\/(?:[\w-]+\/)*[\w.-]+\.(webp|png|jpe?g)$/i;

export function readLocal(root, relative, maxBytes) {
  if (!hasText(relative) || relative.includes('\\') || relative.startsWith('/') || relative.split('/').some((p) => !p || p === '.' || p === '..')) {
    throw new Error('expected a relative path inside this project');
  }
  const boundary = realpathSync(root);
  const file = realpathSync(join(boundary, relative));
  if (!file.startsWith(boundary + sep)) throw new Error('path resolves outside its project');
  const stat = statSync(file);
  if (!stat.isFile() || !stat.size || (maxBytes && stat.size > maxBytes)) {
    throw new Error(maxBytes ? `expected a nonempty file of at most ${maxBytes} bytes` : 'expected a nonempty file');
  }
  return readFileSync(file);
}

export function imageSignature(data, extension) {
  const four = (offset) => data.toString('ascii', offset, offset + 4);
  const header = data.subarray(0, 8).toString('hex');
  if (extension === 'webp') return four(0) === 'RIFF' && four(8) === 'WEBP';
  if (extension === 'png') return header === '89504e470d0a1a0a';
  return header.startsWith('ffd8ff');
}

const order = ['poster', 'story', 'mouthfeel', 'flavor', 'lineup', 'pairing'];
const demoHold = [1.5, .65, .65, .65, .55, .5];
const demoTravel = [0, 1.5, 1.5, 2.05, 2.05, .65];
const hex = /^#[0-9a-f]{6}$/i;

export function checkSite(root) {
  const errors = [];
  const require = (value, message) => { if (!value) errors.push(message); };
  const fields = (value, names, prefix) => {
    for (const key of names) require(hasText(value?.[key]), `${prefix}.${key}: expected nonempty text`);
  };
  const site = JSON.parse(readFileSync(join(root, 'site.json'), 'utf8'));
  if (!record(site)) return { errors: ['site.json: expected a configuration object'], site };
  require(['demo', 'production'].includes(site.mode), 'site.mode: choose demo or production');
  fields(site, ['language'], 'site');
  fields(site.brand, ['name', 'category', 'product', 'note'], 'site.brand');
  for (const channel of ['paper', 'paperDeep', 'ink', 'accent']) require(hex.test(site.palette?.[channel]), `palette.${channel}: use #rrggbb`);
  const assets = record(site.assets) ? site.assets : {};
  const fixedAssets = { hero: 'subject', pour: 'mouthfeel', glass: 'liquid', pairing: 'pairing' };
  for (const [key, kind] of Object.entries(fixedAssets)) {
    require(assets[key]?.kind === kind, `assets.${key}: provide ${kind} media`);
  }
  const hero = assets.hero;
  for (const key of ['width', 'height']) require(Number.isInteger(hero?.[key]) && hero[key] > 0, `assets.hero.${key}: use actual pixel dimensions`);
  const bounds = hero?.bounds;
  require(Array.isArray(bounds) && bounds.length === 4 && bounds.every(x => finite(x, 0, 1))
    && bounds[2] > 0 && bounds[3] > 0 && bounds[0] + bounds[2] <= 1.001 && bounds[1] + bounds[3] <= 1.001,
  'assets.hero.bounds: supply the visible alpha bounds as [left, top, width, height] fractions');

  for (const [id, asset] of Object.entries(assets)) {
    const label = `assets.${id}`;
    require(slug.test(id), `${label}: use a lowercase slug`);
    require(['subject', 'mouthfeel', 'tasting-note', 'liquid', 'pack-detail', 'package', 'pairing'].includes(asset?.kind), `${label}.kind: unknown media role`);
    require(asset?.kind === 'tasting-note' ? typeof asset.alt === 'string' : hasText(asset?.alt), `${label}.alt: supply an accessible description`);
    const match = localImage.exec(asset?.file ?? '');
    if (!match) {
      errors.push(`${label}.file: expected a WebP, PNG or JPEG file under media/`);
      continue;
    }
    try {
      const data = readLocal(join(root, 'public'), asset.file, 20 * 1024 * 1024);
      const extension = match[1].toLowerCase();
      require(imageSignature(data, extension), `${label}.file: image signature does not match extension`);
      if (['subject', 'liquid'].includes(asset.kind)) {
        const alpha = extension === 'png'
          ? [4, 6].includes(data[25]) || data.includes(Buffer.from('tRNS'))
          : extension === 'webp' && (data.toString('ascii', 12, 16) === 'VP8X'
            ? (data[20] & 16) !== 0
            : data.toString('ascii', 12, 16) === 'VP8L' && (data[24] & 16) !== 0);
        require(alpha, `${label}.file: expected a transparent PNG or WebP`);
      }
    } catch (error) {
      errors.push(`${label}.file ${asset.file}: ${error.message}`);
    }
  }

  const stations = Array.isArray(site.stations) ? site.stations : [];
  require(stations.length === order.length && order.every((id, i) => stations[i]?.id === id), `stations: expected ${order.join(' → ')}`);
  for (const [i, station] of stations.entries()) {
    const label = `stations[${i}]`;
    if (!record(station)) { errors.push(`${label}: expected a station object`); continue; }
    fields(station, ['label', 'copy', 'eyebrow'], label);
    require(Array.isArray(station.title) && station.title.length >= 1 && station.title.length <= 2 && station.title.every(hasText), `${label}.title: supply one or two nonempty lines`);
    require(finite(station.hold, .3, 45), `${label}.hold: use .3–45 seconds`);
    require(i ? finite(station.travel, .3, 15) : station.travel === 0, `${label}.travel: use zero for the first station, .3–15 seconds after it`);
    if (site.mode === 'demo') require(station.hold === demoHold[i] && station.travel === demoTravel[i], `${label}: preserve the IPA demo rhythm`);
  }
  const [, story, mouthfeel, flavor, lineup] = stations;
  require(Array.isArray(story?.specs) && story.specs.length > 0, 'story.specs: use sourced specs or supported serving descriptions');
  for (const [i, spec] of (Array.isArray(story?.specs) ? story.specs : []).entries()) fields(spec, ['label', 'value'], `story.specs[${i}]`);
  fields(mouthfeel, ['caption'], 'mouthfeel');
  const notes = Array.isArray(flavor?.notes) ? flavor.notes : [];
  require(notes.length === 3 && new Set(notes.map(note => assets[note?.asset]?.file)).size === 3, 'flavor.notes: supply three distinct tasting-note images');
  for (const [i, note] of notes.entries()) {
    fields(note, ['title', 'copy', 'asset'], `flavor.notes[${i}]`);
    require(assets[note?.asset]?.kind === 'tasting-note', `flavor.notes[${i}].asset: expected a tasting-note image key`);
  }
  fields(lineup?.package, ['label', 'detail'], 'lineup.package');
  require(Array.isArray(lineup?.additional), 'lineup.additional: use [] if there are no additional verified pack formats');
  const packFiles = new Set([hero?.file]);
  for (const [i, pack] of (Array.isArray(lineup?.additional) ? lineup.additional : []).entries()) {
    fields(pack, ['asset', 'label', 'detail'], `lineup.additional[${i}]`);
    const item = assets[pack?.asset];
    require(item?.kind === 'package' && !packFiles.has(item.file), `lineup.additional[${i}].asset: provide an independent package image`);
    packFiles.add(item?.file);
  }
  if (lineup?.detail) {
    fields(lineup.detail, ['caption', 'asset'], 'lineup.detail');
    require(assets[lineup.detail.asset]?.kind === 'pack-detail', 'lineup.detail.asset: expected a pack-detail image key');
  }
  const slot = site.pairingBottle;
  require(finite(slot?.left, 10, 90) && finite(slot?.bottom, 0, 40)
    && finite(slot?.height, 25, 97) && slot.bottom + slot.height <= 100,
  'pairingBottle: place the full anchor inside the image using percentage left, bottom, and height');
  return { errors, site };
}

const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const { errors, site } = checkSite(fileURLToPath(new URL('.', import.meta.url)));
    if (errors.length) throw new Error(errors.join('\n'));
    console.log(`Site check passed (${site.mode}, six stations, ${Object.keys(site.assets).length} images).`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
