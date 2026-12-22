import { Sparkles, Target, Trophy, Zap } from 'lucide-react';
import type { Ball, Scorecard } from '../types';

interface ScoreboardProps {
  scorecard: Scorecard | null;
  lastEventPulse: 'none' | 'wicket' | 'six' | 'four';
  cachedAt: string | null;
  isOffline: boolean;
}

export function tokenStyle(token: string) {
  if (token === 'W') return 'bg-rose-500 text-white ring-rose-400/50 shadow-sm shadow-rose-900/40';
  if (token === '6') return 'bg-amber-500 text-pitch-950 ring-amber-300/60 shadow-sm shadow-amber-900/40';
  if (token === '4') return 'bg-sky-500 text-pitch-950 ring-sky-300/60 shadow-sm shadow-sky-900/40';
  if (token.includes('wd') || token.includes('nb')) return 'bg-purple-500/25 text-purple-200 ring-purple-400/35';
  if (token === '0') return 'bg-slate-800 text-slate-400 ring-slate-700/80';
  return 'bg-emerald-500/20 text-emerald-200 ring-emerald-500/30';
}

function formatLastBallPill(ball: Ball) {
  if (ball.isWicket) return { label: 'WICKET', cls: 'bg-rose-500 text-white' };
  if (ball.runsOffBat === 6) return { label: 'SIX!', cls: 'bg-amber-500 text-pitch-950' };
  if (ball.runsOffBat === 4) return { label: 'FOUR!', cls: 'bg-sky-500 text-pitch-950' };
  if (ball.extraType === 'wide') return { label: `${ball.extraRuns} WD`, cls: 'bg-purple-500/30 text-purple-200' };
  if (ball.extraType === 'noball') return { label: `${ball.totalRuns} NB`, cls: 'bg-purple-500/30 text-purple-200' };
  return { label: `${ball.totalRuns}`, cls: 'bg-slate-700 text-slate-100' };
}

export function Scoreboard({ scorecard, lastEventPulse, cachedAt, isOffline }: ScoreboardProps) {
  if (!scorecard) {
    return (
      <section className="glass-card rounded-2xl p-5 animate-pulse" aria-busy="true">
        <div className="h-4 w-40 bg-slate-800 rounded mb-4" />
        <div className="h-12 w-52 bg-slate-800 rounded mb-3" />
        <div className="h-4 w-full bg-slate-800/70 rounded" />
      </section>
    );
  }

  const inn1 = scorecard.innings[0];
  const inn2 = scorecard.innings[1];
  const activeInn = inn2 && scorecard.currentInnings === 2 ? inn2 : inn1;
  const activeBatters = activeInn?.batters.filter((b) => !b.isOut) || [];
  const strikerStats = activeBatters.find((b) => b.name === scorecard.currentBatter);
  const nonStrikerStats = activeBatters.find((b) => b.name === scorecard.currentNonStriker);
  const bowlerStats = activeInn?.bowlers.find((b) => b.name === scorecard.currentBowler);
  const lastBall = scorecard.lastBall;
  const lastPill = lastBall ? formatLastBallPill(lastBall) : null;

  const pulseClass =
    lastEventPulse === 'wicket'
      ? 'animate-wicketFlash border-rose-500/60'
      : lastEventPulse === 'six'
      ? 'animate-sixGlow border-amber-500/60'
      : lastEventPulse === 'four'
      ? 'border-sky-500/50'
      : '';

  return (
    <section
      aria-label="Live scoreboard"
      className={`glass-card rounded-2xl p-4 sm:p-5 transition-colors duration-300 ${pulseClass}`}
    >
      {isOffline && (
        <div className="mb-3 px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span>You’re offline — showing last saved scorecard.</span>
          {cachedAt && (
            <span className="text-[10px] font-mono text-rose-300/80">
              {new Date(cachedAt).toLocaleTimeString()}
            </span>
          )}
        </div>
      )}

      {/* Top Metadata Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h1 className="text-sm sm:text-base font-extrabold text-white tracking-tight">
            {scorecard.title}
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-400">
            {scorecard.venue} • Toss: {scorecard.toss?.winner} chose to {scorecard.toss?.decision}
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-pitch-800 border border-slate-700/70 text-[10px] font-mono font-semibold text-slate-300 tabular-nums">
          SEQ #{scorecard.lastSeq}
        </span>
      </div>

      {/* Main Score Display */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-slate-800/80">
        <div aria-live="polite" aria-atomic="true">
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[11px] font-extrabold tracking-wide">
              {scorecard.battingTeam}
            </span>
            <span className="text-xs font-medium text-slate-400">
              {scorecard.currentInnings === 1 ? '1st Innings' : '2nd Innings'}
            </span>
            {scorecard.phase === 'completed' && (
              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold uppercase">
                Final
              </span>
            )}
            {scorecard.phase === 'innings_break' && (
              <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px] font-bold uppercase">
                Innings Break
              </span>
            )}
          </div>

          <div className="flex items-baseline gap-3">
            <div className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white tabular-nums">
              {scorecard.runs}
              <span className="text-slate-400 font-bold">/{scorecard.wickets}</span>
            </div>
            <div className="text-lg sm:text-xl font-bold text-slate-300 font-mono tabular-nums">
              ({scorecard.overs})
            </div>
          </div>

          {/* 1st innings summary chip when in 2nd innings */}
          {inn2 && (
            <div className="mt-1.5 text-xs text-slate-400 font-mono tabular-nums">
              {inn1.battingTeam}: <span className="text-slate-200 font-semibold">{inn1.runs}/{inn1.wickets}</span> ({inn1.overs} ov)
            </div>
          )}
        </div>

        {/* Rates & Last Ball */}
        <div className="flex flex-wrap sm:flex-col sm:items-end gap-2">
          <div className="flex items-center gap-2 text-xs">
            <div className="px-2.5 py-1.5 rounded-xl bg-pitch-850 border border-slate-700/60 tabular-nums">
              <span className="text-slate-400 mr-1.5">CRR</span>
              <span className="font-mono font-bold text-white">{scorecard.runRate.toFixed(2)}</span>
            </div>
            {scorecard.requiredRunRate !== null && scorecard.phase === 'live' && (
              <div className="px-2.5 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 tabular-nums">
                <span className="text-amber-300/80 mr-1.5">RRR</span>
                <span className="font-mono font-bold text-amber-300">
                  {scorecard.requiredRunRate.toFixed(2)}
                </span>
              </div>
            )}
            {lastPill && (
              <div
                className={`px-3 py-1.5 rounded-xl font-extrabold text-xs tracking-wide animate-ballPop ${lastPill.cls}`}
                key={lastBall?.seq}
              >
                {lastPill.label}
              </div>
            )}
          </div>

          {scorecard.resultText ? (
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
              <Trophy className="w-3.5 h-3.5" />
              {scorecard.resultText}
            </div>
          ) : scorecard.target !== null && scorecard.phase === 'live' ? (
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300 tabular-nums">
              <Target className="w-3.5 h-3.5" />
              {scorecard.battingTeam} need {scorecard.requiredRuns} off {scorecard.ballsRemaining} balls (Target {scorecard.target})
            </div>
          ) : null}
        </div>
      </div>

      {/* Crease Strip: Batters & Bowler */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 py-3 border-b border-slate-800/80 text-xs">
        <div className="bg-pitch-850/70 rounded-xl px-3 py-2 border border-slate-800/70 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-bold">On Strike *</div>
            <div className="font-semibold text-white truncate">{scorecard.currentBatter}</div>
          </div>
          <div className="text-right font-mono tabular-nums shrink-0">
            <div className="font-bold text-white">{strikerStats ? `${strikerStats.runs}` : '0'}</div>
            <div className="text-[10px] text-slate-400">({strikerStats ? strikerStats.balls : 0})</div>
          </div>
        </div>

        <div className="bg-pitch-850/70 rounded-xl px-3 py-2 border border-slate-800/70 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Non-Striker</div>
            <div className="font-semibold text-slate-200 truncate">{scorecard.currentNonStriker}</div>
          </div>
          <div className="text-right font-mono tabular-nums shrink-0">
            <div className="font-bold text-slate-200">{nonStrikerStats ? `${nonStrikerStats.runs}` : '0'}</div>
            <div className="text-[10px] text-slate-400">({nonStrikerStats ? nonStrikerStats.balls : 0})</div>
          </div>
        </div>

        <div className="bg-pitch-850/70 rounded-xl px-3 py-2 border border-slate-800/70 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-sky-400 font-bold">Bowler</div>
            <div className="font-semibold text-white truncate">{scorecard.currentBowler}</div>
          </div>
          <div className="text-right font-mono tabular-nums shrink-0">
            <div className="font-bold text-white">
              {bowlerStats ? `${bowlerStats.wickets}/${bowlerStats.runsConceded}` : '0/0'}
            </div>
            <div className="text-[10px] text-slate-400">({bowlerStats ? bowlerStats.overs : '0.0'})</div>
          </div>
        </div>
      </div>

      {/* This Over Bubbles & Partnership */}
      <div className="pt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            This over
          </span>
          <div className="flex items-center gap-1.5 flex-wrap">
            {scorecard.currentOverTokens.length === 0 ? (
              <span className="text-xs text-slate-500">Waiting for first ball…</span>
            ) : (
              scorecard.currentOverTokens.map((tok, i) => (
                <span
                  key={`${scorecard.lastSeq}-tok-${i}`}
                  className={`min-w-[28px] h-7 px-1.5 rounded-full ring-1 inline-flex items-center justify-center text-[11px] font-mono font-bold tabular-nums ${tokenStyle(tok)}`}
                >
                  {tok}
                </span>
              ))
            )}
          </div>
        </div>

        <div className="text-[11px] text-slate-400 flex items-center gap-1.5 tabular-nums">
          <Zap className="w-3.5 h-3.5 text-amber-400" />
          <span>
            P’ship:{' '}
            <strong className="text-slate-200 font-mono">
              {scorecard.currentPartnership.runs} ({scorecard.currentPartnership.balls})
            </strong>
          </span>
        </div>
      </div>

      {/* AI Commentary line for the latest ball */}
      {lastBall?.commentary && (
        <div className="mt-3 px-3 py-2 rounded-xl bg-emerald-500/8 border border-emerald-500/20 flex items-start gap-2">
          <Sparkles className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
          <p className="text-xs text-slate-200 leading-relaxed">{lastBall.commentary}</p>
        </div>
      )}

      {/* AI Innings Summary Highlights (G2) */}
      {scorecard.summaries && scorecard.summaries.length > 0 && (
        <div className="mt-3 space-y-2">
          {scorecard.summaries.map((sum) => (
            <div
              key={sum.id}
              className="rounded-xl bg-gradient-to-r from-amber-500/10 via-pitch-850 to-sky-500/10 border border-amber-500/25 p-3"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Innings {sum.innings} AI Summary
                </div>
                <span className="text-[10px] font-mono text-slate-400">{sum.source}</span>
              </div>
              <p className="text-xs text-slate-100 font-medium mb-2">{sum.summary}</p>
              <ul className="space-y-1">
                {sum.highlights.map((h, idx) => (
                  <li key={idx} className="text-[11px] text-slate-300 flex items-start gap-1.5">
                    <span className="text-amber-400 font-bold">•</span>
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
