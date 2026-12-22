import { useState } from 'react';
import { FastForward, Play, RotateCcw, ShieldCheck, X } from 'lucide-react';
import { api } from '../api';

interface AdminDrawerProps {
  open: boolean;
  matchId: string;
  token: string;
  onClose: () => void;
}

export function AdminDrawer({ open, matchId, token, onClose }: AdminDrawerProps) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!open) return null;

  async function run(label: string, payload: { count?: number; override?: Record<string, unknown>; reset?: boolean }) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await api.simulate(matchId, payload, token);
      setMessage(`${label} complete (seq #${res.scorecard?.lastSeq ?? '—'}).`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Admin simulator controls"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md glass-card rounded-2xl p-5 space-y-4 border-amber-500/30"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-amber-300 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4" />
            Admin Match Simulator ({matchId})
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin panel"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => run('Simulate 1 ball', { count: 1 })}
            className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs font-bold hover:bg-emerald-500/25 disabled:opacity-40"
          >
            <Play className="w-3.5 h-3.5" /> +1 Ball
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run('Simulate 6 balls', { count: 6 })}
            className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-sky-500/15 border border-sky-500/40 text-sky-200 text-xs font-bold hover:bg-sky-500/25 disabled:opacity-40"
          >
            <FastForward className="w-3.5 h-3.5" /> +6 Balls
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run('Trigger FOUR', { override: { runsOffBat: 4 } })}
            className="py-2 rounded-xl bg-sky-500/20 text-sky-300 text-xs font-bold hover:bg-sky-500/30 disabled:opacity-40"
          >
            Bowl a FOUR
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run('Trigger SIX', { override: { runsOffBat: 6 } })}
            className="py-2 rounded-xl bg-amber-500/20 text-amber-300 text-xs font-bold hover:bg-amber-500/30 disabled:opacity-40"
          >
            Bowl a SIX
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run('Trigger WICKET', { override: { isWicket: true, wicketType: 'bowled' } })}
            className="py-2 rounded-xl bg-rose-500/20 text-rose-300 text-xs font-bold hover:bg-rose-500/30 disabled:opacity-40"
          >
            Trigger WICKET
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run('Trigger WIDE', { override: { extraType: 'wide', extraRuns: 1 } })}
            className="py-2 rounded-xl bg-purple-500/20 text-purple-300 text-xs font-bold hover:bg-purple-500/30 disabled:opacity-40"
          >
            Bowl a WIDE
          </button>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => run('Reset match cycle', { reset: true })}
          className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 text-xs font-semibold hover:text-white disabled:opacity-40"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Start Next Cycle (if completed)
        </button>

        {message && (
          <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-3 py-2">
            {message}
          </p>
        )}
      </div>
    </div>
  );
}
