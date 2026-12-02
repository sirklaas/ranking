import PocketBase from 'pocketbase';
import { resolveConfiguredPocketBaseUrl } from './pocketbaseUrl.mjs';
import { getShowPack, showIdFromHeadings, showMediaUrl, resolveAlias, DEFAULT_SHOW_ID } from '../../rankingengine/packs.ts';

/** Default headings of the default show. Per-session defaults come from the session's show pack. */
export const DEFAULT_HEADINGS = getShowPack(DEFAULT_SHOW_ID).headings;

let pbClient: PocketBase | null = null;
let motherfileRecordId: string | null = null;
function resolvePocketBaseUrl(): string {
  const envUrl = resolveConfiguredPocketBaseUrl(process.env.NEXT_PUBLIC_PB_URL, process.env.NEXT_PUBLIC_POCKETBASE_URL);
  if (envUrl) {
    return envUrl;
  }
  return (typeof window !== 'undefined' && window.location?.protocol === 'https:')
    ? 'https://pb.pinkmilk.eu'
    : 'http://127.0.0.1:8090';
}

// Client-side only - no build-time PocketBase dependency
export function getPocketBase(): PocketBase | null {
  if (typeof window === 'undefined') return null;
  if (!pbClient) {
    pbClient = new PocketBase(resolvePocketBaseUrl());
  }
  return pbClient;
}

// Motherfile types
export type MotherfileFases = Record<string, { heading: string; image?: string }>;
export interface MotherfileRecord {
  fases?: MotherfileFases;
  media?: string[];
}

// Motherfile (singleton) service
export const motherfileService = {
  async get(): Promise<MotherfileRecord> {
    const res = await fetch('/api/pb-motherfile', { cache: 'no-store' });
    if (!res.ok) throw new Error(`Motherfile GET failed: ${res.status}`);
    const json = await res.json();
    if (json?.meta?.recordId) motherfileRecordId = json.meta.recordId as string;
    return (json?.data as MotherfileRecord) || {};
  },

  setRecordId(id: string | null) {
    motherfileRecordId = id || null;
  },
  async update(data: Partial<MotherfileRecord>) {
    // Server route expects { fases }
    const res = await fetch('/api/pb-motherfile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error(`Motherfile PUT failed: ${res.status}`);
    return await res.json();
  },
  async uploadMedia(files: File | File[]) {
    const formData = new FormData();
    const arr = Array.isArray(files) ? files : [files];
    for (const f of arr) formData.append('media', f);
    const res = await fetch('/api/pb-motherfile', { method: 'POST', body: formData });
    if (!res.ok) throw new Error(`Motherfile media upload failed: ${res.status}`);
    return await res.json();
  },
  async listMedia(): Promise<string[]> {
    const rec = await this.get();
    const media = rec.media || [];
    return Array.isArray(media) ? media : (media ? [media] : []);
  },
  /** URL for a media name inside a show pack (showId from showIdFromHeadings). */
  fileUrl: (fileName: string | null | undefined, showId?: string | null): string => showMediaUrl(fileName, showId)

};

// Weekplanner service (TEXT ownerId, Date weekStart, JSON data)
export interface WeekplannerRecordData {
  ownerId: string; // e.g. "klaas" | "liza"
  weekStart: string; // ISO string at Monday 00:00:00.000Z
  data: unknown; // entire planner JSON
}

export interface WeekplannerRecord extends WeekplannerRecordData {
  id: string;
  created?: string;
  updated?: string;
}

export const weekplannerService = {
  collection: 'weekplanner',

  async findWeek(ownerId: string, weekStartISO: string): Promise<WeekplannerRecord | null> {
    const pb = getPocketBase();
    if (!pb) throw new Error('PocketBase not available');
    try {
      const rec = await pb.collection(this.collection).getFirstListItem(
        `ownerId = "${ownerId}" && weekStart = "${weekStartISO}"`
      );
      return rec as unknown as WeekplannerRecord;
    } catch {
      // 404 when not found
      return null;
    }
  },

  async createWeek(payload: WeekplannerRecordData): Promise<WeekplannerRecord> {
    const pb = getPocketBase();
    if (!pb) throw new Error('PocketBase not available');
    try {
      const rec = await pb
        .collection(this.collection)
        .create(payload as unknown as Record<string, unknown>);
      return rec as unknown as WeekplannerRecord;
    } catch (err) {
      if (typeof window !== 'undefined') {
        // Surface error in browser console
        console.warn('[weekplannerService.createWeek] failed', err);
      }
      throw err;
    }
  },

  async updateWeek(id: string, data: Partial<WeekplannerRecordData>): Promise<WeekplannerRecord> {
    const pb = getPocketBase();
    if (!pb) throw new Error('PocketBase not available');
    try {
      const rec = await pb
        .collection(this.collection)
        .update(id, data as unknown as Record<string, unknown>);
      return rec as unknown as WeekplannerRecord;
    } catch (err) {
      if (typeof window !== 'undefined') {
        console.warn('[weekplannerService.updateWeek] failed', err);
      }
      throw err;
    }
  },

  async upsertWeek(ownerId: string, weekStartISO: string, data: unknown): Promise<WeekplannerRecord> {
    const existing = await this.findWeek(ownerId, weekStartISO);
    if (existing) {
      return await this.updateWeek(existing.id, { data });
    }
    return await this.createWeek({ ownerId, weekStart: weekStartISO, data });
  },

  async getWeekById(id: string): Promise<WeekplannerRecord | null> {
    const pb = getPocketBase();
    if (!pb) throw new Error('PocketBase not available');
    try {
      const rec = await pb.collection(this.collection).getOne(id);
      return rec as unknown as WeekplannerRecord;
    } catch {
      return null;
    }
  }
};

// Helper functions for ranking management
export const rankingService = {
  // Create a new ranking game session
  async createSession(sessionData: {
    showname: string;
    city: string;
    nr_players: number;
    nr_teams: number;
    playernames: string;
  }) {
    const pb = getPocketBase();
    if (!pb) throw new Error('PocketBase not available');
    return await pb.collection('ranking').create(sessionData);
  },

  // Get all ranking sessions
  async getAllSessions() {
    const pb = getPocketBase();
    if (!pb) throw new Error('PocketBase not available');
    // Try priority-based sort first; fall back if priority field doesn't exist yet
    try {
      return await pb.collection('ranking').getFullList({
        sort: '-priority,-updated',
        requestKey: null,
      });
    } catch {
      return await pb.collection('ranking').getFullList({
        sort: '-updated',
        requestKey: null,
      });
    }
  },

  // Get ranking session by ID
  async getSessionById(id: string) {
    const pb = getPocketBase();
    if (!pb) throw new Error('PocketBase not available');
    return await pb.collection('ranking').getOne(id);
  },

  // Update ranking session
  async updateSession(id: string, data: Record<string, unknown>) {
    const pb = getPocketBase();
    if (!pb) throw new Error('PocketBase not available');
    return await pb.collection('ranking').update(id, data);
  },

  // Delete ranking session
  async deleteSession(id: string) {
    const pb = getPocketBase();
    if (!pb) throw new Error('PocketBase not available');
    return await pb.collection('ranking').delete(id);
  },

  // Subscribe to real-time updates
  subscribeToRankings(callback: (data: unknown) => void) {
    const pb = getPocketBase();
    if (!pb) throw new Error('PocketBase not available');
    return pb.collection('ranking').subscribe('*', callback);
  },

  // Subscribe to specific session updates
  async subscribeToSession(id: string, callback: (data: Record<string, unknown>) => void) {
    const pb = getPocketBase();
    if (!pb) throw new Error('PocketBase not available');
    return await pb.collection('ranking').subscribe(id, (e) => callback(e.record as Record<string, unknown>));
  },

  // Search sessions by show name or city
  async searchSessions(query: string) {
    const pb = getPocketBase();
    if (!pb) throw new Error('PocketBase not available');
    return await pb.collection('ranking').getFullList({
      filter: `showname ~ "${query}" || city ~ "${query}"`,
      sort: '-created'
    });
  },
};

// Additional helper functions for team management
export const teamService = {
  // Parse player names from comma-separated string
  parsePlayerNames: (playerNames: string): string[] => {
    if (!playerNames) return [];
    return playerNames
      .split(',')
      .map(name => name.trim())
      .filter(name => name.length > 0);
  },

  // Assign team numbers to player names by prefixing (rock-solid approach)
  assignTeamNumbersToPlayers: (playerNames: string[], numberOfTeams: number): string[] => {
    if (!playerNames.length || numberOfTeams === 0) return playerNames;

    // Assign team numbers by prefixing names
    return playerNames.map((player, index) => {
      const teamNumber = (index % numberOfTeams) + 1;
      const teamPrefix = teamNumber.toString().padStart(3, '0'); // 001, 002, etc.
      return `${teamPrefix} ${player}`;
    });
  },

  // Extract team number from prefixed player name
  getPlayerTeamNumber: (prefixedPlayerName: string): number => {
    const match = prefixedPlayerName.match(/^(\d{3})\s/);
    return match ? parseInt(match[1], 10) : 0;
  },

  // Remove team number prefix from player name for display
  getDisplayPlayerName: (prefixedPlayerName: string): string => {
    return prefixedPlayerName.replace(/^\d{3}\s/, '');
  },

  // Generate team assignments from player names (handles BOTH prefixed and unprefixed names)
  generateTeamAssignments: (playerNames: string[], numberOfTeams: number): { [key: number]: string[] } => {
    if (!playerNames.length || numberOfTeams === 0) return {};

    const teams: { [key: number]: string[] } = {};

    // Initialize teams
    for (let i = 1; i <= numberOfTeams; i++) {
      teams[i] = [];
    }

    const unprefixedPlayers: string[] = [];

    // First pass: Group players by explicit team prefix if they have one
    playerNames.forEach(playerName => {
      const explicitTeamNumber = teamService.getPlayerTeamNumber(playerName);
      if (explicitTeamNumber > 0 && explicitTeamNumber <= numberOfTeams) {
        const displayName = teamService.getDisplayPlayerName(playerName);
        teams[explicitTeamNumber].push(displayName);
      } else {
        // Player has no prefix (or invalid prefix), queue them for auto-distribution
        unprefixedPlayers.push(teamService.getDisplayPlayerName(playerName));
      }
    });

    // Second pass: Distribute unprefixed players sequentially to fill the rest of the teams
    if (unprefixedPlayers.length > 0) {
      const namesPerTeam = Math.ceil(unprefixedPlayers.length / numberOfTeams);
      unprefixedPlayers.forEach((playerName, index) => {
        const autoTeamNum = Math.floor(index / namesPerTeam) + 1;
        const finalTeamNum = Math.min(autoTeamNum, numberOfTeams);
        teams[finalTeamNum].push(playerName);
      });
    }

    return teams;
  },

  parseTeamAssignments: (teamAssignmentsJson: string): { [key: number]: string[] } => {
    try {
      return JSON.parse(teamAssignmentsJson) || {};
    } catch {
      return {};
    }
  },

  // Format player names to comma-separated string
  formatPlayerNames(names: string[]): string {
    return names.join(', ');
  },

  // Get team statistics
  getTeamStats(sessions: Array<Record<string, unknown>>) {
    const totalPlayers = sessions.reduce((sum, session) => {
      const s = session as { nr_players?: number };
      return sum + (s.nr_players || 0);
    }, 0);

    const totalTeams = sessions.reduce((sum, session) => {
      const s = session as { nr_teams?: number };
      return sum + (s.nr_teams || 0);
    }, 0);

    const cities = [...new Set(sessions.map(session => {
      const s = session as { city?: string };
      return s.city;
    }))];

    return {
      totalSessions: sessions.length,
      totalPlayers,
      totalTeams,
      uniqueCities: cities.length
    };
  }
};

// Predefined Source of Truth for frontend configurations.
// Any keys missing from the database (or having an empty image) will seamlessly fall back to these default values.


// Fases Management Helper Functions
export const faseService = {
  // Parse DB headings and fall back to the session's show pack for missing keys or empty images.
  // The show is read from headings._variant (chosen in /pre-presenter or the presenter).
  parseHeadings: (headingsInput: string | Record<string, any>): Record<string, { heading: string; image?: string }> => {
    let rawDb: Record<string, any> = {};
    try {
      if (typeof headingsInput === 'object' && headingsInput !== null) {
        rawDb = headingsInput;
      } else {
        rawDb = JSON.parse(headingsInput as string) || {};
      }
    } catch {
      rawDb = {};
    }

    const pack = getShowPack(showIdFromHeadings(rawDb));
    const merged: Record<string, { heading: string; image?: string }> = {};

    // 1. The show's own headings and media
    for (const [key, val] of Object.entries(pack.headings)) {
      merged[key] = { heading: val.heading, image: val.image || '' };
    }

    // 2. Session overrides (presenter edits)
    for (const [key, val] of Object.entries(rawDb)) {
      if (!val || typeof val !== 'object') continue;

      if (!merged[key]) {
        merged[key] = { heading: val.heading || '', image: val.image || '' };
        continue;
      }

      if (val.heading !== undefined) {
        merged[key].heading = val.heading;
      }
      // Only a non-empty image replaces the show's default image.
      // Round openers always use the pack's shared logo trailer (old sessions saved per-round trailers).
      if (pack.headings[key]?.roundTitle) continue;
      if (typeof val.image === 'string' && val.image.trim()) {
        let fixedImage = resolveAlias(pack, val.image.trim());

        // Recover defaults that were saved without an extension
        const defaultImage = pack.headings[key]?.image;
        if (defaultImage) {
          const dropExt = (f: string) => f.replace(/\.[^/.]+$/, '').toLowerCase();
          if (dropExt(fixedImage) === dropExt(defaultImage)) fixedImage = defaultImage;
        }
        merged[key].image = fixedImage;
      }
    }

    return merged;
  },

  // Get heading text for current fase
  getCurrentHeading: (headingsJson: string, currentFase: string): string => {
    const headings = faseService.parseHeadings(headingsJson);
    return headings[currentFase]?.heading || 'In welk team zit je?';
  },

  // Convert "/n" or "/N" to line breaks for display
  formatHeadingText: (headingText: string): string[] => {
    if (!headingText) return [];
    return headingText.split(/\/n/i).map(line => line.trim());
  },

  // Get image path for current fase
  getCurrentImage: (headingsJson: string, currentFase: string): string | null => {
    const headings = faseService.parseHeadings(headingsJson);
    return headings[currentFase]?.image || null;
  },

  // Validate fase format (XX/YY)
  isValidFaseFormat: (fase: string): boolean => {
    const regex = /^\d{2}\/\d{2}$/;
    return regex.test(fase);
  },

  // Navigate to next fase variant (01/00 → 01/01)
  getNextVariant: (currentFase: string): string => {
    if (!faseService.isValidFaseFormat(currentFase)) return '01/00';

    const [phase, variant] = currentFase.split('/').map(Number);
    const nextVariant = variant + 1;
    return `${phase.toString().padStart(2, '0')}/${nextVariant.toString().padStart(2, '0')}`;
  },

  // Navigate to next phase (01/XX → 02/00)
  getNextPhase: (currentFase: string): string => {
    if (!faseService.isValidFaseFormat(currentFase)) return '01/00';

    const [phase] = currentFase.split('/').map(Number);
    const nextPhase = phase + 1;
    return `${nextPhase.toString().padStart(2, '0')}/00`;
  },

  // We no longer inject huge schemas into the DB cleanly
  createDefaultHeadings: (): string => {
    return '{}';
  }
};

// Krakende Karakters vote service — uses separate PB collection for scalability
export interface KrakendeVote {
  id?: string;
  session_id: string;
  player_id: string;
  player_name: string;
  team_number: number;
  trait_id: string;
  fase: string; // 'positive' or 'negative'
}

export const krakendeVoteService = {
  /** Submit a vote via API route with deterministic idempotency and server receipt check */
  async submitVote(vote: Omit<KrakendeVote, 'id'>): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const idempotencyKey = `${vote.session_id}::krakende:${vote.fase}::${vote.player_id}`;
    try {
      const res = await fetch('/api/krakende-vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          sessionId: vote.session_id,
          playerId: vote.player_id,
          playerName: vote.player_name,
          teamNumber: vote.team_number,
          traitId: vote.trait_id,
          fase: vote.fase,
          idempotencyKey,
        }),
      });
      if (!res.ok) return false;
      const data = await res.json().catch(() => null);
      return Boolean(data && data.success === true);
    } catch (e) {
      console.error('[krakendeVoteService] submitVote error:', e);
      return false;
    } finally {
      clearTimeout(timer);
    }
  },

  /** Get all votes for a session (optionally filtered by fase) */
  async getVotes(sessionId: string, fase?: string): Promise<KrakendeVote[]> {
    try {
      let url = `/api/krakende-vote?sessionId=${encodeURIComponent(sessionId)}`;
      if (fase) url += `&fase=${encodeURIComponent(fase)}`;
      const res = await fetch(url);
      if (!res.ok) return [];
      const data = await res.json();
      return data.votes || [];
    } catch (e) {
      console.error('[krakendeVoteService] getVotes error:', e);
      return [];
    }
  },

  /** Clear all votes for a session (used on reset) */
  async clearVotes(sessionId: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/krakende-vote?sessionId=${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
      });
      return res.ok;
    } catch (e) {
      console.error('[krakendeVoteService] clearVotes error:', e);
      return false;
    }
  },
};
