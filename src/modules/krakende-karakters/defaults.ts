import { KrakendeTrait } from './types';
import { getShowPack, DEFAULT_SHOW_ID } from '../../../rankingengine/packs.ts';

// Trait lists are show content: they live in public/shows/<id>/show.json under "krakende".
export const getTraitsForVariant = (variant?: string | null): { positive: KrakendeTrait[]; negative: KrakendeTrait[] } =>
  getShowPack(variant).krakende;

// Back-compat aliases (default show)
export const DEFAULT_POSITIVE_TRAITS: KrakendeTrait[] = getShowPack(DEFAULT_SHOW_ID).krakende.positive;
export const DEFAULT_NEGATIVE_TRAITS: KrakendeTrait[] = getShowPack(DEFAULT_SHOW_ID).krakende.negative;
