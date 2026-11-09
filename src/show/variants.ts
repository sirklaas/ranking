// Show selection for the UI. All content comes from the RankingEngine show packs
// in public/shows/<id>/show.json — nothing show-specific is defined here.
import { listShowPacks, getShowPack, isShowId, showIdFromHostname, type ShowPack } from '../../rankingengine/packs.ts';

export type ShowVariantId = string;

export interface ShowVariant {
  id: ShowVariantId;
  name: string;
  badgeEmoji: string;
  themeColor: string;
  accentColor: string;
  glowColor: string;
  bgGradient: string;
  trailerUrl: string;
  logoUrl: string;
}

const toVariant = (p: ShowPack): ShowVariant => ({
  id: p.id,
  name: p.name,
  badgeEmoji: p.emoji,
  themeColor: p.colors.theme,
  accentColor: p.colors.accent,
  glowColor: p.colors.glow,
  bgGradient: p.colors.background,
  trailerUrl: `/shows/${p.id}/media/${p.trailer}`,
  logoUrl: `/shows/${p.id}/media/${p.logo}`,
});

export const SHOW_VARIANTS: Record<ShowVariantId, ShowVariant> = Object.fromEntries(
  listShowPacks().map((p) => [p.id, toVariant(p)]),
);

export const detectVariantFromHostname = showIdFromHostname;

export function getShowVariant(variantId?: string | null, hostname?: string): ShowVariant {
  if (isShowId(variantId)) return SHOW_VARIANTS[variantId];
  return toVariant(getShowPack(showIdFromHostname(hostname)));
}

export function getAllVariants(): ShowVariant[] {
  return listShowPacks().map(toVariant);
}
