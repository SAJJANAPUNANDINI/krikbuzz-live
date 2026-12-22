import { useState } from 'react';
import { Activity, Filter, Sparkles } from 'lucide-react';
import type { Ball } from '../types';
import { tokenStyle } from './Scoreboard';

interface BallFeedProps {
  balls: Ball[];
  loading: boolean;
}

type FilterMode = 'all' | 'boundaries' | 'wickets';

function ballBadge(ball: Ball) {
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'wide') return ball.extraRuns > 1 ? `${ball.extraRuns}wd` : 'wd';
  if (ball.extraType === 'noball') return ball.totalRuns > 1 ? `${ball.totalRuns}nb` : 'nb';
  if (ball.extraType === 'bye') return `${ball.extraRuns}b`;
  if (ball.extraType === 'legbye') return `${ball.extraRuns}lb`;
  return String(ball.runsOffBat);
}

export function BallFeed({ balls, loading }: BallFeedProps) {
  const [filter, setFilter] = useState<FilterMode>('all');

  const filtered = balls.filter((b) => {
    if (filter === 'boundaries') return b.runsOffBat === 4 || b.runsOffBat === 6;
    if (filter === 'wickets') return b.isWicket;
    return true;
  });

  return (
    <section aria-label="Ball by ball commentary" className="glass-card rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-sm font-bold text-white flex items-center gap-2">
          <Activity className="w-4 h-4 text-emerald-400" />
          Ball-by-Ball Commentary
        </h2>

        <div className="flex items-center gap-1 bg-pitch-900 p-0.5 rounded-lg border border-slate-800">
          {(['all', 'boundaries', 'wickets'] as FilterMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFilter(mode)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize transition ${
                filter === mode
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {mode === 'boundaries' ? '4s & 6s' : mode}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="space-y-2.5 py-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-14 rounded-xl bg-slate-800/50 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-10 text-center text-slate-400 text-xs">
          <Filter className="w-6 h-6 mx-auto mb-2 opacity-40" />
          {balls.length === 0
            ? 'Waiting for the first delivery…'
            : `No ${filter} recorded yet in this match.`}
        </div>
      ) : (
        <ul className="space-y-2 max-h-[540px] overflow-y-auto custom-scroll pr-1">
          {filtered.map((ball) => {
            const tok = ballBadge(ball);
            return (
              <li
                key={`${ball.matchId}-${ball.seq}`}
                className={`rounded-xl p-3 border transition animate-ballPop ${
                  ball.isWicket
                    ? 'bg-rose-500/10 border-rose-500/35'
                    : ball.runsOffBat === 6
                    ? 'bg-amber-500/10 border-amber-500/30'
                    : ball.runsOffBat === 4
                    ? 'bg-sky-500/8 border-sky-500/25'
                    : 'bg-pitch-850/70 border-slate-800/80'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center shrink-0 w-10">
                    <span
                      className={`min-w-[30px] h-7 px-1.5 rounded-full ring-1 inline-flex items-center justify-center text-xs font-mono font-bold tabular-nums ${tokenStyle(tok)}`}
                    >
                      {tok}
                    </span>
                    <span className="mt-1 text-[10px] font-mono text-slate-400 tabular-nums">
                      {ball.label}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs mb-1">
                      <span className="font-semibold text-slate-100">
                        {ball.bowler} <span className="text-slate-500 font-normal">to</span> {ball.batter}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                        #{ball.seq}
                        {ball.replayed ? ' · replayed' : ''}
                      </span>
                    </div>

                    {ball.commentary ? (
                      <p className="text-xs text-slate-300 leading-relaxed flex items-start gap-1.5">
                        <Sparkles className="w-3 h-3 text-emerald-400/80 mt-0.5 shrink-0" />
                        <span>{ball.commentary}</span>
                      </p>
                    ) : (
                      <p className="text-xs text-slate-500 italic">Generating AI commentary…</p>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
