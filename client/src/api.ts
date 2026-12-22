import type {
  AskResult,
  Ball,
  ChatMessage,
  LeaderboardEntry,
  MatchListItem,
  Prediction,
  PredictionBucket,
  Scorecard,
  User,
} from './types';

const TOKEN_KEY = 'krikbuzz_token';
const USER_KEY = 'krikbuzz_user';
const CACHE_PREFIX = 'krikbuzz_offline_scorecard_';

export class ApiError extends Error {
  status: number;
  retryAfterMs?: number;
  constructor(message: string, status: number, retryAfterMs?: number) {
    super(message);
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

export function getStoredAuth(): { token: string | null; user: User | null } {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const rawUser = localStorage.getItem(USER_KEY);
    const user = rawUser ? (JSON.parse(rawUser) as User) : null;
    return { token, user };
  } catch {
    return { token: null, user: null };
  }
}

export function saveAuth(token: string, user: User) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function cacheScorecard(matchId: string, scorecard: Scorecard) {
  try {
    localStorage.setItem(
      `${CACHE_PREFIX}${matchId}`,
      JSON.stringify({ scorecard, savedAt: new Date().toISOString() })
    );
  } catch {
    // Storage quota full or unavailable
  }
}

export function getCachedScorecard(matchId: string): { scorecard: Scorecard; savedAt: string } | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${matchId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function request<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new ApiError(
      data?.error || `Request failed (${res.status})`,
      res.status,
      data?.retryAfterMs
    );
  }

  return data as T;
}

export const api = {
  signup(email: string, password: string, name: string) {
    return request<{ token: string; user: User }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    });
  },

  login(email: string, password: string) {
    return request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  me(token: string) {
    return request<{ user: User }>('/api/auth/me', {}, token);
  },

  getMatches() {
    return request<{ matches: MatchListItem[] }>('/api/matches');
  },

  getMatch(matchId: string) {
    return request<{ scorecard: Scorecard }>(`/api/matches/${encodeURIComponent(matchId)}`);
  },

  getBalls(matchId: string, since = 0) {
    return request<{ balls: Ball[]; lastSeq: number }>(
      `/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`
    );
  },

  getPredictions(matchId: string, token: string) {
    return request<{ predictions: Prediction[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions`,
      {},
      token
    );
  },

  submitPrediction(matchId: string, payload: { innings: number; over: number; bucket: PredictionBucket }, token: string) {
    return request<{ prediction: Prediction }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },

  getLeaderboard(matchId: string) {
    return request<{ leaderboard: LeaderboardEntry[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/leaderboard`
    );
  },

  getChat(matchId: string, limit = 50) {
    return request<{ messages: ChatMessage[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat?limit=${limit}`
    );
  },

  sendChat(matchId: string, text: string, token: string) {
    return request<{ message: ChatMessage }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat`,
      { method: 'POST', body: JSON.stringify({ text }) },
      token
    );
  },

  askMatch(matchId: string, question: string, token?: string | null) {
    return request<AskResult>(
      `/api/matches/${encodeURIComponent(matchId)}/ask`,
      { method: 'POST', body: JSON.stringify({ question }) },
      token
    );
  },

  simulate(
    matchId: string,
    payload: { count?: number; override?: Record<string, unknown>; reset?: boolean },
    token: string
  ) {
    return request<{ simulated: number; ball: Ball | null; scorecard: Scorecard; reset?: boolean }>(
      `/api/matches/${encodeURIComponent(matchId)}/simulate`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },
};
