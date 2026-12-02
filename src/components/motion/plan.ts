// Timing plan for a motion-graphic question title: when the drop is, when the
// music bed starts and how long the whole thing runs. Shared by the show screens
// and the /motion-preview tuning page.
import { DEFAULT_TUNE, type ZittenTune } from './ZittenTitle';

export type MotionLook = 'B' | 'C';

/** Seconds after a letter starts until it has landed, per look. */
export const LOOK_LAND: Record<MotionLook, number> = { B: 0.4, C: 0.3 };

/** The soundtrack file: opening sting, then the music bed from 5.45 s. */
export const STING = { offset: 0, duration: 1.2 };
export const MUSIC = { offset: 5.45, duration: 10.17 - 5.45 };

export const DEFAULT_MUSIC_GAP = 0.15;

export interface MotionPlan {
  tune: ZittenTune;           // with typeStep adapted and shineAt = music start
  musicAt: number;            // s: music bed starts (just after the drop)
  duration: number;           // s: total length
  segments: { at: number; offset: number; duration: number }[];
}

export function planMotionTitle(title: string, look: MotionLook, base: ZittenTune = DEFAULT_TUNE, musicGap = DEFAULT_MUSIC_GAP): MotionPlan {
  const letters = Math.max(1, title.length);
  // Long titles type faster so every question drops within ~2 s of the first letter.
  const typeStep = Math.min(base.typeStep, 2 / Math.max(1, letters - 1));
  const musicAt = base.typeStart + typeStep * (letters - 1) + LOOK_LAND[look] + musicGap;
  return {
    tune: { ...base, typeStep, shineAt: musicAt },
    musicAt,
    duration: musicAt + MUSIC.duration + 1.5,
    segments: [
      { at: 0, ...STING },
      { at: musicAt, ...MUSIC },
    ],
  };
}

/** "Superfoods /n Ik zweer erbij" → big word + small line. */
export function splitHeading(heading: string): { title: string; subline: string } {
  const [title = '', subline = ''] = heading.split(/\s*\/n\s*/i);
  return { title, subline };
}
