// Active show branding. Each show pack names its look in show.json ("branding");
// these components render that look for the show the current screen is running.
'use client';

import { createElement, type ComponentProps, type ComponentType } from 'react';
import { useActiveShowPack } from '../../rankingengine/activeShow.ts';
import CreepyLogo from '../../rankingengine/branding/creepy/Logo';
import CreepyTrailerTitle from '../../rankingengine/branding/creepy/TrailerTitle';
import CreepyFinaleCard from '../../rankingengine/branding/creepy/FinaleCard';
import CreepyIntroduction from '../../rankingengine/branding/creepy/Introduction';
import ClassicLogo from '../../rankingengine/branding/classic/Logo';
import ClassicTrailerTitle from '../../rankingengine/branding/classic/TrailerTitle';
import ClassicFinaleCard from '../../rankingengine/branding/classic/FinaleCard';
import ClassicIntroduction from '../../rankingengine/branding/classic/Introduction';

function themed<P extends object>(creepy: ComponentType<P>, classic: ComponentType<P>) {
  return function ThemedComponent(props: P) {
    const pack = useActiveShowPack();
    return createElement(pack.branding === 'creepy' ? creepy : classic, props);
  };
}

export const ShowLogo = themed<ComponentProps<typeof CreepyLogo>>(CreepyLogo, ClassicLogo);
export const ShowTrailerTitle = themed<ComponentProps<typeof CreepyTrailerTitle>>(CreepyTrailerTitle, ClassicTrailerTitle);
export const ShowFinaleCard = themed<Record<string, never>>(CreepyFinaleCard, ClassicFinaleCard);
export const ShowIntroduction = themed<ComponentProps<typeof CreepyIntroduction>>(CreepyIntroduction, ClassicIntroduction);
