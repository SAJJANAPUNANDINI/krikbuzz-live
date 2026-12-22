import { Bell, BellOff, LogOut, Radio, ShieldCheck, User, Wifi, WifiOff } from 'lucide-react';
import type { MatchListItem, User as UserType } from '../types';
import type { ConnectionState } from '../hooks/useMatchSocket';

interface HeaderProps {
  matches: MatchListItem[];
  selectedMatchId: string;
  onSelectMatch: (id: string) => void;
  connectionStatus: ConnectionState;
  lastCatchupCount: number;
  user: UserType | null;
  onOpenAuth: () => void;
  onLogout: () => void;
  onOpenAdmin: () => void;
  wicketAlertsEnabled: boolean;
  onToggleWicketAlerts: () => void;
}

export function Header({
  matches,
  selectedMatchId,
  onSelectMatch,
  connectionStatus,
  lastCatchupCount,
  user,
  onOpenAuth,
  onLogout,
  onOpenAdmin,
  wicketAlertsEnabled,
  onToggleWicketAlerts,
}: HeaderProps) {
  const statusConfig = {
    live: {
      dot: 'bg-emerald-400',
      text: 'LIVE',
      cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      icon: <Wifi className="w-3 h-3" />,
    },
    connecting: {
      dot: 'bg-amber-400 animate-pulse',
      text: 'SYNCING',
      cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      icon: <Radio className="w-3 h-3" />,
    },
    reconnecting: {
      dot: 'bg-amber-400 animate-pulse',
      text: 'CATCHING UP',
      cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      icon: <Radio className="w-3 h-3" />,
    },
    offline: {
      dot: 'bg-rose-400',
      text: 'OFFLINE',
      cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
      icon: <WifiOff className="w-3 h-3" />,
    },
  }[connectionStatus];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-pitch-950/90 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
        {/* Brand */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-rose-500 to-red-700 flex items-center justify-center shadow-lg shadow-rose-900/30 ring-1 ring-white/15">
            <span className="text-xs font-extrabold text-white tracking-tight">KB</span>
          </div>
          <div className="leading-tight hidden sm:block">
            <div className="text-sm font-extrabold tracking-tight text-white flex items-center gap-1.5">
              Krikbuzz <span className="text-emerald-400">Live</span>
            </div>
            <div className="text-[10px] font-medium text-slate-400 uppercase tracking-wider">
              AI Match Centre
            </div>
          </div>
        </div>

        {/* Match Selector */}
        {matches.length > 1 && (
          <label className="sr-only" htmlFor="match-selector">
            Select match
          </label>
        )}
        <select
          id="match-selector"
          value={selectedMatchId}
          onChange={(e) => onSelectMatch(e.target.value)}
          className="min-w-0 max-w-[165px] sm:max-w-[260px] truncate bg-pitch-850 border border-slate-700/70 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-600 transition"
        >
          {matches.map((m) => (
            <option key={m.id} value={m.id} className="bg-pitch-900">
              {m.teamAShort} vs {m.teamBShort} {m.id === 'demo' ? '• LIVE' : ''}
            </option>
          ))}
        </select>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold tracking-wide ${statusConfig.cls}`}
            title={
              lastCatchupCount > 0
                ? `Replayed ${lastCatchupCount} missed ball(s)`
                : `Connection status: ${connectionStatus}`
            }
          >
            <span className={`w-1.5 h-1.5 rounded-full ${statusConfig.dot}`} />
            <span className="hidden xs:inline sm:inline">{statusConfig.text}</span>
          </div>

          <button
            type="button"
            onClick={onToggleWicketAlerts}
            aria-pressed={wicketAlertsEnabled}
            aria-label={wicketAlertsEnabled ? 'Disable wicket alerts' : 'Enable wicket alerts'}
            title={wicketAlertsEnabled ? 'Wicket alerts ON' : 'Enable wicket push notifications'}
            className={`p-1.5 rounded-lg border transition ${
              wicketAlertsEnabled
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-pitch-850 border-slate-700/70 text-slate-400 hover:text-slate-200'
            }`}
          >
            {wicketAlertsEnabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
          </button>

          {user?.role === 'admin' && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-semibold hover:bg-amber-500/25 transition"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Admin</span>
            </button>
          )}

          {user ? (
            <div className="flex items-center gap-1.5">
              <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-pitch-850 border border-slate-700/70 text-xs font-medium text-slate-200">
                <User className="w-3.5 h-3.5 text-emerald-400" />
                <span className="max-w-[110px] truncate">{user.name}</span>
              </div>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Log out"
                title="Log out"
                className="p-1.5 rounded-lg bg-pitch-850 border border-slate-700/70 text-slate-400 hover:text-rose-300 hover:border-rose-500/40 transition"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-pitch-950 text-xs font-bold transition shadow-sm"
            >
              Sign in
            </button>
          )}
        </div>
      </div>

      {lastCatchupCount > 0 && (
        <div className="bg-emerald-500/15 border-t border-emerald-500/25 text-center py-1 text-[11px] font-semibold text-emerald-300">
          Reconnected seamlessly — caught up on {lastCatchupCount} missed ball
          {lastCatchupCount === 1 ? '' : 's'} in exact order.
        </div>
      )}
    </header>
  );
}
