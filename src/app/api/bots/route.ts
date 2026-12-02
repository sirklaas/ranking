import { NextResponse } from 'next/server';
import { getServerPocketBase } from '@/lib/pbServer';
import { makeJefs } from '@/lib/jef-bots';
import { isJefRehearsal } from '@/show/rehearsal.mjs';
import { isShowId, showIdFromHeadings } from '../../../../rankingengine/packs';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('session');
  if (!id || id === 'latest') return NextResponse.json({ error: 'Kies een repetitiesessie.' }, { status: 400 });
  try {
    const pb = await getServerPocketBase();
    const session = await pb.collection('ranking').getOne(id, { $autoCancel: false });
    if (!isJefRehearsal(session)) return NextResponse.json({ error: 'Dit is geen Jef-repetitie.' }, { status: 400 });
    return NextResponse.json({ session, bots: makeJefs(session.nr_players, session.nr_teams) });
  } catch {
    return NextResponse.json({ error: 'Repetitie niet gevonden.' }, { status: 404 });
  }
}

export async function POST(request: Request) {
  try {
    const { count, teams, variant, templateId } = await request.json();
    let bots;
    try { bots = makeJefs(count, teams); } catch (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 400 });
    }
    if (!isShowId(variant)) return NextResponse.json({ error: 'Kies een geldige show.' }, { status: 400 });
    const pb = await getServerPocketBase();
    let headings: Record<string, unknown> = {};
    if (templateId) {
      if (templateId === 'latest') return NextResponse.json({ error: 'Kies een specifieke sessie.' }, { status: 400 });
      const template = await pb.collection('ranking').getOne(templateId, { $autoCancel: false });
      const source = typeof template.headings === 'string' ? JSON.parse(template.headings) : template.headings;
      // Copy slide customizations only; no audience, votes or activation metadata.
      if (showIdFromHeadings(source) === variant) {
        headings = Object.fromEntries(Object.entries(source || {}).filter(([key]) => /^\d{2}\/\d{2}$/.test(key)));
      }
    }
    const session = await pb.collection('ranking').create({
      showname: `Jef repetitie — ${variant}`, city: 'Repetitie', nr_players: count, nr_teams: teams,
      playernames: bots.map(bot => bot.name).join(', '), priority: 0, current_fase: '01/01',
      headings: JSON.stringify({ ...headings, _variant: variant, _jefRehearsal: true }),
      joined_players: [], teamleaders: {}, top3_state: {}, top10_state: {}, krakende_state: {}, endgame_state: {},
    }, { $autoCancel: false });
    return NextResponse.json({ session, bots }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Repetitie maken mislukt. Probeer opnieuw.' }, { status: 500 });
  }
}
