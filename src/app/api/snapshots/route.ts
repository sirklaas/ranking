import { NextRequest, NextResponse } from 'next/server';
import { withSessionMutation } from '@/lib/sessionMutation.mjs';
import {
  createSessionSnapshot,
  getSessionSnapshots,
  restoreSessionSnapshot,
} from '@/lib/snapshots';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const sessionId = (req.nextUrl.searchParams.get('sessionId') || '').trim();
    if (!sessionId) {
      return NextResponse.json({ error: 'Missing sessionId' }, { status: 400 });
    }
    const snapshots = getSessionSnapshots(sessionId);
    return NextResponse.json({ success: true, sessionId, snapshots });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const sessionId = String(body.sessionId || '').trim();
    const action = String(body.action || 'create');
    if (!sessionId) {
      return NextResponse.json({ error: 'Missing sessionId' }, { status: 400 });
    }

    return await withSessionMutation(sessionId, async () => {
      if (action === 'create') {
        const reason = String(body.reason || 'manual');
        const actor = String(body.actor || 'presenter');
        const snapshot = await createSessionSnapshot(sessionId, reason, actor);
        return NextResponse.json({ success: true, snapshot });
      }

      if (action === 'restore') {
        const snapshotId = String(body.snapshotId || '').trim();
        if (!snapshotId) {
          return NextResponse.json({ error: 'Missing snapshotId' }, { status: 400 });
        }
        const actor = String(body.actor || 'presenter');
        const result = await restoreSessionSnapshot(sessionId, snapshotId, actor);
        return NextResponse.json({
          success: true,
          restoredFromId: result.restoredFromId,
          backupSnapshotId: result.backupSnapshotId,
          session: result.restored,
        });
      }

      return NextResponse.json({ error: 'Unknown snapshot action' }, { status: 400 });
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const status = message.includes('not found') ? 404 : message.includes('Invalid') || message.includes('mismatch') ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
