"use client";
import React from 'react';
import type { FaseCommonProps } from '@/types/fases';
import { Top3State } from '@/modules/top3/types';
import * as top3Logic from '@/modules/top3/logic';
import Top3Player from '@/components/top3/Top3Player';
import { safeJsonParse } from '@/lib/jsonUtils';

const PlayerView: React.FC<FaseCommonProps> = ({ sessionId, moduleStateJson, onModuleStateJson, playerInfo, allPlayerNames, heading, mediaUrl, faseKey }) => {
  if (!sessionId || !playerInfo) return null;

  const parsed = safeJsonParse<Top3State>(moduleStateJson);
  const isQuestionFase = faseKey && faseKey !== '10/01';
  const defaultPhase = isQuestionFase ? 'voting' : 'intro';

  const state: Top3State = {
    allPlayerNames: Array.isArray(allPlayerNames) ? allPlayerNames : [],
    currentFase: faseKey || '',
    currentQuestion: { questionIndex: 0, phase: defaultPhase, votes: [], results: [] },
    ...(parsed || {}),
  };

  // On question slides, ensure phase is 'voting' if it's currently 'intro' or unset
  if (isQuestionFase && (!state.currentQuestion?.phase || state.currentQuestion.phase === 'intro')) {
    state.currentQuestion = {
      ...state.currentQuestion,
      phase: 'voting',
    };
  }

  if (!Array.isArray(state.allPlayerNames) || state.allPlayerNames.length < (allPlayerNames?.length || 0)) {
    state.allPlayerNames = Array.isArray(allPlayerNames) ? allPlayerNames : [];
  }

  if (!state.currentQuestion || typeof state.currentQuestion !== 'object') {
    state.currentQuestion = { questionIndex: 0, phase: 'intro', votes: [], results: [] };
  }
  if (!Array.isArray(state.currentQuestion.votes)) {
    state.currentQuestion.votes = [];
  }
  if (!Array.isArray(state.currentQuestion.results)) {
    state.currentQuestion.results = [];
  }

  const displayHeading = heading;

  return (
    <Top3Player
      state={state}
      playerId={playerInfo.playerId}
      playerName={playerInfo.playerName}
      teamNumber={playerInfo.teamNumber}
      heading={displayHeading}
      mediaUrl={mediaUrl}
      allPlayerNames={allPlayerNames}
      faseKey={faseKey}
      onVote={async (chosenPlayerId, chosenPlayerName) => {
        const ack = await top3Logic.submitVoteAck(
          sessionId,
          state,
          playerInfo.playerId,
          playerInfo.playerName,
          playerInfo.teamNumber,
          chosenPlayerId,
          chosenPlayerName,
          faseKey
        );
        if (ack.state) {
          onModuleStateJson?.(JSON.stringify(ack.state));
        }
        return { ok: ack.ok, closed: ack.closed, error: ack.error };
      }}
    />
  );
};

export default PlayerView;
