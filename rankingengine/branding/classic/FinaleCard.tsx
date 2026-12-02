'use client';

import React from 'react';
import { useActiveShowPack } from '../../activeShow.ts';
import { showMediaUrl } from '../../packs.ts';
import { resolveDisplayMedia, useDisplayMediaOrigin } from '@/lib/displayMedia';

// The original end card: the show's end video, looping.
export default function ClassicFinaleCard() {
  const pack = useActiveShowPack();
  const mediaOrigin = useDisplayMediaOrigin();
  return (
    <div className="fixed inset-0 bg-black flex items-center justify-center">
      <video
        src={resolveDisplayMedia(showMediaUrl(pack.endCard || 'end.m4v', pack.id), mediaOrigin)}
        className="w-full h-full object-cover"
        playsInline
        muted
        autoPlay
        loop
      />
    </div>
  );
}
