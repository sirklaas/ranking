#!/usr/bin/env node
/**
 * MacBook Local HTTP Media Helper for RankingNW.
 * Serves heavy Display & Presenter media (videos, audio, SFX, images, fonts) directly from the MacBook SSD
 * on http://127.0.0.1:4322 with HTTP 206 Range support (required by Safari) and CORS headers,
 * plus /health and /manifest?show=<id> verification endpoints for Pre-Presenter readiness gating.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_PUBLIC_ROOT = path.resolve(__dirname, '..', 'public');
export const DEFAULT_MEDIA_PORT = Number(process.env.RANKING_MEDIA_PORT || 4322);
const HOST = '127.0.0.1';

const PKG_PATH = path.resolve(__dirname, '..', 'package.json');
const HELPER_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(PKG_PATH, 'utf8')).version || '9.4.53';
  } catch {
    return '9.4.53';
  }
})();

const MIME = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.js': 'application/javascript',
  '.json': 'application/json',
};

const SHARED_ENGINE_FILES = [
  '/sfx/tjing.wav',
  '/sfx/krakende/Agile_Funk_Synth_Lead.m4a',
  '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_Wood_Pluck.m4a',
  '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_Perc.m4a',
  '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_Point.m4a',
  '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_Steel_Hit.m4a',
  '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_Underwater.m4a',
  '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_Glass.m4a',
  '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_Can.m4a',
  '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_Digi.m4a',
  '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_Sting.m4a',
  '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_Dream.m4a',
  '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_Dissonant.m4a',
  '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_Fright.m4a',
  '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_80s.m4a',
  '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_Aah.m4a',
  '/sfx/krakende/FLSM_CIN_Fx_One_Shot_Accent_Deep.m4a',
  '/assets/band.webp',
  '/assets/ranking_logo.webp',
  '/vendor/d3.v7.min.js',
  '/fonts/barlow/BarlowSemiCondensed-400.woff2',
  '/fonts/barlow/Anton-400.woff2',
  '/endgame/sfx/glass_shatter.mp3',
  '/endgame/sfx/sparkle_chime.mp3',
  '/endgame/sfx/star_buildup.mp3',
  '/endgame/sfx/sub_bass_impact.mp3',
  '/pics/End/Lawineboys.m4a',
  '/pics/End/qr_code_card_clean.png',
];

export function classifyMediaCategory(urlPath) {
  const lower = String(urlPath || '').toLowerCase();
  if (/\.(mp4|m4v|mov|webm)$/.test(lower)) return 'video';
  if (/\.(m4a|mp3|wav|ogg|aac)$/.test(lower)) return 'audio';
  if (/\.(woff2|woff|ttf|otf)$/.test(lower)) return 'font';
  if (/\.js$/.test(lower)) return 'script';
  return 'image';
}

function resolvePackFileUrl(pack, rawName) {
  if (!rawName || typeof rawName !== 'string') return null;
  const clean = rawName.trim();
  if (!clean) return null;
  if (clean.startsWith('/')) return clean;
  const aliases = pack.aliases || {};
  const lower = clean.toLowerCase();
  const stem = (f) => f.toLowerCase().replace(/\.[^/.]+$/, '');
  let resolved = clean;
  for (const [from, to] of Object.entries(aliases)) {
    if (from.toLowerCase() === lower) {
      resolved = to;
      break;
    }
  }
  if (resolved === clean) {
    for (const [from, to] of Object.entries(aliases)) {
      if (stem(from) === stem(clean)) {
        resolved = to;
        break;
      }
    }
  }
  return `/shows/${pack.id}/media/${encodeURIComponent(resolved)}`;
}

export function buildShowManifestOnDisk(publicRoot, showId = 'standard') {
  const safeShowId = String(showId || 'standard').replace(/[^a-z0-9_-]/gi, '');
  const showJsonPath = path.resolve(publicRoot, 'shows', safeShowId, 'show.json');
  if (!showJsonPath.startsWith(publicRoot + path.sep) || !fs.existsSync(showJsonPath)) {
    return {
      ok: false,
      error: `Show pack niet gevonden op MacBook: ${safeShowId}`,
      showId: safeShowId,
      helperVersion: HELPER_VERSION,
      totalFiles: 0,
      verifiedFiles: 0,
      missingFiles: [`/shows/${safeShowId}/show.json`],
      files: [],
    };
  }

  const pack = JSON.parse(fs.readFileSync(showJsonPath, 'utf8'));
  const urlSet = new Set();

  for (const name of [pack.logo, pack.trailer, pack.endCard, pack.motionTitles?.soundtrack]) {
    const u = resolvePackFileUrl(pack, name);
    if (u) urlSet.add(u);
  }
  for (const h of Object.values(pack.headings || {})) {
    if (h?.image) {
      const u = resolvePackFileUrl(pack, h.image);
      if (u) urlSet.add(u);
    }
  }
  for (const card of pack.finaleCards || []) {
    if (card?.image) {
      const u = resolvePackFileUrl(pack, card.image);
      if (u) urlSet.add(u);
    }
  }
  for (const shared of SHARED_ENGINE_FILES) {
    urlSet.add(shared);
  }

  // Include local Druk / bundled font files if present in public/fonts
  const fontsDir = path.resolve(publicRoot, 'fonts');
  if (fs.existsSync(fontsDir)) {
    const walkFonts = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walkFonts(full);
        else if (/\.(woff2|woff|ttf|otf)$/i.test(entry.name)) {
          const rel = '/' + path.relative(publicRoot, full).split(path.sep).join('/');
          urlSet.add(rel);
        }
      }
    };
    walkFonts(fontsDir);
  }

  const files = [];
  const missingFiles = [];

  for (const urlPath of urlSet) {
    const decodedRel = decodeURIComponent(urlPath).replace(/^\/+/, '');
    const fullPath = path.resolve(publicRoot, decodedRel);
    let exists = false;
    let size = 0;

    if (fullPath.startsWith(publicRoot + path.sep)) {
      try {
        // fs.statSync follows symlinks and throws on broken symlinks!
        const stat = fs.statSync(fullPath);
        if (stat.isFile() && stat.size > 0) {
          exists = true;
          size = stat.size;
        }
      } catch {
        exists = false;
      }
    }

    if (!exists) missingFiles.push(urlPath);
    files.push({
      url: urlPath,
      name: path.basename(decodedRel),
      category: classifyMediaCategory(decodedRel),
      exists,
      size,
    });
  }

  return {
    ok: missingFiles.length === 0,
    showId: pack.id,
    showName: pack.name,
    helperVersion: HELPER_VERSION,
    totalFiles: files.length,
    verifiedFiles: files.length - missingFiles.length,
    missingFiles,
    files,
  };
}

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
}

export function createMediaHelperServer(publicRoot = DEFAULT_PUBLIC_ROOT) {
  const allowedPrefixes = ['/shows/', '/sfx/', '/endgame/', '/assets/', '/trailers/', '/fonts/', '/vendor/', '/titlecards/'];

  return http.createServer((req, res) => {
    setCors(res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      res.end('Method Not Allowed');
      return;
    }

    const url = new URL(req.url || '/', `http://${HOST}:${DEFAULT_MEDIA_PORT}`);

    if (url.pathname === '/health') {
      let shows = [];
      try {
        const showsDir = path.join(publicRoot, 'shows');
        shows = fs
          .readdirSync(showsDir, { withFileTypes: true })
          .filter((d) => d.isDirectory() && fs.existsSync(path.join(showsDir, d.name, 'show.json')))
          .map((d) => d.name);
      } catch {
        shows = [];
      }
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(
        JSON.stringify({
          ok: true,
          app: 'rankingnw-media-helper',
          version: HELPER_VERSION,
          publicRoot,
          shows,
        })
      );
      return;
    }

    if (url.pathname === '/manifest') {
      const showId = url.searchParams.get('show') || 'standard';
      const manifest = buildShowManifestOnDisk(publicRoot, showId);
      res.writeHead(manifest.error ? 404 : 200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify(manifest));
      return;
    }

    if (!allowedPrefixes.some((prefix) => url.pathname.startsWith(prefix))) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    let relPath;
    try {
      relPath = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    } catch {
      res.writeHead(400);
      res.end('Bad path');
      return;
    }

    const filePath = path.resolve(publicRoot, relPath);
    if (filePath !== publicRoot && !filePath.startsWith(publicRoot + path.sep)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME[ext] || 'application/octet-stream';
      const total = stat.size;
      const range = req.headers.range;

      res.setHeader('Content-Type', contentType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=3600');

      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
        if (!match) {
          res.writeHead(416, { 'Content-Range': `bytes */${total}` });
          res.end();
          return;
        }
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
          res.writeHead(416, { 'Content-Range': `bytes */${total}` });
          res.end();
          return;
        }
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Content-Length': end - start + 1,
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }

      res.writeHead(200, { 'Content-Length': total });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(filePath).pipe(res);
    });
  });
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  const server = createMediaHelperServer(DEFAULT_PUBLIC_ROOT);
  server.listen(DEFAULT_MEDIA_PORT, HOST, () => {
    console.log(
      `[rankingnw-media] v${HELPER_VERSION} serving ${DEFAULT_PUBLIC_ROOT} on http://${HOST}:${DEFAULT_MEDIA_PORT}`
    );
  });
}
