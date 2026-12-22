import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ClipboardList,
  MessageSquare,
  Sparkles,
  Target,
  Trophy,
  X,
} from 'lucide-react';
import { api, cacheScorecard, clearAuth, getCachedScorecard, getStoredAuth, saveAuth } from './api';
import type {
  Ball,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchListItem,
  Prediction,
  PredictionBucket,
  Scorecard,
  User,
} from './types';
import { useMatchSocket } from './hooks/useMatchSocket';
import {
  playWicketChime,
  requestWicketNotificationPermission,
  showWicketNotification,
} from './utils/notifications';
import { Header } from './components/Header';
import { Scoreboard } from './components/Scoreboard';
import { BallFeed } from './components/BallFeed';
import { ScorecardDetails } from './components/ScorecardDetails';
import { PredictionsPanel } from './components/PredictionsPanel';
import { LeaderboardPanel } from './components/LeaderboardPanel';
import { ChatPanel } from './components/ChatPanel';
import { AskPanel } from './components/AskPanel';
import { AuthModal } from './components/AuthModal';
import { AdminDrawer } from './components/AdminDrawer';

type MainTab = 'feed' | 'card' | 'predict';
type MobileTab = 'feed' | 'predict' | 'chat' | 'ask' | 'board' | 'card';

export default function App() {
  const initialAuth = getStoredAuth();
  const [token, setToken] = useState<string | null>(initialAuth.token);
  const [user, setUser] = useState<User | null>(initialAuth.user);

  const [matches, setMatches] = useState<MatchListItem[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState<string>('demo');
  const [scorecard, setScorecard] = useState<Scorecard | null>(null);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [mainTab, setMainTab] = useState<MainTab>('feed');
  const [mobileTab, setMobileTab] = useState<MobileTab>('feed');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);

  const [eventPulse, setEventPulse] = useState<'none' | 'wicket' | 'six' | 'four'>('none');
  const [toast, setToast] = useState<{ kind: 'wicket' | 'info' | 'score'; text: string } | null>(null);
  const [wicketAlertsEnabled, setWicketAlertsEnabled] = useState<boolean>(
    () => localStorage.getItem('krikbuzz_wicket_alerts') === 'true'
  );

  const lastSeqRef = useRef<number>(0);

  const showToast = useCallback((kind: 'wicket' | 'info' | 'score', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => setToast(null), 4500);
  }, []);

  // Validate stored auth token on mount
  useEffect(() => {
    if (!token) return;
    api
      .me(token)
      .then((res) => setUser(res.user))
      .catch(() => {
        clearAuth();
        setToken(null);
        setUser(null);
      });
  }, [token]);

  // Load initial match list & selected match data
  useEffect(() => {
    let cancelled = false;
    setLoadingInitial(true);
    setLoadError(null);
    lastSeqRef.current = 0;

    async function load() {
      try {
        const [matchesRes, matchRes, ballsRes, chatRes, boardRes] = await Promise.all([
          api.getMatches(),
          api.getMatch(selectedMatchId),
          api.getBalls(selectedMatchId, 0),
          api.getChat(selectedMatchId, 50),
          api.getLeaderboard(selectedMatchId),
        ]);

        if (cancelled) return;
        setMatches(matchesRes.matches);
        setScorecard(matchRes.scorecard);
        setCachedAt(new Date().toISOString());
        cacheScorecard(selectedMatchId, matchRes.scorecard);

        const latestCycleBalls = ballsRes.balls.filter((b) => b.cycle === matchRes.scorecard.cycle);
        setBalls([...latestCycleBalls].reverse());
        lastSeqRef.current = Math.max(matchRes.scorecard.lastSeq, ballsRes.lastSeq || 0);

        setChatMessages(chatRes.messages);
        setLeaderboard(boardRes.leaderboard);
      } catch (err) {
        if (cancelled) return;
        // Offline fallback: load last saved scorecard from localStorage
        const cached = getCachedScorecard(selectedMatchId);
        if (cached) {
          setScorecard(cached.scorecard);
          setCachedAt(cached.savedAt);
          setBalls(cached.scorecard.recentBalls || []);
        } else {
          setLoadError(err instanceof Error ? err.message : 'Unable to reach Krikbuzz Live server.');
        }
      } finally {
        if (!cancelled) setLoadingInitial(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [selectedMatchId]);

  // Load user's predictions when signed in or switching matches
  useEffect(() => {
    if (!token || !user) {
      setPredictions([]);
      return;
    }
    api
      .getPredictions(selectedMatchId, token)
      .then((res) => setPredictions(res.predictions))
      .catch(() => {});
  }, [selectedMatchId, token, user]);

  // Real-time WebSocket connection with automatic `since=<seq>` replay
  const { status: connectionStatus, lastCatchupCount } = useMatchSocket(selectedMatchId, lastSeqRef, {
    onBall: (ball, nextScorecard) => {
      setBalls((prev) => {
        if (prev.some((b) => b.seq === ball.seq)) return prev;
        return [ball, ...prev].slice(0, 180);
      });

      if (nextScorecard) {
        setScorecard(nextScorecard);
        setCachedAt(new Date().toISOString());
        cacheScorecard(selectedMatchId, nextScorecard);
      }

      if (!ball.replayed) {
        if (ball.isWicket) {
          setEventPulse('wicket');
          const scoreText = nextScorecard ? `${nextScorecard.runs}/${nextScorecard.wickets}` : '';
          showToast('wicket', `WICKET! ${ball.dismissedBatter || ball.batter} out (${ball.wicketType}) • ${scoreText}`);
          if (wicketAlertsEnabled) {
            playWicketChime();
            showWicketNotification(ball, scoreText);
          }
          window.setTimeout(() => setEventPulse('none'), 2200);
        } else if (ball.runsOffBat === 6) {
          setEventPulse('six');
          window.setTimeout(() => setEventPulse('none'), 1800);
        } else if (ball.runsOffBat === 4) {
          setEventPulse('four');
          window.setTimeout(() => setEventPulse('none'), 1200);
        }
      }
    },

    onCommentary: (seq, commentary, source) => {
      setBalls((prev) =>
        prev.map((b) => (b.seq === seq ? { ...b, commentary, commentarySource: source || null } : b))
      );
      setScorecard((prev) =>
        prev && prev.lastBall?.seq === seq
          ? { ...prev, lastBall: { ...prev.lastBall, commentary, commentarySource: source || null } }
          : prev
      );
    },

    onSync: ({ scorecard: syncedCard, leaderboard: syncedBoard }) => {
      if (syncedCard) {
        setScorecard(syncedCard);
        setCachedAt(new Date().toISOString());
        cacheScorecard(selectedMatchId, syncedCard);
      }
      if (syncedBoard) setLeaderboard(syncedBoard);
    },

    onChat: (msg) => {
      setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg].slice(-120)));
    },

    onPredictionScored: (payload) => {
      setLeaderboard(payload.leaderboard);
      if (user) {
        const myHit = payload.scored.find((s) => s.userId === user.id);
        if (myHit) {
          showToast(
            'score',
            `Over ${payload.over} scored (${payload.actualRuns} runs, ${payload.actualBucket}): you earned +${myHit.points} pts!`
          );
        }
        if (token) {
          api
            .getPredictions(selectedMatchId, token)
            .then((res) => setPredictions(res.predictions))
            .catch(() => {});
        }
      }
    },

    onInningsSummary: (summary: InningsSummary) => {
      setScorecard((prev) => {
        if (!prev) return prev;
        const others = (prev.summaries || []).filter((s) => s.innings !== summary.innings);
        return { ...prev, summaries: [...others, summary].sort((a, b) => a.innings - b.innings) };
      });
    },

    onMatchReset: (freshCard) => {
      setScorecard(freshCard);
      setBalls([]);
      cacheScorecard(selectedMatchId, freshCard);
      showToast('info', 'New match cycle started — live ball-by-ball rolling!');
    },
  });

  async function handleToggleWicketAlerts() {
    if (wicketAlertsEnabled) {
      setWicketAlertsEnabled(false);
      localStorage.setItem('krikbuzz_wicket_alerts', 'false');
      showToast('info', 'Wicket alerts muted.');
      return;
    }
    const perm = await requestWicketNotificationPermission();
    setWicketAlertsEnabled(true);
    localStorage.setItem('krikbuzz_wicket_alerts', 'true');
    if (perm === 'granted') {
      showToast('info', 'Wicket push notifications enabled!');
    } else {
      showToast('info', 'In-app wicket alerts & chimes enabled (browser notifications blocked).');
    }
  }

  function handleAuthSuccess(newToken: string, newUser: User) {
    saveAuth(newToken, newUser);
    setToken(newToken);
    setUser(newUser);
    showToast('info', `Welcome, ${newUser.name}!`);
  }

  function handleLogout() {
    clearAuth();
    setToken(null);
    setUser(null);
    setAdminOpen(false);
    setPredictions([]);
    showToast('info', 'Signed out.');
  }

  async function handlePredict(innings: number, over: number, bucket: PredictionBucket) {
    if (!token) throw new Error('Please sign in first');
    const res = await api.submitPrediction(selectedMatchId, { innings, over, bucket }, token);
    setPredictions((prev) => [res.prediction, ...prev]);
  }

  async function handleSendChat(text: string) {
    if (!token) throw new Error('Please sign in first');
    await api.sendChat(selectedMatchId, text, token);
  }

  const mobileTabs: Array<{ id: MobileTab; label: string; icon: React.ReactNode }> = [
    { id: 'feed', label: 'Feed', icon: <Activity className="w-4 h-4" /> },
    { id: 'predict', label: 'Predict', icon: <Target className="w-4 h-4" /> },
    { id: 'chat', label: 'Chat', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'ask', label: 'Ask AI', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'board', label: 'Board', icon: <Trophy className="w-4 h-4" /> },
    { id: 'card', label: 'Card', icon: <ClipboardList className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen stadium-bg flex flex-col">
      <Header
        matches={matches}
        selectedMatchId={selectedMatchId}
        onSelectMatch={(id) => {
          setSelectedMatchId(id);
          setBalls([]);
          setChatMessages([]);
        }}
        connectionStatus={connectionStatus}
        lastCatchupCount={lastCatchupCount}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
        onOpenAdmin={() => setAdminOpen(true)}
        wicketAlertsEnabled={wicketAlertsEnabled}
        onToggleWicketAlerts={handleToggleWicketAlerts}
      />

      {/* Toast alert */}
      {toast && (
        <div
          role={toast.kind === 'wicket' ? 'alert' : 'status'}
          aria-live={toast.kind === 'wicket' ? 'assertive' : 'polite'}
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md"
        >
          <div
            className={`px-4 py-2.5 rounded-2xl shadow-2xl border flex items-center justify-between gap-2 text-xs font-bold ${
              toast.kind === 'wicket'
                ? 'bg-rose-600/95 border-rose-400 text-white'
                : toast.kind === 'score'
                ? 'bg-amber-500/95 border-amber-300 text-pitch-950'
                : 'bg-pitch-800/95 border-emerald-500/40 text-emerald-200'
            }`}
          >
            <span>{toast.text}</span>
            <button type="button" onClick={() => setToast(null)} aria-label="Dismiss notification">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 pb-24 lg:pb-8">
        {loadError && !scorecard ? (
          <div className="glass-card rounded-2xl p-8 text-center space-y-3">
            <p className="text-sm font-bold text-rose-300">Unable to load live match</p>
            <p className="text-xs text-slate-400">{loadError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-emerald-500 text-pitch-950 text-xs font-bold"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Primary Left Column */}
            <div className="lg:col-span-8 space-y-4">
              <Scoreboard
                scorecard={scorecard}
                lastEventPulse={eventPulse}
                cachedAt={cachedAt}
                isOffline={connectionStatus === 'offline'}
              />

              {/* Desktop Tabs */}
              <div
                className="hidden lg:flex items-center gap-1 p-1 rounded-xl glass-card w-fit"
                role="tablist"
                aria-label="Match centre sections"
              >
                {(
                  [
                    { id: 'feed', label: 'Ball-by-Ball', icon: <Activity className="w-3.5 h-3.5" /> },
                    { id: 'predict', label: 'Predictions', icon: <Target className="w-3.5 h-3.5" /> },
                    { id: 'card', label: 'Full Scorecard', icon: <ClipboardList className="w-3.5 h-3.5" /> },
                  ] as Array<{ id: MainTab; label: string; icon: React.ReactNode }>
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={mainTab === t.id}
                    onClick={() => setMainTab(t.id)}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition ${
                      mainTab === t.id
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {t.icon}
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Desktop Tab Content */}
              <div className="hidden lg:block">
                {mainTab === 'feed' && <BallFeed balls={balls} loading={loadingInitial} />}
                {mainTab === 'predict' && (
                  <PredictionsPanel
                    scorecard={scorecard}
                    predictions={predictions}
                    user={user}
                    onSubmit={handlePredict}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}
                {mainTab === 'card' && <ScorecardDetails scorecard={scorecard} />}
              </div>

              {/* Mobile Active Tab Content */}
              <div className="lg:hidden">
                {mobileTab === 'feed' && <BallFeed balls={balls} loading={loadingInitial} />}
                {mobileTab === 'predict' && (
                  <PredictionsPanel
                    scorecard={scorecard}
                    predictions={predictions}
                    user={user}
                    onSubmit={handlePredict}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}
                {mobileTab === 'chat' && (
                  <ChatPanel
                    messages={chatMessages}
                    user={user}
                    onSend={handleSendChat}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                )}
                {mobileTab === 'ask' && (
                  <AskPanel onAsk={(q) => api.askMatch(selectedMatchId, q, token)} />
                )}
                {mobileTab === 'board' && <LeaderboardPanel entries={leaderboard} currentUser={user} />}
                {mobileTab === 'card' && <ScorecardDetails scorecard={scorecard} />}
              </div>
            </div>

            {/* Desktop Right Rail */}
            <aside className="hidden lg:flex lg:col-span-4 flex-col gap-4 lg:sticky lg:top-[72px]">
              <AskPanel onAsk={(q) => api.askMatch(selectedMatchId, q, token)} />
              <ChatPanel
                messages={chatMessages}
                user={user}
                onSend={handleSendChat}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
              <LeaderboardPanel entries={leaderboard} currentUser={user} />
            </aside>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile sections"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-pitch-950/95 backdrop-blur-xl border-t border-slate-800/90 px-1 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-6">
          {mobileTabs.map((t) => {
            const active = mobileTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setMobileTab(t.id)}
                className={`flex flex-col items-center justify-center py-2.5 gap-0.5 text-[10px] font-bold transition ${
                  active ? 'text-emerald-400' : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />

      {user?.role === 'admin' && token && (
        <AdminDrawer
          open={adminOpen}
          matchId={selectedMatchId}
          token={token}
          onClose={() => setAdminOpen(false)}
        />
      )}
    </div>
  );
}
