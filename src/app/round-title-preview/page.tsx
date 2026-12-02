'use client';

// Preview of the round openers (logo trailer → coded round title) with sound, without touching a session.
// /round-title-preview?show=standard&fase=07/01
// Plays like the presenter: the trailer with its audio, then the title with the rest of the soundtrack.
import { useEffect, useRef, useState } from 'react';
import RoundTitleSequence from '@/components/common/RoundTitleSequence';
import { getRoundTitle, getShowPack, showMediaUrl } from '../../../rankingengine/packs.ts';

export default function RoundTitlePreview() {
  const [showId, setShowId] = useState('standard');
  const [fase, setFase] = useState('07/01');
  const [run, setRun] = useState(0);
  const [titleOn, setTitleOn] = useState(false);
  const [started, setStarted] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stoppedAt = useRef(0);
  const startTitle = (t: number) => { if (titleOn) return; stoppedAt.current = t; setTitleOn(true); };

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get('show')) setShowId(p.get('show')!);
    if (p.get('fase')) setFase(p.get('fase')!);
  }, []);

  const pack = getShowPack(showId);
  const fases = Object.keys(pack.headings).filter((k) => pack.headings[k].roundTitle);
  const roundTitle = getRoundTitle(showId, fase);
  const trailer = showMediaUrl(pack.headings[fase]?.image, showId);
  const play = (f: string) => { setFase(f); setTitleOn(false); setStarted(true); setRun((n) => n + 1); };
  const skip = () => { videoRef.current?.pause(); setStarted(true); startTitle(7); };

  return (
    <div className="fixed inset-0 bg-black">
      {started && trailer && !titleOn && (
        <video
          key={`${fase}-${run}`}
          ref={videoRef}
          src={trailer}
          autoPlay
          playsInline
          className="absolute inset-0 w-full h-full object-contain"
          // Same cue as the presenter: pause 0.5 s before the end and start the title
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            if (v.duration > 2 && v.duration - v.currentTime < 0.5) { v.pause(); startTitle(v.currentTime); }
          }}
          onEnded={(e) => startTitle(e.currentTarget.currentTime)}
          onError={() => startTitle(7)}
        />
      )}
      {roundTitle && titleOn && (
        <RoundTitleSequence
          key={`title-${fase}-${run}`}
          label={roundTitle.label}
          title={roundTitle.title}
          subtitle={roundTitle.subtitle}
          musicUrl={roundTitle.musicUrl}
          musicStartAt={stoppedAt.current}
          withAudio
        />
      )}
      {!started && (
        <button onClick={() => play(fase)} className="absolute inset-0 m-auto w-48 h-16 rounded-full bg-white text-black text-xl font-bold z-[90]">
          ▶︎ Play {fase}
        </button>
      )}
      <div className="fixed top-2 left-2 z-[100] flex gap-2 text-xs font-mono">
        {fases.map((f) => (
          <button key={f} onClick={() => play(f)} className={`px-2 py-1 rounded ${f === fase ? 'bg-white text-black' : 'bg-white/20 text-white'}`}>
            {f} {pack.headings[f].roundTitle?.title}
          </button>
        ))}
        <button onClick={skip} className="px-2 py-1 rounded bg-white/20 text-white">skip ▶︎ title</button>
      </div>
    </div>
  );
}
