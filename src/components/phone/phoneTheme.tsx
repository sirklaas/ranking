'use client';

// One look for every phone stage: happy orange background, inset logo banner,
// navy step label, navy cards, navy choice buttons that turn pink when picked, one pink main button.
import React, { useSyncExternalStore } from 'react';
import { ShowLogo } from '@/show/branding';

export const PHONE_FONT = '"Barlow Semi Condensed", "Barlow", sans-serif';
/** Background candidates (compare at /phone-stages → Achtergrond) */
export const PHONE_BGS: Record<string, { name: string; bg: string }> = {
  A: { name: 'Zonsondergang', bg: 'linear-gradient(170deg, #ffc15a 0%, #ff9a3d 45%, #ff6a4d 80%, #ff4f6e 100%)' },
  B: { name: 'Mango', bg: 'linear-gradient(170deg, #fff07a 0%, #ffd23f 28%, #ffa62e 62%, #e8650f 100%)' },
  C: { name: 'Perzik-roze', bg: 'linear-gradient(170deg, #ffb86b 0%, #ff8a6a 50%, #ff5c8f 100%)' },
  D: { name: 'Mandarijn gloed', bg: 'radial-gradient(130% 90% at 50% 18%, #ffd98a 0%, #ffa448 45%, #f2682a 100%)' },
};
const DEFAULT_BG = 'B';
// The phone page sets --phone-bg (preview ?previewBg=B); everything else follows it.
export const PHONE_BG = `var(--phone-bg, ${PHONE_BGS[DEFAULT_BG].bg})`;
export function applyPreviewBg() {
  if (typeof window === 'undefined') return;
  const key = new URLSearchParams(window.location.search).get('previewBg');
  if (key && PHONE_BGS[key]) document.documentElement.style.setProperty('--phone-bg', PHONE_BGS[key].bg);
}

/** Shared class strings */
export const ph = {
  label: 'text-[15px] tracking-[0.16em] uppercase text-[#0a1638] font-extrabold',
  question: 'text-[30px] leading-tight font-normal text-white [text-shadow:0_2px_10px_rgba(80,20,0,0.45)]',
  text: 'text-[20px] leading-snug text-[#e9dfc2]',
  muted: 'text-[15px] font-semibold text-[#0a1638]/75',
  card: 'rounded-3xl border-2 border-white bg-[#16296a] shadow-[0_8px_18px_rgba(90,30,0,0.5)]',
  choice:
    'rounded-2xl border-2 border-white bg-[#16296a] text-[20px] text-[#fbf4dc] font-semibold uppercase tracking-wide shadow-[0_8px_18px_rgba(90,30,0,0.5)] transition-all active:scale-95',
  choiceOn:
    'rounded-2xl border-2 border-white bg-gradient-to-b from-[#ff2d86] to-[#c81e6a] text-[20px] text-white font-bold uppercase tracking-wide shadow-[0_0_18px_rgba(255,45,134,0.45)] transition-all active:scale-95',
  primary:
    'w-full py-3.5 px-6 rounded-2xl bg-gradient-to-b from-[#ff2d86] to-[#c81e6a] border-2 border-white text-white text-[20px] font-extrabold uppercase tracking-wide shadow-xl active:scale-95 transition-all disabled:opacity-40',
  gold:
    'w-full py-3.5 px-6 rounded-2xl bg-gradient-to-b from-[#ffe08a] to-[#f2b84b] border-2 border-white text-[#070f29] text-[20px] font-extrabold uppercase tracking-wide shadow-xl active:scale-95 transition-all',
  secondary:
    'w-full py-3 px-6 rounded-2xl bg-[#16296a] border border-white/40 text-[#fbf4dc] text-[20px] font-bold uppercase tracking-wide active:scale-95 transition-all',
  link: 'text-[#a99f86] hover:text-[#fbf4dc] underline text-[15px] font-semibold',
};

/** Who is playing which game: set by the player page, shown top-left on every stage */
let identity = { playerName: '', gameTitle: '' };
const identityListeners = new Set<() => void>();
export function setPhoneIdentity(next: { playerName: string; gameTitle: string }) {
  if (next.playerName === identity.playerName && next.gameTitle === identity.gameTitle) return;
  identity = next;
  identityListeners.forEach((l) => l());
}
function usePhoneIdentity() {
  return useSyncExternalStore(
    (l) => {
      identityListeners.add(l);
      return () => identityListeners.delete(l);
    },
    () => identity,
    () => identity
  );
}

/** Logo band, identical on every stage */
export function PhoneHeader({ compact = false }: { compact?: boolean }) {
  return (
    <div className="w-full shrink-0 pt-3">
      <div
        className="relative w-full overflow-hidden flex items-center justify-center bg-cover bg-center shadow-[0_6px_16px_rgba(90,30,0,0.4)]"
        style={{ backgroundImage: 'url(/assets/band.webp)', minHeight: compact ? 76 : 96, paddingTop: 8, paddingBottom: 8 }}
      >
        <div className="relative z-10 w-full">
          <ShowLogo />
        </div>
      </div>
      <PhoneTopLine />
    </div>
  );
}

function PhoneTopLine() {
  const { playerName, gameTitle } = usePhoneIdentity();
  const text = [playerName, gameTitle].filter(Boolean).join(' - ');
  return (
    <div className="h-7 px-4 pt-1 flex items-center text-left text-[15px] font-semibold text-[#0a1638] truncate">
      {text}
    </div>
  );
}

/** Full phone page: header, centred content, optional bottom action and footer */
export function PhoneShell({
  label,
  children,
  bottom,
  footer,
  compactHeader,
  scroll = false,
  tight = false,
}: {
  label?: string;
  children: React.ReactNode;
  bottom?: React.ReactNode;
  footer?: React.ReactNode;
  compactHeader?: boolean;
  scroll?: boolean;
  /** Less room above the content (voting lists) */
  tight?: boolean;
}) {
  return (
    <div
      className="h-[100dvh] w-full flex flex-col text-[#fbf4dc] select-none overflow-hidden"
      style={{ fontFamily: PHONE_FONT, background: PHONE_BG }}
    >
      <PhoneHeader compact={compactHeader} />
      <div
        className={`flex-1 min-h-0 w-full max-w-sm mx-auto px-5 ${tight ? 'pt-3' : 'pt-8'} pb-5 flex flex-col items-center text-center gap-4 ${
          scroll ? 'overflow-y-auto' : 'overflow-hidden'
        }`}
      >
        {label && <div className={ph.label}>{label}</div>}
        {children}
      </div>
      {bottom && <div className="w-full max-w-sm mx-auto px-5 pb-5 shrink-0">{bottom}</div>}
      {footer && (
        <div className="w-full py-2.5 px-4 text-center text-[15px] text-[#0a1638]/60 shrink-0">{footer}</div>
      )}
    </div>
  );
}

/** "Look at the big screen" / waiting card used by every round */
export function PhoneWait({ title, text, done }: { title: string; text?: string; done?: boolean }) {
  return (
    <div className={`w-full p-6 flex flex-col items-center gap-3 ${ph.card}`}>
      {done ? (
        <div className="w-14 h-14 rounded-full border-2 border-[#36e4e8] text-[#36e4e8] grid place-items-center text-[30px] font-bold">
          ✓
        </div>
      ) : (
        <div className="w-12 h-12 rounded-full border-4 border-white/15 border-t-[#ffc857] animate-spin" />
      )}
      <div className="text-[30px] font-normal leading-tight text-[#fbf4dc]">{title}</div>
      {text && <p className={ph.text}>{text}</p>}
    </div>
  );
}
