// RankingEngine show packs.
//
// Every show lives in public/shows/<id>/:
//   show.json  — name, colours, logo, trailer, every heading/question per fase, finale cards,
//                Krakende Karakters traits, legacy media aliases
//   media/     — all images and videos for that show
//
// The engine never names a show. It reads the session's chosen show (headings._variant)
// and resolves all text and media through that show's pack.
//
// Adding a show (Easter, Shell, ...): create public/shows/<id>/ and add one import below.
import halloween from '../public/shows/halloween/show.json' with { type: 'json' };
import standard from '../public/shows/standard/show.json' with { type: 'json' };
import christmas from '../public/shows/christmas/show.json' with { type: 'json' };

export interface ShowHeading {
  heading: string;
  image: string;
  /** Themed particles (emoji) for motion-graphic titles, e.g. ["🍺","🥂"]. */
  particles?: string[];
  /** Render this fase as a coded motion-graphic title ("B" Gameshow / "C" Night) instead of its video. */
  motion?: 'B' | 'C';
  /**
   * Round opener: the show's shared logo trailer (`image`) plays, then this title is built in code
   * and holds until the presenter moves on. The trailer file is fixed by the pack (session edits can't swap it).
   */
  roundTitle?: ShowRoundTitle;
}

export interface ShowRoundTitle {
  /** Small line above the title, e.g. "Ranking the Starzzz". */
  label: string;
  title: string;
  /** Line under the title, e.g. "Even lekker opwarmen". */
  subtitle?: string;
}

export interface ShowFinaleCard {
  id: string;
  name: string;
  image: string;
  line1: string;
  line2: string;
  color?: string;
}

export interface ShowPack {
  id: string;
  name: string;
  emoji: string;
  /** Which look the engine uses: "creepy" (Halloween) or "classic" (original Ranking). */
  branding: 'creepy' | 'classic';
  colors: { theme: string; accent: string; glow: string; background: string };
  logo: string;
  trailer: string;
  /** Classic look: the video shown on the final end card. */
  endCard?: string;
  /** Coded motion-graphic titles: font and soundtrack (file in media/). */
  motionTitles?: { font: string; soundtrack: string };
  /** Music that plays on the presenter under a round title (continues the logo trailer's soundtrack). */
  roundTitleMusic?: string;
  headings: Record<string, ShowHeading>;
  finaleCards: ShowFinaleCard[];
  /** Old media names that sessions may still have saved, mapped to files in this pack. */
  aliases: Record<string, string>;
  /** Krakende Karakters trait sets. */
  krakende: { positive: ShowTrait[]; negative: ShowTrait[] };
}

export interface ShowTrait {
  id: string;
  nl: string;
  en: string;
  line1?: string;
  line2?: string;
}

const PACK_LIST = [halloween, standard, christmas] as ShowPack[];

export const SHOW_PACKS: Record<string, ShowPack> = Object.fromEntries(PACK_LIST.map((p) => [p.id, p]));

/** The show used when a session has not chosen one. */
export const DEFAULT_SHOW_ID = 'halloween';

export function listShowPacks(): ShowPack[] {
  return PACK_LIST;
}

export function isShowId(id: unknown): id is string {
  return typeof id === 'string' && id in SHOW_PACKS;
}

export function showIdFromHostname(hostname?: string): string | null {
  if (!hostname) return null;
  const h = hostname.toLowerCase();
  if (h.includes('kerst') || h.includes('christmas')) return 'christmas';
  if (h.includes('halloween') || h.includes('creepy')) return 'halloween';
  return null;
}

/** Read the chosen show from a session's headings (JSON string or object). */
export function showIdFromHeadings(headings: unknown, hostname?: string): string {
  let obj: unknown = headings;
  if (typeof headings === 'string') {
    try {
      obj = JSON.parse(headings || '{}');
    } catch {
      obj = null;
    }
  }
  const v = obj && typeof obj === 'object' ? (obj as Record<string, unknown>)._variant : undefined;
  if (isShowId(v)) return v;
  return showIdFromHostname(hostname) ?? DEFAULT_SHOW_ID;
}

export function getShowPack(id?: string | null): ShowPack {
  return (id && SHOW_PACKS[id]) || SHOW_PACKS[DEFAULT_SHOW_ID];
}

/** Map an old saved media name to the pack's file name (case-insensitive, extension optional). */
export function resolveAlias(pack: ShowPack, name: string): string {
  const lower = name.toLowerCase();
  const stem = (f: string) => f.toLowerCase().replace(/\.[^/.]+$/, '');
  for (const [from, to] of Object.entries(pack.aliases)) {
    if (from.toLowerCase() === lower) return to;
  }
  // Names saved without (or with another) extension, e.g. "verliefd" for "verliefd.webp"
  for (const [from, to] of Object.entries(pack.aliases)) {
    if (stem(from) === stem(name)) return to;
  }
  return name;
}

/**
 * Public URL for a media name in a show.
 * - full URLs and absolute paths are returned as-is
 * - bare file names resolve to /shows/<id>/media/<file>
 */
export function showMediaUrl(name: string | null | undefined, showId?: string | null): string {
  if (!name) return '';
  const clean = name.trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean) || clean.startsWith('/')) return clean;
  const pack = getShowPack(showId);
  const file = resolveAlias(pack, clean);
  return `/shows/${pack.id}/media/${encodeURIComponent(file)}`;
}

/** Finale cards with their image resolved to a URL. */
export function getFinaleCards(showId?: string | null): ShowFinaleCard[] {
  const pack = getShowPack(showId);
  return pack.finaleCards.map((c) => ({ ...c, image: showMediaUrl(c.image, pack.id) }));
}

/** Every media URL a show uses — for preloading before the show. */
export function listShowMedia(showId?: string | null): string[] {
  const pack = getShowPack(showId);
  const names = new Set<string>([pack.logo, pack.trailer, pack.endCard ?? '', pack.motionTitles?.soundtrack ?? '', pack.roundTitleMusic ?? '']);
  for (const h of Object.values(pack.headings)) if (h.image) names.add(h.image);
  for (const c of pack.finaleCards) names.add(c.image);
  return [...names].filter(Boolean).map((n) => showMediaUrl(n, pack.id));
}

/**
 * Session headings after choosing a show. Switching to a different show drops the
 * previous show's per-fase edits (so its questions and media don't leak into the new show);
 * session metadata keys (starting with "_") are kept.
 */
export function headingsForShow(headings: Record<string, unknown> | null | undefined, showId: string): Record<string, unknown> {
  const current = headings || {};
  const sameShow = current._variant === showId;
  const next: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(current)) {
    if (sameShow || k.startsWith('_')) next[k] = v;
  }
  next._variant = showId;
  return next;
}

/** Motion-graphic title settings for a fase, or null when the fase plays its video. */
export function getMotionTitle(showId: string | null | undefined, faseKey: string | null | undefined) {
  if (!faseKey) return null;
  const pack = getShowPack(showId);
  const h = pack.headings[faseKey];
  if (!h?.motion || !pack.motionTitles) return null;
  return {
    look: h.motion,
    particles: h.particles ?? [],
    font: pack.motionTitles.font,
    soundtrackUrl: showMediaUrl(pack.motionTitles.soundtrack, pack.id),
  };
}

/** Round-opener title for a fase (shown after the logo trailer), or null when the fase has none. */
export function getRoundTitle(showId: string | null | undefined, faseKey: string | null | undefined) {
  if (!faseKey) return null;
  const pack = getShowPack(showId);
  const h = pack.headings[faseKey];
  if (!h?.roundTitle) return null;
  return {
    ...h.roundTitle,
    musicUrl: pack.roundTitleMusic ? showMediaUrl(pack.roundTitleMusic, pack.id) : '',
  };
}
