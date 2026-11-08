import test from 'node:test';
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { motherfileService } from '../src/lib/pocketbase.ts';

for (const [name, path] of [
  ['verliefd', '/Halloween/Images/Top3/dracula.webp'],
  ['pukkel', '/Halloween/Images/Top10/hannibal.webp'],
  ['betoverd.jpeg', '/Halloween/Images/Finale/betoverd.jpeg'],
  ['trailertop3', '/Halloween/Video/trailercreepy.m4v'],
]) {
  test(`Halloween media ${name} resolves to an existing show asset`, async () => {
    assert.equal(motherfileService.fileUrl(name), path);
    assert.ok((await stat(`public${path}`)).isFile());
  });
}

test('Halloween finale cards are show content with existing images', async () => {
  const content = await import('../Halloween/Code/finale.ts').catch(() => null);
  assert.ok(content, 'Halloween finale content must live with the show');
  assert.equal(content.ENDGAME_HALLOWEEN_CARDS.length, 8);
  for (const card of content.ENDGAME_HALLOWEEN_CARDS) {
    assert.ok((await stat(`public${card.image}`)).isFile(), card.image);
  }
});

test('Halloween media resolver remains available as show-specific configuration', async () => {
  const media = await import('../Halloween/Code/media.mjs').catch(() => null);
  assert.ok(media, 'Halloween media mappings must live with the show');
  assert.equal(media.resolveHalloweenMedia('verliefd'), '/Halloween/Images/Top3/dracula.webp');
  assert.equal(media.resolveHalloweenMedia('RankingNaam.mp4'), '/Halloween/Video/RankingNaam.mp4');
  assert.equal(media.resolveHalloweenMedia('https://example.com/video.mp4'), 'https://example.com/video.mp4');
});

test('Halloween phase defaults remain available as show-specific content', async () => {
  const headings = await import('../Halloween/Code/headings.mjs').catch(() => null);
  assert.ok(headings, 'Halloween phase defaults must live with the show');
  assert.equal(headings.DEFAULT_HEADINGS['07/01'].image, 'trailercreepy.m4v');
  assert.equal(headings.DEFAULT_HEADINGS['10/05'].image, 'dracula.webp');
  assert.equal(headings.DEFAULT_HEADINGS['20/01'].heading, 'De Finale');
});

test('Halloween introduction and question videos are present in the show folder', async () => {
  for (const file of ['RankingNaam.mp4', 'RankingKreet.mp4', 'RankingSelfie.mp4', 'RankingSuperfoods.m4v', 'All-In.m4v', 'RankingDrink.m4v']) {
    const url = motherfileService.fileUrl(file);
    assert.equal(url, `/Halloween/Video/${file}`);
    assert.ok((await stat(`public${url}`)).isFile());
  }
});
