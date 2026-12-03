"use client";
import React from 'react';
import type { FaseCommonProps } from '@/types/fases';
import * as krakendeLogic from '@/modules/krakende-karakters/logic';
import type { KrakendePhase } from '@/modules/krakende-karakters/types';
import KrakendePlayer from '@/components/krakende-karakters/KrakendePlayer';
import { safeJsonParse } from '@/lib/jsonUtils';
import { krakendeVoteService } from '@/lib/pocketbase';
import TrailerTitleCard from '@/components/common/TrailerTitleCard';

const PlayerView: React.FC<FaseCommonProps> = ({ faseKey, sessionId, showId, moduleStateJson, playerInfo }) => {
  if (faseKey === '13/01') {
    return <TrailerTitleCard title="Krakende Karakters" fase="13/01" />;
  }

  if (!sessionId || !playerInfo) return null;

  // No state yet (round not started) or a local stage preview: follow the fase number
  // (13/02 goed stemmen, 13/03 minder goed stemmen, 13/04 goed resultaat, 13/05 minder goed resultaat)
  const FASE_PHASE: Record<string, KrakendePhase> = {
    '13/02': 'positive-voting',
    '13/03': 'negative-voting',
    '13/04': 'positive-results',
    '13/05': 'negative-results',
  };
  const isPreview = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('previewFase');
  const parsed = moduleStateJson ? safeJsonParse(moduleStateJson) : null;
  const base = krakendeLogic.ensureKrakendeState(parsed, showId);
  const state = (!moduleStateJson || isPreview) && FASE_PHASE[faseKey] ? { ...base, phase: FASE_PHASE[faseKey] } : base;

  return (
    <KrakendePlayer
      state={state}
      sessionId={sessionId}
      playerId={playerInfo.playerId}
      playerName={playerInfo.playerName}
      teamNumber={playerInfo.teamNumber}
      onSubmitChoice={async (traitId) => {
        const isPositive = state.phase.includes('positive');
        const ok = await krakendeVoteService.submitVote({
          session_id: sessionId,
          player_id: playerInfo.playerId,
          player_name: playerInfo.playerName,
          team_number: playerInfo.teamNumber,
          trait_id: traitId,
          fase: isPositive ? 'positive' : 'negative',
        });
        return {
          ok,
          error: ok ? undefined : 'Keuze nog niet opgeslagen op de server. Tik op Opnieuw versturen.',
        };
      }}
    />
  );
};

export default PlayerView;
