const ALLOWED_RETURN_HOSTS = new Set(['localhost', '127.0.0.1']);

export function isAllowedPhotoReturnUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  if (rawUrl.startsWith('/') && !rawUrl.startsWith('//')) return true;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (ALLOWED_RETURN_HOSTS.has(host)) return true;
    if (host === 'pinkmilk.eu' || host.endsWith('.pinkmilk.eu')) return true;
    if (host === 'dukowa.eu' || host.endsWith('.dukowa.eu')) return true;
    return false;
  } catch {
    return false;
  }
}

export interface PhotoAppLinkParams {
  sessionId: string;
  photocircle?: string | null;
  showName?: string | null;
  playerName?: string | null;
  teamNumber?: string | number | null;
  returnUrl?: string | null;
  returnLabel?: string;
}

/**
 * Builds a link to the universal TeamX Photo/Selfie App hosted on Leaseweb (never HostSlim/unpkg).
 * Defaults to `/photo/media.html` on the current Leaseweb origin unless NEXT_PUBLIC_PHOTO_APP_URL is configured.
 */
export function buildUniversalPhotoAppUrl(params: PhotoAppLinkParams): string {
  const basePath = process.env.NEXT_PUBLIC_PHOTO_APP_URL || '/photo/media.html';

  let photoShowId = params.sessionId || '';
  const pc = params.photocircle?.trim() || '';
  if (pc) {
    if (pc.includes('showId=')) {
      const m = pc.match(/showId=([a-zA-Z0-9_-]+)/);
      if (m) photoShowId = m[1];
    } else if (!pc.includes('http') && pc.length >= 5) {
      photoShowId = pc;
    }
  }

  const query = new URLSearchParams();
  if (photoShowId) query.set('showId', photoShowId);
  if (params.showName) query.set('showName', params.showName);
  if (params.playerName && params.playerName !== 'Speler') {
    query.set('playerName', params.playerName);
  }
  const cleanTeam = String(params.teamNumber ?? '').trim();
  if (cleanTeam && cleanTeam !== '0') {
    query.set('team', cleanTeam);
  }
  if (params.returnUrl && isAllowedPhotoReturnUrl(params.returnUrl)) {
    query.set('returnUrl', params.returnUrl);
  }
  query.set('returnLabel', params.returnLabel || 'Terug naar Ranking');

  const sep = basePath.includes('?') ? '&' : '?';
  return `${basePath}${sep}${query.toString()}`;
}
