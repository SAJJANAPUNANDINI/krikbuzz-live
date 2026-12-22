import { useEffect, useRef, useState } from 'react';
import type { Ball, ChatMessage, InningsSummary, LeaderboardEntry, Scorecard } from '../types';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';

interface MatchSocketHandlers {
  onBall: (ball: Ball, scorecard?: Scorecard) => void;
  onCommentary: (seq: number, commentary: string, source?: string) => void;
  onSync: (payload: {
    lastSeq: number;
    replayedCount: number;
    scorecard: Scorecard;
    leaderboard: LeaderboardEntry[];
  }) => void;
  onChat: (msg: ChatMessage) => void;
  onPredictionScored: (payload: {
    innings: number;
    over: number;
    actualRuns: number;
    actualBucket: string;
    scored: Array<{ userId: string; userName: string; bucket: string; points: number }>;
    leaderboard: LeaderboardEntry[];
  }) => void;
  onInningsSummary: (summary: InningsSummary) => void;
  onMatchReset: (scorecard: Scorecard, lastSeq: number) => void;
}

export function useMatchSocket(
  matchId: string,
  lastSeqRef: React.MutableRefObject<number>,
  handlers: MatchSocketHandlers
) {
  const [status, setStatus] = useState<ConnectionState>('connecting');
  const [lastCatchupCount, setLastCatchupCount] = useState<number>(0);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let unmounted = false;
    let attempt = 0;

    function buildUrl() {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const host = window.location.host;
      const since = lastSeqRef.current > 0 ? `&since=${lastSeqRef.current}` : '';
      return `${protocol}//${host}/ws?matchId=${encodeURIComponent(matchId)}${since}`;
    }

    function connect() {
      if (unmounted) return;
      if (!navigator.onLine) {
        setStatus('offline');
        return;
      }

      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      const socket = new WebSocket(buildUrl());
      ws = socket;

      socket.onopen = () => {
        if (unmounted) return;
        attempt = 0;
        setStatus('live');
        pingTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping' }));
          }
        }, 20000);
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (!msg || typeof msg !== 'object') return;

          switch (msg.type) {
            case 'ball': {
              if (typeof msg.seq === 'number') {
                if (msg.seq <= lastSeqRef.current) return;
                lastSeqRef.current = msg.seq;
              }
              const { type: _t, scorecard, ...ball } = msg;
              handlersRef.current.onBall(ball as Ball, scorecard as Scorecard | undefined);
              break;
            }
            case 'commentary':
              handlersRef.current.onCommentary(msg.seq, msg.commentary, msg.commentarySource);
              break;
            case 'sync':
              if (typeof msg.lastSeq === 'number' && msg.lastSeq > lastSeqRef.current) {
                lastSeqRef.current = msg.lastSeq;
              }
              if (msg.replayedCount > 0) {
                setLastCatchupCount(msg.replayedCount);
                window.setTimeout(() => setLastCatchupCount(0), 4000);
              }
              handlersRef.current.onSync({
                lastSeq: msg.lastSeq,
                replayedCount: msg.replayedCount || 0,
                scorecard: msg.scorecard,
                leaderboard: msg.leaderboard || [],
              });
              break;
            case 'chat': {
              const { type: _t, ...chatMsg } = msg;
              handlersRef.current.onChat(chatMsg as ChatMessage);
              break;
            }
            case 'prediction_scored':
              handlersRef.current.onPredictionScored(msg);
              break;
            case 'innings_summary':
              handlersRef.current.onInningsSummary(msg.summary);
              break;
            case 'match_reset':
              if (typeof msg.lastSeq === 'number' && msg.lastSeq > lastSeqRef.current) {
                lastSeqRef.current = msg.lastSeq;
              }
              handlersRef.current.onMatchReset(msg.scorecard, msg.lastSeq);
              break;
            default:
              break;
          }
        } catch {
          // ignore malformed frames
        }
      };

      socket.onclose = () => {
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (unmounted) return;
        if (!navigator.onLine) {
          setStatus('offline');
          return;
        }
        attempt += 1;
        setStatus('reconnecting');
        const delay = Math.min(8000, 600 * Math.pow(1.6, attempt));
        reconnectTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        socket.close();
      };
    }

    function handleOnline() {
      attempt = 1;
      if (ws?.readyState !== WebSocket.OPEN) {
        connect();
      }
    }

    function handleOffline() {
      setStatus('offline');
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      unmounted = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      if (ws) ws.close();
    };
  }, [matchId, lastSeqRef]);

  return { status, lastCatchupCount };
}
