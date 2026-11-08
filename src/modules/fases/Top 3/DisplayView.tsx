"use client";
import React from 'react';
import type { FaseCommonProps } from '@/types/fases';
import { Top3State } from '@/modules/top3/types';
import Top3Display from '@/components/top3/Top3Display';
import { safeJsonParse } from '@/lib/jsonUtils';
import { motherfileService } from '@/lib/pocketbase';

import { TOP3_SLIDES } from '@/show/content';

const EMPTY_TOP3_STATE: Top3State = {
  allPlayerNames: [],
  currentFase: '',
  currentQuestion: { questionIndex: 0, phase: 'voting', votes: [], results: [] },
};

const DisplayView: React.FC<FaseCommonProps> = ({ moduleStateJson, faseKey, allPlayerNames }) => {
  // Trailer slot → return null, let media overlay play the video
  if (!faseKey || faseKey === '10/01') return null;

  // Look up hardcoded slide data
  const slide = TOP3_SLIDES[faseKey];
  if (!slide) return null;

  const hardcodedMediaUrl = motherfileService.fileUrl(slide.image);
  const state = safeJsonParse<Top3State>(moduleStateJson) ?? { ...EMPTY_TOP3_STATE, currentFase: faseKey };
  if (allPlayerNames && allPlayerNames.length > 0) {
    state.allPlayerNames = allPlayerNames;
  }

  return <Top3Display state={state} heading={slide.heading} mediaUrl={hardcodedMediaUrl} faseKey={faseKey} />;
};

export default DisplayView;
