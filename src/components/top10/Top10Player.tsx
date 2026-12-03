'use client';

import React, { useState, useMemo } from 'react';
import { Top10State } from '@/modules/top10/types';
import { hasPlayerVoted } from '@/modules/top10/logic';
import TrailerTitleCard from '@/components/common/TrailerTitleCard';
import { PhoneShell, PhoneWait, ph } from '@/components/phone/phoneTheme';

interface Top10PlayerProps {
    state: Top10State;
    playerId: string;
    playerName: string;
    teamNumber: number;
    heading?: string;
    mediaUrl?: string;
    faseKey?: string;
    allPlayerNames?: string[];
    onVote: (
        chosenPlayerId: string,
        chosenPlayerName: string
    ) => Promise<{ ok: boolean; closed?: boolean; error?: string }> | void;
}

export default function Top10Player({
    state,
    playerId,
    playerName,
    teamNumber,
    heading: propHeading,
    mediaUrl,
    faseKey,
    allPlayerNames,
    onVote,
}: Top10PlayerProps) {
    // Heading comes from the session's show pack
    const displayHeading = propHeading ? propHeading.replace(/\s*\/n\s*/gi, "\n") : propHeading;
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState<string | null>(null);
    const [voteStatus, setVoteStatus] = useState<'idle' | 'sending' | 'saved' | 'failed'>('idle');
    const [voteError, setVoteError] = useState<string | null>(null);
    const [showDropdown, setShowDropdown] = useState(false);

    // Reset local submitted state if questionIndex or faseKey changes
    React.useEffect(() => {
        setVoteStatus('idle');
        setVoteError(null);
        setSelected(null);
        setQuery('');
    }, [state?.currentQuestion?.questionIndex, state?.currentFase, faseKey]);

    const serverVoteCount =
        (state?.currentQuestion as { voteCount?: number } | undefined)?.voteCount ??
        state?.currentQuestion?.votes?.length ??
        0;
    React.useEffect(() => {
        if (serverVoteCount === 0 && voteStatus === 'saved') {
            setVoteStatus('idle');
            setVoteError(null);
            setSelected(null);
        }
    }, [serverVoteCount, voteStatus]);

    const isVoting = state?.currentQuestion?.phase === 'voting';
    const isResults = state?.currentQuestion?.phase === 'results';

    const isMatchingFase = !state?.currentFase || !faseKey || state.currentFase === faseKey;
    const alreadyVoted = isMatchingFase && hasPlayerVoted(state, playerId || '');
    const submitted = voteStatus === 'saved';

    const rawPool: string[] = Array.isArray(state?.allPlayerNames) && state.allPlayerNames.length > 0
        ? state.allPlayerNames
        : Array.isArray(allPlayerNames)
        ? allPlayerNames
        : [];

    const formatName = (name: unknown) => {
        if (typeof name !== 'string') return '';
        return name.replace(/^\s*\d+[\s_-]*/, '');
    };

    // Filter out the current player and show ONLY players from OTHER teams
    const otherPlayers = useMemo(
        () => rawPool
            .filter((name): name is string => typeof name === 'string' && name.trim().length > 0)
            .filter((name) => {
                const cleanName = formatName(name).toLowerCase();
                const myCleanName = formatName(playerName).toLowerCase();
                // 1. Exclude player's own name
                if (cleanName === myCleanName) return false;

                // 2. Exclude players from player's own team (only other teams)
                if (teamNumber) {
                    const match = name.match(/^\s*(\d+)[\s_-]/);
                    if (match && parseInt(match[1], 10) === Number(teamNumber)) {
                        return false;
                    }
                }
                return true;
            }),
        [rawPool, playerName, teamNumber]
    );

    const filteredPlayers = useMemo(() => {
        if (!query.trim()) return otherPlayers;
        const q = query.toLowerCase();
        return otherPlayers.filter((name) => name.toLowerCase().includes(q));
    }, [otherPlayers, query]);

    const sendVote = async (name: string) => {
        if (voteStatus === 'sending' || voteStatus === 'saved' || alreadyVoted) return;
        setSelected(name);
        setQuery(name);
        setShowDropdown(false);
        setVoteError(null);
        setVoteStatus('sending');

        try {
            const result = await onVote(name, name);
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

    const handleInputChange = (value: string) => {
        setQuery(value);
        setSelected(null);
        setShowDropdown(true);

        // Auto-select if exact match
        const exactMatch = otherPlayers.find(
            (n) => n.toLowerCase() === value.toLowerCase()
        );
        if (exactMatch) {
            setSelected(exactMatch);
        }
    };

    const isVideoMedia = !!mediaUrl && /\.(mp4|mov|avi|m4v|webm)$/i.test(mediaUrl);

    // Video phase (trailer) on phone - Never play videos or show voting lists here!
    if (isVideoMedia) {
        return <TrailerTitleCard title="Top 10" fase="17/01" />;
    }

    const LABEL = 'Ronde 4 · De Top 10';
    const question = displayHeading ? displayHeading.replace(/\n/g, ' ') : '';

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
        const chosenName =
            selected ||
            state?.currentQuestion?.votes?.find((v) => v.voterId === playerId)?.chosenPlayerName ||
            '';
        return (
            <PhoneShell label={LABEL}>
                {question && <div className={ph.question}>{question}</div>}
                <PhoneWait done title="Je hebt gestemd!" text={chosenName ? `Op ${formatName(chosenName)} · wacht op de volgende vraag` : 'Wacht op de volgende vraag'} />
            </PhoneShell>
        );
    }

    if (isResults) {
        return (
            <PhoneShell label={LABEL}>
                <PhoneWait title="Even geduld…" text="De resultaten worden getoond" />
            </PhoneShell>
        );
    }

    // Waiting for voting to start: question + framed photo
    if (!isVoting) {
        return (
            <PhoneShell label={LABEL}>
                {question && <div className={ph.question}>{question}</div>}
                {mediaUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={mediaUrl} alt={question || 'Top 10'} className="w-full max-h-[45vh] object-cover rounded-3xl border border-white/20" />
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
