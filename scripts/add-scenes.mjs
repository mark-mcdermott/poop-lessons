#!/usr/bin/env node
// Takes in pictures of the Professor at something, as they come from the art desk, and makes them ready for
// lessons to open with: each picture cut to its drawing and made small enough to send
// (apps/site/public/professor/scene), and what is known of each written into the catalog lessons are matched
// against (packages/lessons/data/scenes.json).
//
//   pnpm scenes:add <batch.zip | folder | manifest.json> ...
//
// A batch is a zip or a folder holding a manifest.json and the pictures it names. A manifest given alone carries
// no pictures: it changes what is known of scenes already here, which is how one is approved or its tags are
// corrected after review. They are read in the order given, so a later one has the last word on a scene.
//
// Only a scene marked "Approved" is ever shown in a lesson. The rest are kept here, ready, and not used.
// Nothing leaves this machine. Commit what it writes.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const catalogPath = join(root, 'packages/lessons/data/scenes.json');
const pictureDir = join(root, 'apps/site/public/professor/scene');

/** The longest side of a picture as it is sent: about three times the widest it is drawn on a phone, which is as sharp as a phone shows. */
const LONGEST = 600;

/** What a manifest says of a scene, as the catalog keeps it. */
export function sceneFrom(entry) {
  const id = String(entry.id ?? '');
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`"${id}" is not a scene's name: small letters, figures and hyphens only.`);
  const list = (value) => (Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : []);
  return {
    id,
    title: String(entry.title ?? '').trim(),
    collection: String(entry.collection ?? '').trim(),
    topic: String(entry.primaryTopic ?? '').trim(),
    related: list(entry.relatedTopics),
    metaphors: list(entry.metaphorTags),
    brief: String(entry.brief ?? '').trim(),
    approved: String(entry.reviewStatus ?? '').trim().toLowerCase() === 'approved',
    revision: Number.isInteger(entry.revision) && entry.revision > 0 ? entry.revision : 1,
  };
}

/** A batch opened: its manifest, and the folder its pictures are in (null for a manifest given alone). */
function open(path) {
  const given = resolve(path);
  if (!existsSync(given)) throw new Error(`There is nothing at ${path}.`);
  if (given.endsWith('.json')) return { manifest: JSON.parse(readFileSync(given, 'utf8')), folder: null, done: () => {} };
  let folder = given;
  let done = () => {};
  if (statSync(given).isFile()) {
    folder = mkdtempSync(join(tmpdir(), 'scenes-'));
    done = () => rmSync(folder, { recursive: true, force: true });
    execFileSync('unzip', ['-q', '-o', given, '-d', folder]);
  }
  if (!existsSync(join(folder, 'manifest.json'))) throw new Error(`${path} has no manifest.json in it.`);
  return { manifest: JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8')), folder, done };
}

async function main(paths) {
  if (paths.length === 0) throw new Error('Say which batches: pnpm scenes:add <batch.zip | folder | manifest.json> ...');
  const catalog = new Map((existsSync(catalogPath) ? JSON.parse(readFileSync(catalogPath, 'utf8')).scenes : []).map((scene) => [scene.id, scene]));
  mkdirSync(pictureDir, { recursive: true });
  const told = { pictures: 0, changed: 0, skipped: [] };
  /** The subjects a manifest offers for a scene, where it offers any. */
  const offered = new Map();

  for (const path of paths) {
    const batch = open(path);
    try {
      for (const entry of batch.manifest.scenes ?? []) {
        const scene = sceneFrom(entry);
        if (Array.isArray(entry.subjects) && entry.subjects.length > 0) offered.set(scene.id, entry.subjects.map(String));
        const had = catalog.get(scene.id);
        const source = batch.folder && entry.asset ? join(batch.folder, entry.asset) : null;
        if (source && existsSync(source)) {
          const bytes = readFileSync(source);
          if (entry.sha256 && createHash('sha256').update(bytes).digest('hex') !== entry.sha256) {
            throw new Error(`${scene.id}: the picture is not the one its manifest describes (its checksum differs).`);
          }
          // Cut to the drawing, so the Professor is as large as his place on the page allows.
          const cut = await sharp(bytes).trim({ threshold: 0 }).toBuffer();
          const made = await sharp(cut).resize({ width: LONGEST, height: LONGEST, fit: 'inside', withoutEnlargement: true }).webp({ quality: 80, alphaQuality: 90, effort: 5 }).toBuffer({ resolveWithObject: true });
          writeFileSync(join(pictureDir, `${scene.id}.webp`), made.data);
          catalog.set(scene.id, { ...scene, width: made.info.width, height: made.info.height });
          told.pictures += 1;
        } else if (had) {
          // No picture came with it: what is known of the scene changes, the picture it has stays.
          catalog.set(scene.id, { ...scene, revision: Math.max(scene.revision, had.revision), width: had.width, height: had.height });
          told.changed += 1;
        } else {
          told.skipped.push(scene.id);
        }
      }
    } finally {
      batch.done();
    }
  }

  const scenes = [...catalog.values()].sort((a, b) => a.id.localeCompare(b.id));
  mkdirSync(dirname(catalogPath), { recursive: true });
  writeFileSync(catalogPath, `${JSON.stringify({ scenes }, null, 2)}\n`);
  const approved = scenes.filter((scene) => scene.approved).length;
  console.log(`${told.pictures} pictures made, ${told.changed} scenes brought up to date without a new picture.`);
  if (told.skipped.length > 0) console.log(`${told.skipped.length} named with no picture and not here already, left out: ${told.skipped.join(', ')}`);
  console.log(`The catalog has ${scenes.length} scenes: ${approved} approved and in use, ${scenes.length - approved} waiting to be reviewed.`);
  // What each scene suits is kept in a file of its own, gone through by a person. Where a manifest offers subjects
  // for a scene not gone through yet, the ones of several words are taken as a start: they are plain enough to
  // trust. A subject of one word is not taken, only shown: "reflection" or "pitching" may mean something else in
  // another lesson, and a person is to say which are safe. A scene already gone through is never changed here.
  const saidPath = join(root, 'packages/lessons/data/scene-subjects.json');
  const said = existsSync(saidPath) ? JSON.parse(readFileSync(saidPath, 'utf8')).scenes : {};
  const several = (subject) => /[a-z0-9][\s-]+[a-z0-9]/i.test(subject.trim());
  const begun = [];
  const single = [];
  for (const scene of scenes) {
    const subjects = offered.get(scene.id);
    if (said[scene.id] || !subjects) continue;
    said[scene.id] = { subjects: subjects.filter(several), whole: [] };
    begun.push(scene.id);
    for (const subject of subjects.filter((one) => !several(one))) single.push(`${scene.id}: ${subject}`);
  }
  if (begun.length > 0) {
    writeFileSync(saidPath, `${JSON.stringify({ scenes: Object.fromEntries(Object.entries(said).sort(([a], [b]) => a.localeCompare(b))) }, null, 1)}\n`);
    console.log(`${begun.length} scenes given a start in scene-subjects.json from their manifest's subjects. Go through them.`);
    if (single.length > 0) console.log(`Subjects of one word, not taken, to be judged by hand:\n  ${single.join('\n  ')}`);
  }
  const bare = scenes.filter((scene) => !said[scene.id]);
  if (bare.length > 0) console.log(`${bare.length} have no subjects yet in scene-subjects.json, so only their own topic finds them: ${bare.slice(0, 8).map((scene) => scene.id).join(', ')}${bare.length > 8 ? ', ...' : ''}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
