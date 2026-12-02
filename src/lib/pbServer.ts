import PocketBase, { type SendOptions } from 'pocketbase';
import { resolveConfiguredPocketBaseUrl } from './pocketbaseUrl.mjs';
import { authenticatePocketBaseAdmin } from './pbAdminAuth.ts';

let serverPb: PocketBase | null = null;
let reauthInFlight: Promise<void> | null = null;

export function resolveServerPocketBaseUrl(): string {
  const envUrl = resolveConfiguredPocketBaseUrl(process.env.NEXT_PUBLIC_PB_URL, process.env.NEXT_PUBLIC_POCKETBASE_URL);
  if (envUrl) {
    return envUrl;
  }
  return 'https://pb.pinkmilk.eu';
}

export function isPocketBaseAuthError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: unknown }).status;
  return status === 401 || status === 403;
}

function isAuthPath(path: string): boolean {
  return path.includes('/auth-with-password') || path.includes('/auth-refresh');
}

async function authenticateAdmin(pb: PocketBase): Promise<void> {
  const adminEmail = process.env.PB_ADMIN_EMAIL;
  const adminPassword = process.env.PB_ADMIN_PASSWORD;

  // Prefer active password auth against the current PocketBase instance
  if (adminEmail && adminPassword) {
    try {
      await authenticatePocketBaseAdmin(pb, adminEmail, adminPassword);
      console.log('[pbServer] Admin auth successful with password');
      return;
    } catch (err) {
      console.warn('[pbServer] Password authentication failed, checking token fallback:', err);
    }
  }

  const adminToken = process.env.PB_ADMIN_TOKEN;
  if (adminToken) {
    pb.authStore.save(adminToken, null);
    return;
  }

  throw new Error('Missing PB admin credentials. Set PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD.');
}

async function ensureAuthenticated(pb: PocketBase, force = false): Promise<void> {
  if (!force && pb.authStore.isValid) {
    return;
  }
  if (!reauthInFlight) {
    reauthInFlight = (async () => {
      if (force) {
        pb.authStore.clear();
      }
      await authenticateAdmin(pb);
    })().finally(() => {
      reauthInFlight = null;
    });
  }
  await reauthInFlight;
}

export function attachAutoReauth(
  pb: PocketBase,
  reauthenticate: (client: PocketBase) => Promise<void>
): PocketBase {
  const tagged = pb as PocketBase & { __rankingAutoReauthAttached?: boolean };
  if (tagged.__rankingAutoReauthAttached) return pb;

  const originalSend = pb.send.bind(pb);
  pb.send = async function wrappedSend<T = unknown>(path: string, reqConfig: SendOptions): Promise<T> {
    try {
      return await originalSend<T>(path, reqConfig);
    } catch (err) {
      if (!isAuthPath(path) && isPocketBaseAuthError(err)) {
        console.warn(`[pbServer] PocketBase rejected auth (${(err as { status?: number }).status}) on ${path}; re-authenticating once...`);
        await reauthenticate(pb);
        // Refresh Authorization header if caller had passed one, then retry once
        const nextConfig: SendOptions = { ...reqConfig };
        if (nextConfig.headers && typeof nextConfig.headers === 'object') {
          const nextHeaders = { ...(nextConfig.headers as Record<string, string>) };
          delete nextHeaders.Authorization;
          delete nextHeaders.authorization;
          nextConfig.headers = nextHeaders;
        }
        return await originalSend<T>(path, nextConfig);
      }
      throw err;
    }
  };

  tagged.__rankingAutoReauthAttached = true;
  return pb;
}

export async function getServerPocketBase(): Promise<PocketBase> {
  const baseUrl = resolveServerPocketBaseUrl();

  if (!serverPb) {
    serverPb = attachAutoReauth(new PocketBase(baseUrl), (client) => ensureAuthenticated(client, true));
  }

  // Always re-authenticate if token is missing or invalid
  await ensureAuthenticated(serverPb, false);

  return serverPb;
}
