'use client';

import React from 'react';
import { useActiveShowPack } from '../../activeShow.ts';
import { showMediaUrl } from '../../packs.ts';

// The original Ranking logo (image from the show's media folder).
export default function ClassicLogo({ className = '' }: { className?: string; showSubtitle?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  const pack = useActiveShowPack();
  return (
    <div className={`w-full flex items-center justify-center select-none ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={showMediaUrl(pack.logo, pack.id)} alt={pack.name} className="h-full max-h-28 w-auto object-contain p-2" />
    </div>
  );
}
