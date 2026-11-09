"use client";
import React from 'react';
import type { FaseCommonProps } from '@/types/fases';
import { Top3State } from '@/modules/top3/types';
import Top3Display from '@/components/top3/Top3Display';
import { safeJsonParse } from '@/lib/jsonUtils';

const EMPTY_TOP3_STATE: Top3State = {
  allPlayerNames: [],
  currentFase: '',
  currentQuestion: { questionIndex: 0, phase: 'voting', votes: [], results: [] },
};

const DisplayView: React.FC<FaseCommonProps> = ({ moduleStateJson, faseKey, allPlayerNames, heading, mediaUrl }) => {
  // Trailer slot → return null, let media overlay play the video
  if (!faseKey || faseKey === '10/01') return null;
  // Only the question slides (xx/05 and up) are rendered here
  if (parseInt(faseKey.split('/')[1] || '0', 10) < 5) return null;

  const state = safeJsonParse<Top3State>(moduleStateJson) ?? { ...EMPTY_TOP3_STATE, currentFase: faseKey };
  if (allPlayerNames && allPlayerNames.length > 0) {
    state.allPlayerNames = allPlayerNames;
  }

  return <Top3Display state={state} heading={heading} mediaUrl={mediaUrl} faseKey={faseKey} />;
};

export default DisplayView;
