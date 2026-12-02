import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, stat } from 'node:fs/promises';
import {
  listShowPacks, getShowPack, showMediaUrl, showIdFromHeadings, headingsForShow, listShowMedia, getFinaleCards, getMotionTitle,
} from '../rankingengine/packs.ts';
import { faseService } from '../src/lib/pocketbase.ts';

const exists = async (url) => {
  try { return (await stat(`public${decodeURIComponent(url)}`)).isFile(); } catch { return false; }
};

// Every show must follow the engine: same fases, same finale size, same trait counts.
const reference = getShowPack('halloween');
const REQUIRED_FASES = Object.keys(reference.headings);

test('every show folder in public/shows is registered in the engine', async () => {
  const folders = (await readdir('public/shows', { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  assert.deepEqual(listShowPacks().map((p) => p.id).sort(), folders);
});

for (const pack of listShowPacks()) {
  test(`${pack.id}: has every fase the engine needs`, () => {
    for (const fase of REQUIRED_FASES) assert.ok(pack.headings[fase], `${pack.id} is missing fase ${fase}`);
  });

  test(`${pack.id}: 8 finale cards and 24+24 Krakende traits`, () => {
    assert.equal(pack.finaleCards.length, 8);
    assert.equal(pack.krakende.positive.length, 24);
    assert.equal(pack.krakende.negative.length, 24);
  });

  test(`${pack.id}: every media file it names exists in its own media folder`, async () => {
    const missing = [];
    for (const url of listShowMedia(pack.id)) {
      assert.ok(url.startsWith(`/shows/${pack.id}/media/`), `${url} is outside the show's media folder`);
      if (!(await exists(url))) missing.push(url);
    }
    assert.deepEqual(missing, []);
  });

  test(`${pack.id}: every alias points to an existing file`, async () => {
    for (const [from, to] of Object.entries(pack.aliases)) {
      assert.ok(await exists(showMediaUrl(to, pack.id)), `${from} -> ${to} missing`);
    }
  });
}

test('the original show keeps its own Top 3 pictures', () => {
  assert.equal(showMediaUrl('verliefd.webp', 'standard'), '/shows/standard/media/verliefd.webp');
  assert.equal(getShowPack('standard').headings['10/05'].image, 'verliefd.webp');
});

test('Halloween maps old saved names to its own media', () => {
  assert.equal(showMediaUrl('verliefd', 'halloween'), '/shows/halloween/media/dracula.webp');
  assert.equal(showMediaUrl('trailerzit', 'halloween'), '/shows/halloween/media/trailercreepy.m4v');
  assert.equal(showMediaUrl('https://example.com/v.mp4', 'halloween'), 'https://example.com/v.mp4');
});

test('session headings pick the show and fall back to its defaults', () => {
  assert.equal(showIdFromHeadings('{"_variant":"christmas"}'), 'christmas');
  assert.equal(showIdFromHeadings('{}'), 'halloween');
  assert.equal(showIdFromHeadings('{}', 'kerst.pinkmilk.eu'), 'christmas');
  const std = faseService.parseHeadings('{"_variant":"standard"}');
  assert.equal(std['10/05'].image, 'verliefd.webp');
  const hal = faseService.parseHeadings('{"_variant":"halloween","10/05":{"heading":"Eigen vraag","image":""}}');
  assert.equal(hal['10/05'].heading, 'Eigen vraag');
  assert.equal(hal['10/05'].image, 'dracula.webp');
});

test('switching show drops the previous show edits but keeps session metadata', () => {
  const before = { _variant: 'halloween', _lastActivated: 1, '10/05': { heading: 'x', image: 'dracula.webp' } };
  assert.deepEqual(headingsForShow(before, 'standard'), { _variant: 'standard', _lastActivated: 1 });
  assert.deepEqual(headingsForShow(before, 'halloween'), before);
});

test('finale card images resolve inside the show', async () => {
  for (const pack of listShowPacks()) {
    for (const card of getFinaleCards(pack.id)) assert.ok(await exists(card.image), card.image);
  }
});

test('all three sets use motion titles for every Zitten statement and retain the intro trailer', () => {
  for (const id of ['standard', 'halloween', 'christmas']) {
    for (let phase = 5; phase <= 15; phase++) {
      const motion = getMotionTitle(id, `07/${String(phase).padStart(2, '0')}`);
      assert.equal(motion?.look, phase % 2 ? 'B' : 'C');
      assert.ok(motion.particles.length > 0);
      assert.equal(motion.soundtrackUrl, `/shows/${id}/media/zitten-soundtrack.m4a`);
    }
    assert.equal(getMotionTitle(id, '07/01'), null);
  }
});
