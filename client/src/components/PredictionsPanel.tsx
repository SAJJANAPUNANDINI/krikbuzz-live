import { useState } from 'react';
import { CheckCircle2, Clock, Lock, Target, Trophy } from 'lucide-react';
import type { Prediction, PredictionBucket, Scorecard, User } from '../types';

interface PredictionsPanelProps {
  scorecard: Scorecard | null;
  predictions: Prediction[];
  user: User | null;
  onSubmit: (innings: number, over: number, bucket: PredictionBucket) => Promise<void>;
  onRequireAuth: () => void;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; hint: string }> = [
  { value: '0-5', label: '0–5', hint: 'Tight over' },
  { value: '6-10', label: '6–10', hint: 'Balanced over' },
  { value: '11+', label: '11+', hint: 'Big over!' },
];

export function PredictionsPanel({
  scorecard,
  predictions,
  user,
  onSubmit,
  onRequireAuth,
}: PredictionsPanelProps) {
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const nextTarget = scorecard?.nextPredictable || null;
  const existingForNext = nextTarget
    ? predictions.find(
        (p) =>
          p.cycle === scorecard?.cycle &&
          p.innings === nextTarget.innings &&
          p.over === nextTarget.over
      )
    : null;

  async function handlePredict() {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!nextTarget) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await onSubmit(nextTarget.innings, nextTarget.over, selectedBucket);
      setFeedback({
        kind: 'ok',
        text: `Locked in "${selectedBucket}" for Innings ${nextTarget.innings}, Over ${nextTarget.over}!`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not save prediction',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-label="Over predictions" className="glass-card rounded-2xl p-4 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Target className="w-4 h-4 text-amber-400" />
            Predict the Next Over
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Exact bucket: <strong className="text-emerald-300">10 pts</strong> • Adjacent bucket:{' '}
            <strong className="text-amber-300">3 pts</strong> • Locks when over starts
          </p>
        </div>
      </div>

      {/* Active Prediction Box */}
      {!nextTarget ? (
        <div className="rounded-xl bg-pitch-850 border border-slate-800 p-4 text-xs text-slate-400 flex items-center gap-2">
          <Lock className="w-4 h-4 text-slate-500" />
          No upcoming over available right now — wait for the next match cycle.
        </div>
      ) : existingForNext ? (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <div className="text-xs font-bold text-emerald-200">
                Prediction locked for Inn {nextTarget.innings}, Over {nextTarget.over}
              </div>
              <div className="text-[11px] text-emerald-300/80">
                Your pick: <strong className="font-mono">{existingForNext.bucket}</strong> runs
              </div>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-[10px] font-bold text-emerald-300 uppercase">
            Pending
          </span>
        </div>
      ) : (
        <div className="rounded-xl bg-pitch-850/90 border border-slate-800 p-3.5 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-white flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              Innings {nextTarget.innings} • Over {nextTarget.over}
            </span>
            <span className="text-[10px] font-semibold text-emerald-300 uppercase tracking-wide">
              Open now
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Select runs bucket">
            {BUCKETS.map((b) => {
              const active = selectedBucket === b.value;
              return (
                <button
                  key={b.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setSelectedBucket(b.value)}
                  className={`rounded-xl py-2.5 px-2 border text-center transition ${
                    active
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200 shadow-sm'
                      : 'bg-pitch-900 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="text-sm font-mono font-extrabold">{b.label}</div>
                  <div className="text-[10px] opacity-75">{b.hint}</div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={handlePredict}
            className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-pitch-950 font-extrabold text-xs transition"
          >
            {user
              ? submitting
                ? 'Locking in…'
                : `Lock "${selectedBucket}" for Over ${nextTarget.over}`
              : 'Sign in to Predict'}
          </button>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`px-3 py-2 rounded-xl text-xs border ${
            feedback.kind === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Prediction History */}
      <div>
        <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
          Your Predictions
        </h3>
        {!user ? (
          <p className="text-xs text-slate-500">Sign in to track your predictions and earn points.</p>
        ) : predictions.length === 0 ? (
          <p className="text-xs text-slate-500">No predictions yet. Pick your first over above!</p>
        ) : (
          <ul className="space-y-1.5 max-h-[260px] overflow-y-auto custom-scroll pr-1">
            {predictions.slice(0, 15).map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-pitch-850/70 border border-slate-800/80 px-3 py-2 text-xs tabular-nums"
              >
                <div>
                  <span className="font-semibold text-slate-200">
                    Inn {p.innings} · Over {p.over}
                  </span>
                  <span className="ml-2 text-slate-400">
                    Pick: <strong className="font-mono text-slate-200">{p.bucket}</strong>
                  </span>
                </div>

                {p.status === 'pending' ? (
                  <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 text-[10px] font-semibold">
                    Pending
                  </span>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-slate-400 font-mono">
                      Actual {p.actualRuns} ({p.actualBucket})
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        p.points === 10
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : p.points === 3
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {p.points === 10 && <Trophy className="w-2.5 h-2.5" />}
                      +{p.points} pts
                    </span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
