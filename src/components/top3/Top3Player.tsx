'use client';

import React, { useState, useEffect } from 'react';
import { Top3State } from '@/modules/top3/types';
import { hasPlayerVoted } from '@/modules/top3/logic';
import TrailerTitleCard from '@/components/common/TrailerTitleCard';
import { PhoneShell, PhoneWait, ph } from '@/components/phone/phoneTheme';

interface Top3PlayerProps {
  state: Top3State;
  playerId: string;
  playerName: string;
  teamNumber: number;
  heading?: string;
  mediaUrl?: string;
  allPlayerNames?: string[];
  faseKey?: string;
  onVote: (
    chosenPlayerId: string,
    chosenPlayerName: string
  ) => Promise<{ ok: boolean; closed?: boolean; error?: string }> | void;
}

export default function Top3Player({
  state,
  playerId,
  playerName,
  teamNumber,
  heading,
  mediaUrl,
  allPlayerNames,
  faseKey,
  onVote,
}: Top3PlayerProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [voteStatus, setVoteStatus] = useState<'idle' | 'sending' | 'saved' | 'failed'>('idle');
  const [voteError, setVoteError] = useState<string | null>(null);

  // Reset local vote state if questionIndex or faseKey changes
  useEffect(() => {
    setVoteStatus('idle');
    setVoteError(null);
    setSelected(null);
  }, [state?.currentQuestion?.questionIndex, faseKey]);

  // Also reset if the server state clears all votes (e.g. game reset / presenter starts vote phase again)
  const serverVoteCount =
    (state?.currentQuestion as { voteCount?: number } | undefined)?.voteCount ??
    state?.currentQuestion?.votes?.length ??
    0;
  useEffect(() => {
    if (serverVoteCount === 0 && voteStatus === 'saved') {
      setVoteStatus('idle');
      setVoteError(null);
      setSelected(null);
    }
  }, [serverVoteCount, voteStatus]);

  const alreadyVoted = hasPlayerVoted(state, playerId, playerName);
  const submitted = voteStatus === 'saved';

  // Inject keyframes once
  useEffect(() => {
    if (document.getElementById('top3p-kf')) return;
    const s = document.createElement('style');
    s.id = 'top3p-kf';
    s.textContent = `
      @keyframes top3PopIn {
        0% { transform: scale(0) rotate(-10deg); opacity: 0; }
        60% { transform: scale(1.1) rotate(2deg); opacity: 1; }
        100% { transform: scale(1) rotate(0deg); opacity: 1; }
      }
      @keyframes top3HeadIn {
        0%   { opacity:0; transform: scale(0.6) translateY(20px); }
        100% { opacity:1; transform: scale(1) translateY(0); }
      }
    `;
    document.head.appendChild(s);
  }, []);

  const formatName = (name: unknown) => {
    if (typeof name !== 'string') return '';
    return name.replace(/^\s*\d+[\s_-]*/, '');
  };

  const isResults = state?.currentQuestion?.phase === 'results';
  const isTrailer = faseKey === '10/01' || (!faseKey && !!mediaUrl && /\.(mp4|mov|avi|m4v|webm)$/i.test(mediaUrl));
  // On question slides (10/05..10/13), voting is open by default so players always see names to choose
  const isVoting = !isResults && !isTrailer;

  // Pool of players to choose from: prefer fresh allPlayerNames from session
  const rawPool: string[] = Array.isArray(allPlayerNames) && allPlayerNames.length > 0
    ? allPlayerNames
    : Array.isArray(state?.allPlayerNames) && state.allPlayerNames.length > 0
    ? state.allPlayerNames
    : [];

  const cleanPlayerName = formatName(playerName).toLowerCase().trim();

  // Filter out self so player cannot vote for themselves
  const otherPlayers = rawPool
    .filter((name): name is string => typeof name === 'string' && name.trim().length > 0)
    .filter((name) => {
      if (!cleanPlayerName || cleanPlayerName === 'speler') return true;
      return formatName(name).toLowerCase().trim() !== cleanPlayerName;
    });

  const sendVote = async (name: string) => {
    if (voteStatus === 'sending' || voteStatus === 'saved' || alreadyVoted) return;
    setSelected(name);
    setVoteError(null);
    setVoteStatus('sending');
    try {
      const result = await onVote(name, formatName(name));
      if (!result || result.ok) {
        setVoteStatus('saved');
      } else {
        setVoteStatus('failed');
        setVoteError(result.error || 'Stem niet opgeslagen. Probeer opnieuw.');
      }
    } catch {
      setVoteStatus('failed');
      setVoteError('Verbinding mislukt. Tik op Opnieuw versturen.');
    }
  };

  const handleSelect = (name: string) => {
    void sendVote(name);
  };

  const isVideoMedia = !!mediaUrl && /\.(mp4|mov|avi|m4v|webm)$/i.test(mediaUrl);

  // Video phase (trailer) on phone - Never play videos or show voting lists here!
  if (isVideoMedia) {
    return <TrailerTitleCard title="Top 3" fase="10/01" />;
  }

  const LABEL = 'Ronde 2 · De Top 3';
  const question = heading ? heading.replace(/\s*\/n\s*/gi, ' ') : '';

  // Sending or failed (never claim success before server acknowledgement)
  if (!alreadyVoted && (voteStatus === 'sending' || voteStatus === 'failed')) {
    return (
      <PhoneShell label={LABEL}>
        {voteStatus === 'sending' ? (
          <PhoneWait title="Stem versturen…" text={formatName(selected)} />
        ) : (
          <div className={`w-full p-6 flex flex-col items-center gap-3 ${ph.card}`}>
            <div className="w-14 h-14 rounded-full bg-[#ff2d86] border-2 border-white grid place-items-center text-white text-[30px] font-bold">!</div>
            <div className="text-[30px] font-normal text-[#fbf4dc]">Nog niet opgeslagen</div>
            <div className="text-[20px] font-semibold text-[#ffc857]">Jouw keuze: {formatName(selected)}</div>
            {voteError && <p className="text-[15px] text-[#ff2d86]">{voteError}</p>}
            {selected && (
              <button type="button" data-jef-action="vote-retry" onClick={() => void sendVote(selected)} className={ph.gold}>
                Opnieuw versturen
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setVoteStatus('idle');
                setVoteError(null);
              }}
              className={ph.link}
            >
              Andere persoon kiezen
            </button>
          </div>
        )}
      </PhoneShell>
    );
  }

  // Already voted or server-acknowledged saved vote
  if (alreadyVoted || submitted) {
    return (
      <PhoneShell label={LABEL}>
        {question && <div className={ph.question}>{question}</div>}
        <div className="w-full" style={{ animation: 'top3PopIn 0.5s cubic-bezier(0.34, 1.56, 0.64, 1)' }}>
          <PhoneWait done title="Je hebt gestemd!" text={selected ? `Op ${formatName(selected)} · wacht op de volgende vraag` : 'Wacht op de volgende vraag'} />
        </div>
      </PhoneShell>
    );
  }

  // Results phase
  if (isResults) {
    return (
      <PhoneShell label={LABEL}>
        <PhoneWait title="Even geduld…" text="De resultaten worden getoond" />
      </PhoneShell>
    );
  }

  // Waiting for voting to start: image + question
  if (!isVoting) {
    return (
      <PhoneShell label={LABEL}>
        {question && <div className={ph.question}>{question}</div>}
        {mediaUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={mediaUrl} alt={question || 'Top 3'} className="w-full max-h-[45vh] object-cover rounded-3xl border border-white/20" />
        ) : (
          <PhoneWait title="Wacht tot het stemmen begint" />
        )}
      </PhoneShell>
    );
  }

  // Voting: question + all other players as choice buttons
  return (
    <PhoneShell label={LABEL}>
      {question && <div className={`${ph.question} text-[30px] shrink-0`}>{question}</div>}
      <div className={`${ph.muted} -mt-2 shrink-0`}>Tik op een naam om te stemmen</div>
      <div className="flex-1 min-h-0 w-full overflow-y-auto pb-2">
        <div className="grid grid-cols-2 gap-2 w-full">
          {otherPlayers.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => handleSelect(name)}
              className={`${selected === name ? ph.choiceOn : ph.choice} px-3 py-3 text-[20px] truncate`}
            >
              {formatName(name)}
            </button>
          ))}
        </div>
      </div>
    </PhoneShell>
  );
}
