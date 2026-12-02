'use client';

import React from 'react';

// The original heading band at the bottom of a trailer.
export default function ClassicTrailerTitle({ customHeading }: { faseKey: string; customHeading?: string; delayMs?: number; fontChoice?: string }) {
  if (!customHeading) return null;
  return (
    <div
      className="absolute left-0 right-0 bottom-[75px] flex items-center justify-center px-8 text-center pointer-events-none z-40"
      style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.6), transparent)', paddingTop: '40px', paddingBottom: '20px' }}
    >
      <h1
        className="text-white font-light whitespace-pre-line"
        style={{ textShadow: '0 3px 16px rgba(0,0,0,0.8)', fontFamily: 'Barlow Semi Condensed, sans-serif', fontWeight: 300, fontSize: '10rem' }}
      >
        {customHeading.replace(/\s*\/n\s*/gi, '\n')}
      </h1>
    </div>
  );
}
