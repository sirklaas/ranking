#!/usr/bin/env node
/**
 * Full Isolated Rehearsal Suite for RankingNW (Phase 6 Verification).
 * Starts disposable local PocketBase fixture (127.0.0.1:18191), MacBook Media Helper (127.0.0.1:4322),
 * and Next.js server (127.0.0.1:3168), verifies cold-start Pre-Presenter readiness with external
 * domains blocked, and runs full 6-phone Jef rehearsals across `standard`, `halloween`, and `christmas`.
 *
 * SAFETY: Never connects to production pb.pinkmilk.eu.
 */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

function resolvePlaywrightModule() {
  const candidates = [
    process.env.PLAYWRIGHT_MODULE,
    'playwright',
    '/Users/mac/GitHubLocal/kaas/node_modules/playwright',
    '/Users/mac/GitHubLocal/Bingo /node_modules/playwright',
  ].filter(Boolean);
  for (const c of candidates) {
    try {
      return require.resolve(c);
    } catch {}
  }
  throw new Error('Playwright not found. Set PLAYWRIGHT_MODULE=/path/to/playwright');
}

function resolveBrowserExecutable(pwPath) {
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH) return process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  try {
    const { chromium } = require(pwPath);
    const bundled = chromium.executablePath();
    if (bundled && fs.existsSync(bundled)) return bundled;
  } catch {}
  const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (fs.existsSync(macChrome)) return macChrome;
  return undefined;
}

async function waitHttpOk(url, label, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timed out waiting for ${label} at ${url}`);
}

const children = [];
function spawnBg(cmd, args, env = {}) {
  const child = spawn(cmd, args, {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  // Always drain stderr so child pipes never fill the 64KB OS buffer and block the server event loop!
  child.stderr?.on('data', (chunk) => {
    const s = String(chunk);
    if (s.includes('Error:') || s.includes('EADDRINUSE')) process.stderr.write(s);
  });
  children.push(child);
  return child;
}

function cleanup() {
  for (const child of children) {
    try {
      child.kill('SIGTERM');
    } catch {}
  }
}
process.on('SIGINT', () => {
  cleanup();
  process.exit(130);
});
process.on('SIGTERM', () => {
  cleanup();
  process.exit(143);
});

const sets = (process.env.RANKING_SHOW_SETS || 'standard,halloween,christmas')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

(async () => {
  const pwModule = resolvePlaywrightModule();
  const browserExe = resolveBrowserExecutable(pwModule);
  console.log(`[rehearse] Using Playwright: ${pwModule}`);
  if (browserExe) console.log(`[rehearse] Browser binary: ${browserExe}`);

  try {
    console.log('[rehearse] Starting isolated PocketBase fixture (127.0.0.1:18191) + Media Helper (127.0.0.1:4322) + Next server (127.0.0.1:3168)...');
    spawnBg(process.execPath, ['tests/fixtures/jef-pocketbase.cjs']);
    spawnBg(process.execPath, ['scripts/local-media-server.mjs'], {
      RANKING_MEDIA_PORT: '4322',
    });

    const nextBin = path.join(ROOT, 'node_modules', '.bin', 'next');
    spawnBg(nextBin, ['dev', '--turbopack', '-H', '127.0.0.1', '-p', '3168'], {
      NEXT_PUBLIC_POCKETBASE_URL: 'http://127.0.0.1:18191',
      NEXT_PUBLIC_PB_URL: 'http://127.0.0.1:18191',
      POCKETBASE_URL: 'http://127.0.0.1:18191',
      PB_ADMIN_EMAIL: 'rehearsal@local',
      PB_ADMIN_PASSWORD: 'rehearsal-local-only',
    });

    await Promise.all([
      waitHttpOk('http://127.0.0.1:18191/api/collections/ranking/records', 'PocketBase fixture'),
      waitHttpOk('http://127.0.0.1:4322/health', 'MacBook Media Helper'),
      waitHttpOk('http://127.0.0.1:3168/api/health', 'Next.js app server'),
    ]);
    console.log('[rehearse] All 3 local services healthy on 127.0.0.1.');

    // Cold-start Pre-Presenter + blocked external domains check
    const { chromium } = require(pwModule);
    const browser = await chromium.launch({
      headless: true,
      ...(browserExe ? { executablePath: browserExe } : {}),
    });
    try {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const blocked = [];
      await ctx.route('**/*', (route) => {
        const raw = route.request().url();
        if (raw.startsWith('data:') || raw.startsWith('blob:')) return route.continue();
        const u = new URL(raw);
        if (u.hostname === '127.0.0.1') return route.continue();
        blocked.push(raw);
        return route.abort();
      });
      const prePage = await ctx.newPage();
      await prePage.goto('http://127.0.0.1:3168/pre-presenter?session=audience0000001');
      await prePage.getByText(/Media Helper.*ACTIEF|127\.0\.0\.1:4322/i).first().waitFor({ timeout: 15000 });
      for (const s of sets) {
        const mRes = await fetch(`http://127.0.0.1:4322/manifest?show=${encodeURIComponent(s)}`);
        const mJson = await mRes.json();
        if (!mJson.ok || mJson.missingFiles.length > 0) {
          throw new Error(`Manifest failed for ${s}: ${JSON.stringify(mJson.missingFiles)}`);
        }
      }
      if (blocked.some((u) => /fonts\.googleapis|fonts\.gstatic|qrserver|unpkg/i.test(u))) {
        throw new Error(`External dependency requested on cold Pre-Presenter load: ${blocked.join(', ')}`);
      }
      console.log(`[rehearse] PASS: Cold-start Pre-Presenter + MacBook Media Helper manifest verified for ${sets.join(', ')}`);
    } finally {
      await browser.close();
    }

    // Run full Jef rehearsal for each show set
    for (const showSet of sets) {
      console.log(`\n=== Running 6-Phone Jef Rehearsal for show pack: ${showSet} ===`);
      execFileSync(process.execPath, ['scripts/test-jef-phones.cjs'], {
        cwd: ROOT,
        stdio: 'inherit',
        env: {
          ...process.env,
          PLAYWRIGHT_MODULE: pwModule,
          ...(browserExe ? { PLAYWRIGHT_EXECUTABLE_PATH: browserExe } : {}),
          RANKING_TEST_URL: 'http://127.0.0.1:3168',
          RANKING_PB_FIXTURE_URL: 'http://127.0.0.1:18191/api/collections',
          RANKING_SHOW_SET: showSet,
        },
      });
    }

    console.log(`\n[rehearse] ALL ${sets.length} SHOW PACKS PASSED (${sets.join(', ')})!`);
  } finally {
    cleanup();
  }
})().catch((err) => {
  console.error('[rehearse] FAILED:', err);
  cleanup();
  process.exit(1);
});
