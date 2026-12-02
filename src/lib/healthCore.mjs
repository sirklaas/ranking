// Pure health maths: sliding windows and traffic-light grades for RankingNW.

export function createWindow(spanMs) {
  let items = [];
  const prune = (now) => {
    items = items.filter((i) => now - i.t < spanMs);
  };
  return {
    add(v, now = Date.now()) {
      items.push({ t: now, v });
      prune(now);
    },
    values(now = Date.now()) {
      prune(now);
      return items.map((i) => i.v);
    },
    count(now = Date.now()) {
      prune(now);
      return items.length;
    },
    rate(now = Date.now()) {
      prune(now);
      return items.length / (spanMs / 1000);
    },
    p95(now = Date.now()) {
      prune(now);
      if (!items.length) return null;
      const sorted = items.map((i) => i.v).sort((a, b) => a - b);
      return sorted[Math.ceil(0.95 * sorted.length) - 1];
    },
  };
}

const LOWER = {
  eventLoopLagMs: [50, 200],
  pbPingMs: [150, 500],
  rttMs: [150, 500],
  rssMb: [1024, 1536],
  failedWrites1m: [1, 5],
};

const HIGHER = { activeRatio: [0.9, 0.7] };

export function grade(metric, value) {
  if (value === null || value === undefined || Number.isNaN(value)) return 'bad';
  if (metric in LOWER) {
    const [ok, busy] = LOWER[metric];
    return value < ok ? 'ok' : value < busy ? 'busy' : 'bad';
  }
  if (metric in HIGHER) {
    const [ok, busy] = HIGHER[metric];
    return value >= ok ? 'ok' : value >= busy ? 'busy' : 'bad';
  }
  return 'ok';
}

export function worst(grades) {
  return grades.includes('bad') ? 'bad' : grades.includes('busy') ? 'busy' : 'ok';
}

export function createPeak(spanMs) {
  let items = [];
  return {
    add(v, now = Date.now()) {
      items.push({ t: now, v });
      items = items.filter((i) => now - i.t < spanMs);
    },
    max(now = Date.now()) {
      items = items.filter((i) => now - i.t < spanMs);
      return items.length ? Math.max(...items.map((i) => i.v)) : 0;
    },
  };
}

function normalizeIp(raw) {
  if (!raw) return '';
  const first = String(raw).split(',')[0].trim();
  return first.replace(/^::ffff:/i, '');
}

function isPrivateOrLocalIp(ip) {
  if (!ip || ip === 'local' || ip === '127.0.0.1' || ip === '::1') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.')) return true;
  const m = ip.match(/^172\.(\d+)\./);
  if (m) {
    const octet = Number(m[1]);
    if (octet >= 16 && octet <= 31) return true;
  }
  return false;
}

export function extractClientIp(headers) {
  if (!headers) return 'local';
  const get = (name) =>
    typeof headers.get === 'function' ? headers.get(name) : headers[name] || headers[name.toLowerCase()];
  const ip =
    normalizeIp(get('cf-connecting-ip')) ||
    normalizeIp(get('x-forwarded-for')) ||
    normalizeIp(get('x-real-ip'));
  return ip || 'local';
}

/**
 * Classifies a connected phone as 'wifi' (same venue NAT/LAN as presenter) or 'mobile' (4G/5G carrier).
 * Works on iOS Safari (no navigator.connection) via presenter public IP comparison, and honors explicit hints.
 */
export function classifyPhoneNetwork(client, presenterIp) {
  const hint =
    client?.hint === 'mobile' || client?.hint === 'cellular'
      ? 'mobile'
      : client?.hint === 'wifi'
      ? 'wifi'
      : '';
  if (hint === 'mobile') return 'mobile';
  if (hint === 'wifi') return 'wifi';

  const ip = normalizeIp(client?.ip);
  const pIp = normalizeIp(presenterIp);
  if (ip && pIp) {
    if (ip === pIp) return 'wifi';
    if (isPrivateOrLocalIp(ip) && isPrivateOrLocalIp(pIp)) return 'wifi';
    return 'mobile';
  }
  if (ip && isPrivateOrLocalIp(ip)) return 'wifi';
  return 'unknown';
}
