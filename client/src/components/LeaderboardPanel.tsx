import { Award, Medal, Trophy } from 'lucide-react';
import type { LeaderboardEntry, User } from '../types';

interface LeaderboardPanelProps {
  entries: LeaderboardEntry[];
  currentUser: User | null;
}

export function LeaderboardPanel({ entries, currentUser }: LeaderboardPanelProps) {
  return (
    <section aria-label="Live leaderboard" className="glass-card rounded-2xl p-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-bold text-white flex items-center gap-2">
          <Trophy className="w-4 h-4 text-amber-400" />
          Live Leaderboard
        </h2>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          {entries.length} {entries.length === 1 ? 'fan' : 'fans'}
        </span>
      </div>

      {entries.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-400">
          <Award className="w-6 h-6 mx-auto mb-2 opacity-40" />
          No predictions scored yet. Predict the next over to claim #1!
        </div>
      ) : (
        <ul className="space-y-1.5 max-h-[360px] overflow-y-auto custom-scroll pr-1">
          {entries.map((entry) => {
            const isMe = currentUser?.id === entry.userId;
            return (
              <li
                key={entry.userId}
                className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 border text-xs tabular-nums ${
                  isMe
                    ? 'bg-emerald-500/10 border-emerald-500/35'
                    : entry.rank === 1
                    ? 'bg-amber-500/10 border-amber-500/30'
                    : 'bg-pitch-850/70 border-slate-800/80'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center font-mono text-[11px] font-extrabold shrink-0 ${
                      entry.rank === 1
                        ? 'bg-amber-500 text-pitch-950'
                        : entry.rank === 2
                        ? 'bg-slate-300 text-pitch-950'
                        : entry.rank === 3
                        ? 'bg-orange-600 text-white'
                        : 'bg-pitch-800 text-slate-400'
                    }`}
                  >
                    {entry.rank <= 3 ? <Medal className="w-3.5 h-3.5" /> : entry.rank}
                  </span>

                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">
                      {entry.name}
                      {isMe && (
                        <span className="ml-1.5 text-[10px] font-bold text-emerald-400">(You)</span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {entry.exactHits} exact • {entry.nearHits} close • {entry.totalPredictions} picks
                    </div>
                  </div>
                </div>

                <div className="text-right font-mono shrink-0">
                  <div className="text-sm font-extrabold text-amber-300">{entry.points}</div>
                  <div className="text-[9px] uppercase tracking-wider text-slate-500">pts</div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
