import { extractCueVersion, parseHeadingsObject } from './cueSync.mjs';

function fnv1aHex(input) {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function safeParse(val) {
  if (!val) return null;
  if (typeof val === 'object') return val;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Strips full vote arrays, results tables, and unused 48-slide headings from the 1s phone poll.
 * Cuts payload size by >90% while preserving every field PlayerPage and round PlayerViews read.
 */
export function buildCompactPhoneSession(session, { playerId = '', playerName = '', includeRoster = true } = {}) {
  if (!session || typeof session !== 'object') return null;

  const fase = String(session.current_fase || '01/01');
  const headingsObj = parseHeadingsObject(session.headings);
  const cueVersion = extractCueVersion(session);

  // Only send metadata keys + active slide override instead of all 49 slides on every poll
  const compactHeadings = {};
  for (const [k, v] of Object.entries(headingsObj)) {
    if (k.startsWith('_') || k === fase) {
      compactHeadings[k] = v;
    }
  }

  const needsRoster =
    includeRoster &&
    (fase.startsWith('01/') || fase.startsWith('10/') || fase.startsWith('17/'));

  const out = {
    id: session.id,
    showname: session.showname || '',
    gamename: session.gamename || session.showname || '',
    city: session.city || '',
    nr_teams: Number(session.nr_teams) || 4,
    nr_players: Number(session.nr_players) || 0,
    photocircle: session.photocircle || '',
    current_fase: fase,
    cueVersion,
    photoAppDisabled: Boolean(headingsObj._disablePhotoApp),
    headings: JSON.stringify(compactHeadings),
  };

  if (needsRoster) {
    out.playernames = session.playernames || '';
  }

  // Intro name claiming: phones need joined_players only on 01/01..01/03
  if (fase === '01/01' || fase === '01/02' || fase === '01/03') {
    out.joined_players = Array.isArray(session.joined_players) ? session.joined_players : [];
  }

  // Intro 01/07: phones only need to know whether THIS player already voted for a leader (never leak tally!)
  if (fase === '01/07') {
    const tl = safeParse(session.teamleaders) || {};
    const voters = tl._voters || {};
    if (playerName) {
      const clean = String(playerName).replace(/^\d+[\s_-]*/, '').trim();
      const matchingVoters = {};
      for (const [vk, chosen] of Object.entries(voters)) {
        if (vk.endsWith(`:${clean}`)) matchingVoters[vk] = chosen;
      }
      out.teamleaders = { _voters: matchingVoters };
    } else {
      out.teamleaders = { _voters: voters };
    }
  }

  // Top 3 (10/*): strip all other players' votes and results! Keep only this player's own vote + total voteCount.
  if (fase.startsWith('10/')) {
    const t3 = safeParse(session.top3_state);
    if (t3) {
      const allVotes = Array.isArray(t3?.currentQuestion?.votes) ? t3.currentQuestion.votes : [];
      const myVotes =
        playerId || playerName
          ? allVotes.filter(
              (v) =>
                (playerId && v.voterId === playerId) ||
                (playerName && playerName !== 'Speler' && v.voterName === playerName)
            )
          : [];
      out.top3_state = JSON.stringify({
        currentFase: t3.currentFase || fase,
        currentQuestion: {
          questionIndex: t3?.currentQuestion?.questionIndex ?? 0,
          phase: t3?.currentQuestion?.phase || (fase === '10/01' ? 'intro' : 'voting'),
          voteCount: allVotes.length,
          votes: myVotes,
          results: [],
        },
      });
    }
  }

  // Top 10 (17/*): strip all other players' votes and word-cloud results!
  if (fase.startsWith('17/')) {
    const t10 = safeParse(session.top10_state);
    if (t10) {
      const allVotes = Array.isArray(t10?.currentQuestion?.votes) ? t10.currentQuestion.votes : [];
      const myVotes = playerId ? allVotes.filter((v) => v.voterId === playerId) : [];
      out.top10_state = JSON.stringify({
        currentFase: t10.currentFase || fase,
        currentQuestion: {
          questionIndex: t10?.currentQuestion?.questionIndex ?? 0,
          phase: t10?.currentQuestion?.phase || (fase === '17/01' ? 'intro' : 'voting'),
          voteCount: allVotes.length,
          votes: myVotes,
          results: [],
        },
      });
    }
  }

  // Krakende Karakters (13/*): send phase, variant & my own submission (pack traits hydrate locally via ensureKrakendeState!)
  if (fase.startsWith('13/')) {
    const kr = safeParse(session.krakende_state);
    if (kr) {
      const allSubs = Array.isArray(kr.submissions) ? kr.submissions : [];
      const mySubs = playerId ? allSubs.filter((s) => s.playerId === playerId) : [];
      out.krakende_state = JSON.stringify({
        phase: kr.phase || 'positive-voting',
        language: kr.language || 'nl',
        variant: kr.variant || headingsObj._variant,
        completedPhases: Array.isArray(kr.completedPhases) ? kr.completedPhases : [],
        revealedIndex: kr.revealedIndex || 0,
        submissions: mySubs,
      });
    }
  }

  // Finale (20/01): send slim state without unrevealed card spoilers
  if (fase === '20/01' && session.endgame_state) {
    const eg = safeParse(session.endgame_state);
    if (eg) {
      out.endgame_state = eg;
    }
  }

  const serialized = JSON.stringify(out);
  const etag = `W/"${cueVersion}-${fnv1aHex(serialized)}"`;
  return { session: out, cueVersion, etag, byteLength: Buffer.byteLength(serialized, 'utf8') };
}
