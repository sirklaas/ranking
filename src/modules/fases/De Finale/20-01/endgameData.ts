export interface EndgameCard {
  id: string;
  name: string;
  image: string;
  line1: string;
  line2: string;
  color?: string;
}

import { getFinaleCards, getShowPack, showMediaUrl } from '../../../../../rankingengine/packs.ts';

// Finale cards are show content: public/shows/<id>/show.json → "finaleCards".
export const getEndgameCards = (showId?: string | null): EndgameCard[] => getFinaleCards(showId);

// The finale intro video: the show's 20/01 media, else its trailer.
export const getFinaleTrailerUrl = (showId?: string | null): string => {
  const pack = getShowPack(showId);
  return showMediaUrl(pack.headings['20/01']?.image || pack.trailer, pack.id);
};

// Fixed sets for preview pages
export const ENDGAME_HALLOWEEN_CARDS: EndgameCard[] = getFinaleCards('halloween');
export const ENDGAME_STANDARD_CARDS: EndgameCard[] = getFinaleCards('standard');

export interface EndgameState {
  selectedCard: string | null;
  playbackState: 'trailer' | 'grid' | 'paused' | 'playing' | 'finished' | 'endtitle';
  usedCards: string[];
  teamSelections?: Record<number, string>;
  revealedCards?: string[];
  timestamp?: number;
}

export const DEFAULT_ENDGAME_STATE: EndgameState = {
  selectedCard: null,
  playbackState: 'trailer',
  usedCards: [],
  teamSelections: {},
  revealedCards: [],
};
