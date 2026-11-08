import { TOP3_SLIDES as HALLOWEEN_TOP3, TOP10_SLIDES as HALLOWEEN_TOP10 } from '../../Halloween/Code/slides.ts';
import { ENDGAME_HALLOWEEN_CARDS } from '../../Halloween/Code/finale.ts';
import { ENDGAME_STANDARD_CARDS } from '../modules/fases/De Finale/20-01/endgameData.ts';
import type { EndgameCard } from '../modules/fases/De Finale/20-01/endgameData.ts';

export type ShowVariantId = 'halloween' | 'standard' | 'christmas';

export interface ShowSlide {
  heading: string;
  image: string;
}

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
  top3Slides: Record<string, ShowSlide>;
  top10Slides: Record<string, ShowSlide>;
  finaleCards: EndgameCard[];
}

export const STANDARD_TOP3_SLIDES: Record<string, ShowSlide> = {
  '10/05': { heading: 'Wie wordt er echt heel erg snel verliefd', image: 'verliefd.webp' },
  '10/06': { heading: 'Wie is de ideale schoonzoon of -zus?', image: 'schoonzoon.webp' },
  '10/07': { heading: 'Je vliegtuig stort neer in de Andes. /n Wie eet je als eerste op ?', image: 'andes.webp' },
  '10/08': { heading: 'Wie zou je absoluut niet /n op je kinderen laten passen?', image: 'kinderen.webp' },
  '10/09': { heading: 'Wie heeft de meeste crypto\'s', image: 'crypto.webp' },
  '10/10': { heading: 'Wie is de grootste aansteller?', image: 'cry.webp' },
  '10/11': { heading: 'Wie maakt als eerste een /n OnlyFans account?', image: 'only.webp' },
  '10/12': { heading: 'Wie moet je zeker geen geheim vertellen?', image: 'geheim.webp' },
  '10/13': { heading: 'Wie zou je meenemen naar een parenclub?', image: 'parenclub.webp' },
};

export const STANDARD_TOP10_SLIDES: Record<string, ShowSlide> = {
  '17/01': { heading: 'Top 10', image: 'Top10.mp4' },
  '17/05': { heading: 'Je hebt een pijnlijke pukkel op je bil. /n Wie mag hem voor je uitknijpen?', image: 'pukkel.webp' },
  '17/06': { heading: 'Wie denkt dat ie always gelijk heeft?', image: 'right.webp' },
  '17/07': { heading: 'Wie doet tegen betaling de naakte fotoshoot /n van het Perfecte Plaatje?', image: 'plaatje.webp' },
  '17/08': { heading: 'Wie kan 40 dagen zonder sex?', image: '40dagen.webp' },
  '17/09': { heading: 'Wie kan absoluut niet tegen kritiek?', image: 'echt.webp' },
  '17/10': { heading: 'Wie is de ideale schoonzoon of -dochter?', image: 'schoonzoon.webp' },
  '17/11': { heading: 'Wie maakt de allerlelijkste Selfies ?', image: 'selfie.webp' },
  '17/12': { heading: 'Wie is het meest verslaafd aan Social Media?', image: 'socials.webp' },
  '17/13': { heading: 'Wie krijgt de meeste bekeuringen?', image: 'verlies.webp' },
  '17/14': { heading: 'Jullie doen mee met Temptation Island. /n Wie heeft als eerste iemand tussen de lakens?', image: 'plaatje.webp' },
};

export const CHRISTMAS_FINALE_CARDS: EndgameCard[] = [
  { id: 'kerstman', name: 'De Kerstman', image: '/Merry/merry-christmas-ranking-show-logo-blue-gold.png', line1: 'Lekker', line2: '5 munten extra', color: '#16a34a' },
  { id: 'grinch', name: 'De Grinch', image: '/Merry/merry-christmas-ranking-show-logo-blue-gold.png', line1: 'Jammer', line2: 'jullie halveren', color: '#dc2626' },
  { id: 'rudolph', name: 'Rudolph', image: '/Merry/merry-christmas-ranking-show-logo-blue-gold.png', line1: 'Krijg 1 munt', line2: 'van elk team', color: '#ca8a04' },
  { id: 'engel', name: 'Kerstengel', image: '/Merry/merry-christmas-ranking-show-logo-blue-gold.png', line1: 'Geef 1 munt', line2: 'aan elk team', color: '#eab308' },
  { id: 'sneeuwpop', name: 'Sneeuwpop', image: '/Merry/merry-christmas-ranking-show-logo-blue-gold.png', line1: 'Lever', line2: '3 munten in', color: '#0284c7' },
  { id: 'scrooge', name: 'Scrooge', image: '/Merry/merry-christmas-ranking-show-logo-blue-gold.png', line1: 'Lekker', line2: 'jullie verdubbelen', color: '#9333ea' },
  { id: 'feestganger', name: 'Feestganger', image: '/Merry/merry-christmas-ranking-show-logo-blue-gold.png', line1: 'Pak 2 munten', line2: 'van de leider', color: '#f97316' },
  { id: 'chefkok', name: 'Chefkok', image: '/Merry/merry-christmas-ranking-show-logo-blue-gold.png', line1: 'Iedereen', line2: '+1 feestmunt', color: '#10b981' },
];

export const SHOW_VARIANTS: Record<ShowVariantId, ShowVariant> = {
  halloween: {
    id: 'halloween',
    name: 'Creepy Ranking (Halloween)',
    badgeEmoji: '🎃',
    themeColor: '#ff7518',
    accentColor: '#8a2be2',
    glowColor: 'rgba(255, 117, 24, 0.4)',
    bgGradient: 'radial-gradient(ellipse at top, #2d0a3d 0%, #0d0115 100%)',
    trailerUrl: '/Halloween/Video/trailercreepy.m4v',
    logoUrl: '/assets/ranking_logo.webp',
    top3Slides: HALLOWEEN_TOP3,
    top10Slides: HALLOWEEN_TOP10,
    finaleCards: ENDGAME_HALLOWEEN_CARDS,
  },
  standard: {
    id: 'standard',
    name: 'RankingNW Standaard',
    badgeEmoji: '🌟',
    themeColor: '#f59e0b',
    accentColor: '#3b82f6',
    glowColor: 'rgba(245, 158, 11, 0.4)',
    bgGradient: 'radial-gradient(ellipse at top, #1e1b4b 0%, #050515 100%)',
    trailerUrl: '/trailers/Trailers/Top3.mp4',
    logoUrl: '/assets/ranking_logo.webp',
    top3Slides: STANDARD_TOP3_SLIDES,
    top10Slides: STANDARD_TOP10_SLIDES,
    finaleCards: ENDGAME_STANDARD_CARDS,
  },
  christmas: {
    id: 'christmas',
    name: 'Merry Christmas Ranking',
    badgeEmoji: '🎄',
    themeColor: '#22c55e',
    accentColor: '#ef4444',
    glowColor: 'rgba(34, 197, 94, 0.4)',
    bgGradient: 'radial-gradient(ellipse at top, #064e3b 0%, #022c22 100%)',
    trailerUrl: '/Merry/merry-christmas-ranking-show-trailer.mp4',
    logoUrl: '/Merry/merry-christmas-ranking-show-logo-blue-gold.png',
    top3Slides: STANDARD_TOP3_SLIDES,
    top10Slides: STANDARD_TOP10_SLIDES,
    finaleCards: CHRISTMAS_FINALE_CARDS,
  },
};

export function detectVariantFromHostname(hostname?: string): ShowVariantId | null {
  if (!hostname) return null;
  const h = hostname.toLowerCase();
  if (h.includes('kerst') || h.includes('christmas')) return 'christmas';
  if (h.includes('halloween') || h.includes('creepy')) return 'halloween';
  return null;
}

export function getShowVariant(variantId?: string | null, hostname?: string): ShowVariant {
  if (variantId === 'standard' || variantId === 'christmas' || variantId === 'halloween') {
    return SHOW_VARIANTS[variantId];
  }
  const detected = detectVariantFromHostname(hostname);
  if (detected) {
    return SHOW_VARIANTS[detected];
  }
  // Default to Halloween as the primary active show
  return SHOW_VARIANTS.halloween;
}

export function getAllVariants(): ShowVariant[] {
  return [SHOW_VARIANTS.halloween, SHOW_VARIANTS.standard, SHOW_VARIANTS.christmas];
}
