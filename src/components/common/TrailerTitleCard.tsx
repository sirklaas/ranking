'use client';

import React, { useState, useEffect } from 'react';
import { PhoneShell, ph } from '@/components/phone/phoneTheme';

interface TrailerTitleCardProps {
  title: string;
  subtitle?: string;
  fase?: string;
  teamNumber?: string | number;
  playerName?: string;
}

export default function TrailerTitleCard({
  title,
  subtitle = '',
  fase,
  teamNumber: propTeamNumber,
  playerName: propPlayerName,
}: TrailerTitleCardProps) {
  const [photoUrl, setPhotoUrl] = useState<string>('https://www.pinkmilk.eu/phone/media.html');
  const [teamNum, setTeamNum] = useState<string>('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const slot = new URLSearchParams(window.location.search).get('slot');
      const storageKey = slot ? `rankingPlayerData_slot${slot}` : 'rankingPlayerData';
      const sessionKey = slot ? `rankingSessionId_slot${slot}` : 'rankingSessionId';

      let savedData: Record<string, any> = {};
      try {
        savedData = JSON.parse(localStorage.getItem(storageKey) || '{}');
      } catch {}

      const rawTeam = (propTeamNumber !== undefined && propTeamNumber !== null && String(propTeamNumber) !== '0')
        ? String(propTeamNumber)
        : (savedData.teamNumber && String(savedData.teamNumber) !== '0' ? String(savedData.teamNumber) : '');

      const cleanTeam = rawTeam.trim();
      const rawName = propPlayerName || savedData.playerName || '';
      const cleanName = rawName === 'Speler' ? '' : rawName.trim();
      const sessionId = localStorage.getItem(sessionKey) || localStorage.getItem('rankingSessionId') || '';

      if (cleanTeam && cleanTeam !== '0') {
        setTeamNum(cleanTeam);
      } else {
        setTeamNum('');
      }

      const buildUrl = (sId: string) => {
        const teamParam = cleanTeam && cleanTeam !== '0' ? `&team=${encodeURIComponent(cleanTeam)}` : '';
        const nameParam = cleanName ? `&playerName=${encodeURIComponent(cleanName)}` : '';
        return `https://www.pinkmilk.eu/phone/media.html?showId=${encodeURIComponent(sId)}${nameParam}${teamParam}`;
      };

      if (sessionId) {
        setPhotoUrl(buildUrl(sessionId));
      }

      fetch('/api/session-state?id=latest')
        .then(res => res.json())
        .then(data => {
          if (data?.session) {
            let sId = data.session.id;
            if (data.session.photocircle) {
              const m = data.session.photocircle.match(/showId=([a-zA-Z0-9]+)/);
              if (m) sId = m[1];
              else if (!data.session.photocircle.includes('http') && data.session.photocircle.trim().length > 5) {
                sId = data.session.photocircle.trim();
              }
            }
            if (sId) setPhotoUrl(buildUrl(sId));
          }
        })
        .catch(() => {});
    } catch {}
  }, [propTeamNumber, propPlayerName]);

  const ROUND: Record<string, string> = { '07': 'Ronde 1', '10': 'Ronde 2', '13': 'Ronde 3', '17': 'Ronde 4', '20': 'Finale' };
  const roundLabel = fase ? ROUND[fase.slice(0, 2)] || 'Nieuwe ronde' : 'Nieuwe ronde';

  return (
    <PhoneShell
      label={roundLabel}
      bottom={
        <div className="flex flex-col items-center gap-1.5 text-center">
          <a href={photoUrl} target="_blank" rel="noopener noreferrer" className={ph.secondary}>
            Photo App{teamNum && teamNum !== '0' ? ` · Team ${teamNum}` : ''}
          </a>
          <div className="text-[15px] font-semibold text-[#e9dfc2]">Vergeet niet om filmpjes en foto&apos;s te delen.</div>
          <div className="text-[15px] font-bold text-[#ffc857]">[ vooral van de quizmaster want die tellen dubbel ]</div>
        </div>
      }
    >
      <div className={`w-full p-6 flex flex-col items-center gap-3 ${ph.card}`} style={{ animation: 'trailerPopIn 0.7s cubic-bezier(0.34, 1.56, 0.64, 1) both' }}>
        <h1 className="text-[#fbf4dc] uppercase font-normal tracking-wider leading-none" style={{ fontSize: 30 }}>
          {title}
        </h1>
        <div className="h-1 w-14 rounded-full bg-[#ffc857]" />
        {subtitle && (
          <div className="flex items-center gap-2 text-[#e9dfc2] text-[20px] font-medium">
            <span className="w-2 h-2 rounded-full bg-[#36e4e8] shadow-[0_0_8px_#36e4e8] animate-pulse" />
            {subtitle}
          </div>
        )}
      </div>
      <style jsx>{`
        @keyframes trailerPopIn {
          0% { opacity: 0; transform: scale(0.85) translateY(20px); }
          100% { opacity: 1; transform: scale(1) translateY(0); }
        }
      `}</style>
    </PhoneShell>
  );
}
