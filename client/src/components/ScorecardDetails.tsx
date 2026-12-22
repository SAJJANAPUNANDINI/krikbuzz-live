import { useState } from 'react';
import { ClipboardList } from 'lucide-react';
import type { Scorecard } from '../types';
import { tokenStyle } from './Scoreboard';

interface ScorecardDetailsProps {
  scorecard: Scorecard | null;
}

export function ScorecardDetails({ scorecard }: ScorecardDetailsProps) {
  const [selectedInnings, setSelectedInnings] = useState<number>(scorecard?.currentInnings || 1);

  if (!scorecard || scorecard.innings.length === 0) {
    return (
      <section className="glass-card rounded-2xl p-6 text-center text-xs text-slate-400">
        No scorecard data yet.
      </section>
    );
  }

  const inn =
    scorecard.innings.find((i) => i.innings === selectedInnings) ||
    scorecard.innings[scorecard.innings.length - 1];

  return (
    <section aria-label="Full scorecard" className="glass-card rounded-2xl p-4 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-white flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-sky-400" />
          Full Scorecard
        </h2>

        <div className="flex items-center gap-1 bg-pitch-900 p-0.5 rounded-lg border border-slate-800">
          {scorecard.innings.map((i) => (
            <button
              key={i.innings}
              type="button"
              onClick={() => setSelectedInnings(i.innings)}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition tabular-nums ${
                inn.innings === i.innings
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {i.battingTeam} {i.runs}/{i.wickets}
            </button>
          ))}
        </div>
      </div>

      {/* Batting Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
            <tr>
              <th className="py-2 pr-2 font-semibold">Batter</th>
              <th className="py-2 px-1.5 text-right font-semibold">R</th>
              <th className="py-2 px-1.5 text-right font-semibold">B</th>
              <th className="py-2 px-1.5 text-right font-semibold">4s</th>
              <th className="py-2 px-1.5 text-right font-semibold">6s</th>
              <th className="py-2 pl-1.5 text-right font-semibold">SR</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 tabular-nums">
            {inn.batters.map((b) => (
              <tr key={b.name} className="hover:bg-slate-800/30">
                <td className="py-2 pr-2">
                  <div className="font-semibold text-slate-100">
                    {b.name}
                    {!b.isOut && <span className="text-emerald-400 ml-1">*</span>}
                  </div>
                  <div className="text-[10px] text-slate-400">{b.dismissal}</div>
                </td>
                <td className="py-2 px-1.5 text-right font-mono font-bold text-white">{b.runs}</td>
                <td className="py-2 px-1.5 text-right font-mono text-slate-300">{b.balls}</td>
                <td className="py-2 px-1.5 text-right font-mono text-slate-300">{b.fours}</td>
                <td className="py-2 px-1.5 text-right font-mono text-slate-300">{b.sixes}</td>
                <td className="py-2 pl-1.5 text-right font-mono text-slate-300">
                  {b.strikeRate.toFixed(1)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-2 pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 tabular-nums">
          <span>
            Extras: <strong className="text-slate-200">{inn.extras.total}</strong> (wd{' '}
            {inn.extras.wides}, nb {inn.extras.noballs}, b {inn.extras.byes}, lb {inn.extras.legbyes})
          </span>
          <span className="font-mono font-semibold text-slate-200">
            Total: {inn.runs}/{inn.wickets} ({inn.overs} ov, RR {inn.runRate.toFixed(2)})
          </span>
        </div>
      </div>

      {/* Bowling Table */}
      <div className="overflow-x-auto">
        <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">Bowling</h3>
        <table className="w-full text-xs text-left">
          <thead className="text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
            <tr>
              <th className="py-2 pr-2 font-semibold">Bowler</th>
              <th className="py-2 px-1.5 text-right font-semibold">O</th>
              <th className="py-2 px-1.5 text-right font-semibold">M</th>
              <th className="py-2 px-1.5 text-right font-semibold">R</th>
              <th className="py-2 px-1.5 text-right font-semibold">W</th>
              <th className="py-2 pl-1.5 text-right font-semibold">Econ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 tabular-nums">
            {inn.bowlers.map((bw) => (
              <tr key={bw.name} className="hover:bg-slate-800/30">
                <td className="py-2 pr-2 font-semibold text-slate-100">{bw.name}</td>
                <td className="py-2 px-1.5 text-right font-mono text-slate-300">{bw.overs}</td>
                <td className="py-2 px-1.5 text-right font-mono text-slate-300">{bw.maidens}</td>
                <td className="py-2 px-1.5 text-right font-mono text-slate-300">{bw.runsConceded}</td>
                <td className="py-2 px-1.5 text-right font-mono font-bold text-rose-400">
                  {bw.wickets}
                </td>
                <td className="py-2 pl-1.5 text-right font-mono text-slate-300">
                  {bw.economy.toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Fall of Wickets */}
      {inn.fallOfWickets.length > 0 && (
        <div>
          <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
            Fall of Wickets
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {inn.fallOfWickets.map((fow) => (
              <span
                key={fow.seq}
                className="px-2 py-1 rounded-lg bg-pitch-850 border border-slate-800 text-[11px] text-slate-300 tabular-nums"
              >
                <strong className="text-rose-400 font-mono">
                  {fow.wicket}-{fow.runs}
                </strong>{' '}
                {fow.batter} ({fow.overs})
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Over-by-over breakdown */}
      {inn.overSummaries.length > 0 && (
        <div>
          <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
            Over Summary
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {[...inn.overSummaries].reverse().map((ov) => (
              <div
                key={ov.over}
                className="rounded-xl bg-pitch-850/70 border border-slate-800/80 p-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-slate-200 flex items-center gap-1.5">
                    Over {ov.over}
                    <span className="text-slate-500 font-normal truncate">• {ov.bowler}</span>
                  </div>
                  <div className="flex items-center gap-1 mt-1 flex-wrap">
                    {ov.tokens.map((tok, i) => (
                      <span
                        key={i}
                        className={`min-w-[20px] h-5 px-1 rounded-full ring-1 text-[10px] font-mono font-bold inline-flex items-center justify-center ${tokenStyle(tok)}`}
                      >
                        {tok}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-xs font-bold text-white">{ov.runs} runs</div>
                  {ov.wickets > 0 && (
                    <div className="text-[10px] text-rose-400 font-bold">
                      {ov.wickets} wkt{ov.wickets > 1 ? 's' : ''}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
