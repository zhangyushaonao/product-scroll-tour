import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hasGuide, assertThrough } from './guide.mjs';

const phases = ['assets', 'review', 'prototype', 'handoff'];
const [directory, phase, ...flags] = process.argv.slice(2);
const mode = flags.includes('--demo') ? '--demo' : undefined;
if (!directory || !phases.includes(phase) || flags.some(flag => !['--demo','--require-guide'].includes(flag))) {
  console.error('Usage: node check-work.mjs <site-directory> <assets|review|prototype|handoff> [--demo] [--require-guide]');
  process.exit(2);
}

try {
  const root = resolve(directory);
  if (flags.includes('--require-guide') || hasGuide(root)) {
    assertThrough(root, { assets:'samples', review:'boards', prototype:'motion', handoff:'handoff' }[phase]);
  }
  const { checkSite, hasText, imageSignature, readLocal } = await import(pathToFileURL(join(root, 'check.mjs')).href);
  const { errors, site } = checkSite(root);
  if (!site || !Array.isArray(site.stations) || site.stations.some((station) => !station || typeof station !== 'object') ||
      !site.assets || typeof site.assets !== 'object' || Object.values(site.assets).some((asset) => !asset || typeof asset !== 'object')) {
    throw new Error(errors.join('\n') || 'invalid site.json structure');
  }
  const work = JSON.parse(readFileSync(join(root, 'tour-work.json'), 'utf8'));
  const reached = (stage) => phases.indexOf(phase) >= phases.indexOf(stage);
  const require = (value, message) => { if (!value) errors.push(message); };
  const text = (value, label) => require(hasText(value), `${label}: expected nonempty text`);
  const hash = (data) => createHash('sha256').update(data).digest('hex');
  const ids = new Set(site.stations.map(({ id }) => id));

  function artifact(ref, label, allowWeb = false, extension) {
    try {
      if (allowWeb && typeof ref === 'string' && ref.startsWith('https://') && new URL(ref).hostname) return ref;
      const data = readLocal(root, ref, 100 * 1024 * 1024);
      if (extension && !imageSignature(data, extension)) throw new Error('image signature does not match extension');
      return hash(data);
    } catch (error) {
      errors.push(`${label}: ${error.message}`);
      return null;
    }
  }

  function adjudication(item, label) {
    require(item?.status === 'pass', `${label}.status: must pass`);
    text(item?.notes, `${label}.notes`);
    artifact(item?.evidence, `${label}.evidence`);
  }

  function frames(entry, kind, label, seen) {
    for (const viewport of ['desktop']) {
      const ref = entry?.[viewport];
      const field = `${label}.${kind}.${viewport}`;

      const extension = /\.(png|webp|jpe?g)$/i.exec(ref ?? '')?.[1].toLowerCase();
      require(extension, `${field}: expected a local image file`);
      const fingerprint = artifact(ref, field, false, extension);
      if (!fingerprint) continue;
      require(!seen.has(fingerprint), `${field}: provide a distinct frame for each station and viewport`);
      seen.add(fingerprint);
    }
  }

  const expectedMode = mode === '--demo' ? 'demo' : 'production';
  require(site.mode === expectedMode, `site.mode: expected ${expectedMode}`);
  text(work.brief, 'brief');
  const gaps = work.gaps;
  require(Array.isArray(gaps) && !gaps.some((gap) => gap?.required && gap.status !== 'resolved'), 'gaps: resolve all required gaps first');
  for (const [id, asset] of Object.entries(site.assets)) {
    const row = work.assets?.[id];
    const label = `assets.${id}`;
    require(row?.status === 'accepted', `${label}.status: must be accepted`);
    require(row?.kind === asset.kind, `${label}.kind: must match site.json`);
    text(row?.rights, `${label}.rights`);
    text(row?.visualCheck, `${label}.visualCheck`);
    artifact(row?.source, `${label}.source`, true);
    try {
      const actual = hash(readLocal(join(root, 'public'), asset.file, 20 * 1024 * 1024));
      require(row?.sha256 === actual, `${label}.sha256: expected current file digest ${actual}`);
    } catch {
      // checkSite already reports missing, unreadable and oversized files.
    }
  }

  const claims = work.claims;
  require(Array.isArray(claims), 'claims: expected an array. Use [] for no factual claims');
  for (const [index, claim] of (Array.isArray(claims) ? claims : []).entries()) {
    const label = `claims[${index}]`;
    text(claim?.text, `${label}.text`);
    require(ids.has(claim?.station), `${label}.station: unknown station ID`);
    require(claim?.status === 'verified', `${label}.status: verify it or remove it from the site`);
    artifact(claim?.source, `${label}.source`, true);
    if (claim?.asset) require(['subject', 'package', 'pack-detail'].includes(site.assets[claim.asset]?.kind), `${label}.asset: use verified product evidence, never a tasting or pairing illustration`);
  }

  if (reached('review')) {
    const approval = work.review;
    require(['user-approved', 'explicit-auto'].includes(approval?.mode), 'review.mode: record user approval or explicit authorization for auto execution');
    artifact(approval?.record, 'review.record');
    text(approval?.style, 'review.style');
    const boards = new Set();
    for (const { id } of site.stations) {
      const label = `stations.${id}`;
      const row = work.stations?.[id];
      require(row?.status === 'accepted', `${label}.status: accept the storyboard before proceeding`);
      for (const key of ['revision', 'question', 'focus', 'trajectory', 'holdReason']) {
        text(row?.[key], `${label}.${key}`);
      }
      frames(row?.boards, 'boards', label, boards);
    }
  }

  if (reached('prototype')) {
    const sample = work.prototype;
    const joins = Array.isArray(sample?.stations) ? sample.stations : [];
    require(joins.join() === 'flavor,lineup,pairing', 'prototype.stations: sample flavor → lineup → pairing');
    require(joins.every((id) => sample?.revisions?.[id] === work.stations?.[id]?.revision), 'prototype.revisions: match the current storyboard revisions for sampled stations');
    adjudication(sample, 'prototype');
  }

  if (reached('handoff')) {
    const captures = new Set();
    for (const { id } of site.stations) {
      const label = `acceptance.stations.${id}`;
      const row = work.acceptance?.stations?.[id];
      require(row?.revision === work.stations?.[id]?.revision, `${label}.revision: match the current storyboard revision`);
      adjudication(row, label);
      frames(row?.screenshots, 'screenshots', label, captures);
    }
    const checks = ['continuity', 'sharedScroll', 'dwell', 'controls', 'reducedMotion', 'missingMedia', 'buildAndResources'];
    for (const key of checks) adjudication(work.acceptance?.checks?.[key], `acceptance.checks.${key}`);
  }

  if (errors.length) {
    for (const error of errors) console.error(error);
    process.exitCode = 1;
  } else {
    console.log(`${mode === '--demo' ? 'Demo' : 'Production'} ${phase} gate passed (${ids.size} stations). File and record checks only. Visual and behavioral judgments are recorded in tour-work.json.`);
  }
} catch (error) {
  console.error(`${mode === '--demo' ? 'Demo' : 'Production'} ${phase} gate failed: ${error.message}`);
  process.exitCode = 1;
}
