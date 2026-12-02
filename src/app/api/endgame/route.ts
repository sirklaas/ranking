import { NextRequest, NextResponse } from 'next/server';
import { getServerPocketBase } from '@/lib/pbServer';
import {
  loadEndgameSession,
  saveEndgameSession,
  saveEndgameSessionDurable,
  resetEndgameSession,
  getEndgamePersistenceStatus,
  applyRankingCardMunten,
  type EndgameStage,
} from '@/lib/endgameSession';
import { createSessionSnapshot } from '@/lib/snapshots';
import { withSessionMutation } from '@/lib/sessionMutation.mjs';
import { createEndgameMetaResolver } from '@/lib/endgameMeta.mjs';
import { getFinaleCards, showIdFromHeadings } from '../../../../rankingengine/packs.ts';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export type { EndgameStage };

interface SessionMeta {
  showId: string;
  showname: string;
  nrTeams: number;
  photocircle: string;
  photoAppDisabled: boolean;
}

const getSessionMeta: (sessionId: string) => Promise<SessionMeta> = createEndgameMetaResolver(async (sessionId: string) => {
  const pb = await getServerPocketBase();
  const rec = await pb.collection('ranking').getOne(sessionId, { $autoCancel: false });
  let photoAppDisabled = false;
  try {
    const h = typeof rec.headings === 'string' ? JSON.parse(rec.headings) : rec.headings;
    photoAppDisabled = Boolean(h?._disablePhotoApp);
  } catch {}
  return {
    showId: showIdFromHeadings(rec.headings),
    showname: String(rec.showname || rec.gamename || 'Ranking Show'),
    nrTeams: Math.max(1, Number(rec.nr_teams) || 4),
    photocircle: String(rec.photocircle || ''),
    photoAppDisabled,
  };
});

export async function GET(req: NextRequest) {
  const sessionId = (
    req.nextUrl.searchParams.get('sessionId') ||
    req.nextUrl.searchParams.get('showId') ||
    ''
  ).trim();

  if (!sessionId) {
    return NextResponse.json({ error: 'Missing sessionId' }, { status: 400 });
  }

  const session = await loadEndgameSession(sessionId);
  let meta: SessionMeta;
  try {
    meta = await getSessionMeta(sessionId);
  } catch {
    return NextResponse.json({ error: 'Showgegevens tijdelijk niet beschikbaar. Probeer opnieuw.' }, { status: 503 });
  }

  // ~100-byte slim phone endpoint with ETag / 304 Not Modified — NEVER leaks card outcomes before reveal!
  if (req.nextUrl.searchParams.get('slim') === '1') {
    const team = Number(req.nextUrl.searchParams.get('team') || 0);
    const slimBody = {
      s: session.stage,
      c: session.activeCardId,
      t: session.activeTeamNumber,
      n: session.activeTeamNumber ? `Team ${session.activeTeamNumber}` : '',
      m: team ? session.assignments[team] || '' : '',
      r: team && session.revealed.includes(team) ? 1 : 0,
      sc: session.muntenEnabled && team ? (session.scores[team] ?? null) : null,
      p: meta.photoAppDisabled ? 1 : 0,
      v: meta.showId,
    };
    const json = JSON.stringify(slimBody);
    let h = 5381;
    for (let i = 0; i < json.length; i++) h = ((h << 5) + h + json.charCodeAt(i)) | 0;
    const etag = `"${(h >>> 0).toString(36)}"`;

    if (req.headers.get('if-none-match') === etag || req.nextUrl.searchParams.get('v') === etag) {
      return new NextResponse(null, {
        status: 304,
        headers: { ETag: etag, 'Cache-Control': 'no-store' },
      });
    }
    return new NextResponse(json, {
      headers: { 'Content-Type': 'application/json', ETag: etag, 'Cache-Control': 'no-store' },
    });
  }

  return NextResponse.json(
    {
      ...session,
      showId: meta.showId,
      nrTeams: meta.nrTeams,
      showname: meta.showname,
      persistence: getEndgamePersistenceStatus(sessionId),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const sessionId = String(body.sessionId || body.showId || '').trim();
    if (!sessionId) {
      return NextResponse.json({ error: 'sessionId required' }, { status: 400 });
    }

    return await withSessionMutation(`${sessionId}:endgame`, async () => {
      const session = await loadEndgameSession(sessionId);
      let meta: SessionMeta;
      try {
        meta = await getSessionMeta(sessionId);
      } catch {
        return NextResponse.json({ error: 'Showgegevens tijdelijk niet beschikbaar. Probeer opnieuw.' }, { status: 503 });
      }
      if (body.showVariant && body.showVariant !== meta.showId) {
        return NextResponse.json({ error: 'De geselecteerde show komt niet overeen met deze sessie. Vernieuw de pagina.' }, { status: 409 });
      }
      const packCards = getFinaleCards(meta.showId);

      const action = String(body.action || '');

      if (action === 'skip_trailer' || action === 'grid') {
        session.stage = 'idle';
        session.activeCardId = '';
        session.activeTeamNumber = 0;
        const saved = saveEndgameSession(sessionId, session);
        return NextResponse.json({ ok: true, ...saved, nrTeams: meta.nrTeams });
      }

      if (action === 'trailer') {
        session.stage = 'trailer';
        session.activeCardId = '';
        session.activeTeamNumber = 0;
        const saved = saveEndgameSession(sessionId, session);
        return NextResponse.json({ ok: true, ...saved, nrTeams: meta.nrTeams });
      }

      if (action === 'finale') {
        session.stage = session.stage === 'finale' ? 'idle' : 'finale';
        session.activeCardId = '';
        session.activeTeamNumber = 0;
        session.prevScores = {};
        const saved = saveEndgameSession(sessionId, session);
        return NextResponse.json({ ok: true, ...saved, nrTeams: meta.nrTeams });
      }

      if (action === 'reset') {
        try {
          await createSessionSnapshot(sessionId, 'before_endgame_reset', 'presenter');
        } catch (snapErr) {
          console.warn('[api/endgame] Pre-reset snapshot failed:', snapErr);
        }
        const fresh = resetEndgameSession(sessionId, 'idle');
        return NextResponse.json({
          ok: true,
          ...fresh,
          nrTeams: meta.nrTeams,
          persistence: getEndgamePersistenceStatus(sessionId),
        });
      }

      if (action === 'set_munten') {
        if (typeof body.muntenEnabled === 'boolean') {
          session.muntenEnabled = body.muntenEnabled;
        }
        if (body.scores && typeof body.scores === 'object') {
          const nextScores: Record<number, number> = {};
          for (let t = 1; t <= meta.nrTeams; t++) {
            nextScores[t] = Math.max(
              0,
              Math.round(Number((body.scores as Record<string, unknown>)[t] ?? session.scores[t] ?? 10))
            );
          }
          session.scores = nextScores;
        }
        const saved = saveEndgameSession(sessionId, session);
        return NextResponse.json({ ok: true, ...saved, nrTeams: meta.nrTeams });
      }

      if (action === 'select_card') {
        const cardId = String(body.cardId || '');
        if (!packCards.some((c) => c.id === cardId)) {
          return NextResponse.json({ error: 'Ongeldige kaart' }, { status: 400 });
        }
        if (session.usedCards.includes(cardId)) {
          return NextResponse.json({ error: 'Deze kaart is al gespeeld' }, { status: 409 });
        }
        session.activeCardId = cardId;
        session.activeTeamNumber = 0;
        session.prevScores = {};
        session.stage = 'card_selected';
        const saved = saveEndgameSession(sessionId, session);
        return NextResponse.json({ ok: true, ...saved, nrTeams: meta.nrTeams });
      }

      if (action === 'assign_team') {
        const teamNumber = Number(body.teamNumber || 0);
        const cardId = String(body.cardId || session.activeCardId || '');
        if (teamNumber < 1 || teamNumber > 12 || !packCards.some((c) => c.id === cardId)) {
          return NextResponse.json({ error: 'Kies eerst een kaart en daarna een team' }, { status: 400 });
        }
        if (session.usedCards.includes(cardId)) {
          return NextResponse.json({ error: 'Deze kaart is al gespeeld' }, { status: 409 });
        }
        for (const [tNum, cId] of Object.entries(session.assignments)) {
          if (cId === cardId && Number(tNum) !== teamNumber) {
            delete session.assignments[Number(tNum)];
          }
        }
        session.assignments[teamNumber] = cardId;
        session.activeCardId = cardId;
        session.activeTeamNumber = teamNumber;
        session.stage = 'team_assigned';
        const saved = saveEndgameSession(sessionId, session);
        return NextResponse.json({ ok: true, ...saved, nrTeams: meta.nrTeams });
      }

      if (action === 'advance') {
        if (session.stage === 'trailer') {
          session.stage = 'idle';
          const saved = saveEndgameSession(sessionId, session);
          return NextResponse.json({ ok: true, ...saved, nrTeams: meta.nrTeams });
        }

        // Allow immediate reveal from either team_assigned OR card_selected (if teams use physical coins without picking a team button)
        if (session.stage === 'team_assigned' || session.stage === 'card_selected') {
          if (session.activeTeamNumber > 0 && !session.revealed.includes(session.activeTeamNumber)) {
            session.revealed.push(session.activeTeamNumber);
          }
          if (session.activeCardId && !session.usedCards.includes(session.activeCardId)) {
            session.usedCards.push(session.activeCardId);
          }
          session.stage = 'revealed';
          const { session: saved, persistence } = await saveEndgameSessionDurable(sessionId, session);
          return NextResponse.json({ ok: true, ...saved, nrTeams: meta.nrTeams, persistence });
        }

        if (session.stage === 'revealed') {
          // If digital munten bar is enabled & a team was assigned, animate munten math; otherwise go straight to next card!
          if (session.muntenEnabled && session.activeTeamNumber >= 1 && session.activeCardId) {
            const card = packCards.find((c) => c.id === session.activeCardId);
            if (card && !session.calculatedCards.includes(card.id)) {
              const curScores: Record<number, number> = {};
              for (let t = 1; t <= meta.nrTeams; t++) {
                curScores[t] = session.scores[t] ?? 10;
              }
              session.prevScores = { ...curScores };
              session.scores = applyRankingCardMunten(
                curScores,
                session.activeTeamNumber,
                card.line1,
                card.line2,
                meta.nrTeams
              );
              session.calculatedCards.push(card.id);
              if (!session.calculated.includes(session.activeTeamNumber)) {
                session.calculated.push(session.activeTeamNumber);
              }
            }
            session.stage = 'calculated';
            const { session: saved, persistence } = await saveEndgameSessionDurable(sessionId, session);
            return NextResponse.json({ ok: true, ...saved, nrTeams: meta.nrTeams, persistence });
          }

          session.stage = 'idle';
          session.activeCardId = '';
          session.activeTeamNumber = 0;
          session.prevScores = {};
          const saved = saveEndgameSession(sessionId, session);
          return NextResponse.json({ ok: true, ...saved, nrTeams: meta.nrTeams });
        }

        if (session.stage === 'calculated') {
          session.stage = 'idle';
          session.activeCardId = '';
          session.activeTeamNumber = 0;
          session.prevScores = {};
          const saved = saveEndgameSession(sessionId, session);
          return NextResponse.json({ ok: true, ...saved, nrTeams: meta.nrTeams });
        }

        return NextResponse.json({ ok: true, ...session, nrTeams: meta.nrTeams });
      }

      return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    });
  } catch (err) {
    console.error('[api/endgame] POST error:', err);
    return NextResponse.json({ error: 'Endgame action failed' }, { status: 500 });
  }
}
