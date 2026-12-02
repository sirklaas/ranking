"use client";
import React from 'react';
import type { FaseCommonProps } from '@/types/fases';
import { Top10State } from '@/modules/top10/types';
import * as top10Logic from '@/modules/top10/logic';
import Top10Player from '@/components/top10/Top10Player';
import { safeJsonParse } from '@/lib/jsonUtils';

const PlayerView: React.FC<FaseCommonProps> = ({ sessionId, moduleStateJson, onModuleStateJson, playerInfo, allPlayerNames, heading, mediaUrl, faseKey }) => {
  if (!sessionId || !playerInfo) return null;

  const parsed = safeJsonParse<Top10State>(moduleStateJson);
  const state: Top10State = {
    allPlayerNames: Array.isArray(allPlayerNames) ? allPlayerNames : [],
    currentFase: faseKey || '',
    currentQuestion: { questionIndex: 0, phase: 'intro', votes: [], results: [] },
    ...(parsed || {}),
  };

  if (!Array.isArray(state.allPlayerNames) || state.allPlayerNames.length === 0) {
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
    <Top10Player
      state={state}
      playerId={playerInfo.playerId}
      playerName={playerInfo.playerName}
      teamNumber={playerInfo.teamNumber}
      heading={displayHeading}
      mediaUrl={mediaUrl}
      faseKey={faseKey}
      allPlayerNames={allPlayerNames}
      onVote={async (chosenPlayerId, chosenPlayerName) => {
        const ack = await top10Logic.submitVoteAck(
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
