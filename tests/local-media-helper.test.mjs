import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createMediaHelperServer,
  buildShowManifestOnDisk,
  DEFAULT_PUBLIC_ROOT,
} from '../scripts/local-media-server.mjs';

test('MacBook local media helper verifies full manifest for standard, halloween, and christmas packs', () => {
  for (const showId of ['standard', 'halloween', 'christmas']) {
    const manifest = buildShowManifestOnDisk(DEFAULT_PUBLIC_ROOT, showId);
    assert.equal(manifest.showId, showId);
    assert.equal(
      manifest.missingFiles.length,
      0,
      `Expected 0 missing files for ${showId}, got: ${manifest.missingFiles.join(', ')}`
    );
    assert.equal(manifest.ok, true);
    assert(manifest.verifiedFiles >= 40, `Expected >=40 verified assets for ${showId}`);
    // Audio files must be classified as 'audio', never 'image'
    const audioItems = manifest.files.filter((f) => /\.(m4a|mp3|wav)$/i.test(f.url));
    assert(audioItems.length > 0);
    assert(audioItems.every((f) => f.category === 'audio'));
  }
});

test('MacBook local media helper detects broken symlinks and missing files instead of false-reporting ready', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ranking-media-test-'));
  try {
    const showDir = path.join(tmpRoot, 'shows', 'testpack', 'media');
    fs.mkdirSync(showDir, { recursive: true });
    fs.writeFileSync(path.join(showDir, 'real.webp'), Buffer.from('RIFFxxxxWEBP'));
    fs.symlinkSync(path.join(tmpRoot, 'does-not-exist.mp4'), path.join(showDir, 'broken.mp4'));
    fs.writeFileSync(
      path.join(tmpRoot, 'shows', 'testpack', 'show.json'),
      JSON.stringify({
        id: 'testpack',
        name: 'Test Pack',
        logo: 'real.webp',
        trailer: 'broken.mp4',
        headings: { '01/01': { heading: 'Hi', image: 'missing.mp4' } },
        finaleCards: [],
        aliases: {},
      })
    );

    const manifest = buildShowManifestOnDisk(tmpRoot, 'testpack');
    assert.equal(manifest.ok, false);
    assert(manifest.missingFiles.includes('/shows/testpack/media/broken.mp4'));
    assert(manifest.missingFiles.includes('/shows/testpack/media/missing.mp4'));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('MacBook local media helper serves /health, /manifest, Range 206 partial content, CORS, and blocks traversal', async () => {
  const server = createMediaHelperServer(DEFAULT_PUBLIC_ROOT);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const origin = `http://127.0.0.1:${addr.port}`;

  try {
    const healthRes = await fetch(`${origin}/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('access-control-allow-origin'), '*');
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert(health.shows.includes('standard'));

    const rangeRes = await fetch(`${origin}/shows/standard/media/TrailerZitten.mp4`, {
      headers: { Range: 'bytes=0-1023' },
    });
    assert.equal(rangeRes.status, 206);
    assert.match(rangeRes.headers.get('content-range') || '', /^bytes 0-1023\/\d+$/);
    const chunk = await rangeRes.arrayBuffer();
    assert.equal(chunk.byteLength, 1024);

    // Path traversal attempt must never escape public/
    const travRes = await fetch(`${origin}/shows/..%2F..%2Fpackage.json`);
    assert(travRes.status === 403 || travRes.status === 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
