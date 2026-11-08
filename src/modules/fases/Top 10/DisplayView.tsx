"use client";
import React from 'react';
import type { FaseCommonProps } from '@/types/fases';
import { Top10State } from '@/modules/top10/types';
import Top10Display from '@/components/top10/Top10Display';
import { safeJsonParse } from '@/lib/jsonUtils';
import { motherfileService } from '@/lib/pocketbase';

import { TOP10_SLIDES } from '@/show/content';

const EMPTY_TOP10_STATE: Top10State = {
  allPlayerNames: [],
  currentFase: '',
  currentQuestion: { questionIndex: 0, phase: 'intro', votes: [], results: [] },
};

const DisplayView: React.FC<FaseCommonProps> = ({ moduleStateJson, faseKey, sessionId, mediaUrl: passedMediaUrl, allPlayerNames }) => {
  // Trailer slot → return null, let media overlay play the video
  if (!faseKey || faseKey === '17/01') return null;

  // Look up hardcoded slide data
  const slide = TOP10_SLIDES[faseKey];
  if (!slide) return null;

  // Use hardcoded image with theme resolver, or fall back to passed media
  const hardcodedMediaUrl = slide.image ? motherfileService.fileUrl(slide.image) : (passedMediaUrl || '');
  const parsed = safeJsonParse<Top10State>(moduleStateJson);
  const qIdx = parseInt(faseKey.split('/')[1] || '0', 10);
  const isCurrentFase = !!parsed && parsed.currentFase === faseKey && (parsed.currentQuestion?.questionIndex === qIdx || !parsed.currentQuestion?.questionIndex);

  // If state belongs to a different slide/faseKey, reset votes for this fresh slide
  const state: Top10State = isCurrentFase
    ? parsed
    : {
        ...EMPTY_TOP10_STATE,
        currentFase: faseKey,
        currentQuestion: {
          questionIndex: qIdx,
          phase: 'voting',
          votes: [],
          results: [],
        },
        allPlayerNames: (allPlayerNames && allPlayerNames.length > 0) ? allPlayerNames : (parsed?.allPlayerNames || []),
      };

  if (allPlayerNames && allPlayerNames.length > 0) {
    state.allPlayerNames = allPlayerNames;
  }

  return <Top10Display
    key={faseKey}
    state={state}
    heading={slide.heading}
    mediaUrl={hardcodedMediaUrl}
    faseKey={faseKey}
    sessionId={sessionId}
  />;
};

export default DisplayView;
