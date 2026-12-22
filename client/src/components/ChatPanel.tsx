import { useEffect, useRef, useState } from 'react';
import { AlertCircle, MessageSquare, Send, Shield } from 'lucide-react';
import type { ChatMessage, User } from '../types';
import { ApiError } from '../api';

interface ChatPanelProps {
  messages: ChatMessage[];
  user: User | null;
  onSend: (text: string) => Promise<void>;
  onRequireAuth: () => void;
}

export function ChatPanel({ messages, user, onSend, onRequireAuth }: ChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => {
      setCooldown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed || sending || cooldown > 0) return;

    setSending(true);
    setError(null);
    try {
      await onSend(trimmed);
      setText('');
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        const secs = Math.max(1, Math.ceil((err.retryAfterMs || 3000) / 1000));
        setCooldown(secs);
        setError(`Slow down! Limit is 5 messages per 10 seconds. Wait ${secs}s.`);
      } else if (err instanceof ApiError && err.status === 422) {
        setError(`Blocked by AI moderation: ${err.message}`);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to send message');
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      aria-label="Fan chat"
      className="glass-card rounded-2xl flex flex-col h-[420px] lg:h-[380px]"
    >
      <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-white flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-emerald-400" />
          Live Fan Chat
        </h2>
        <span
          className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400"
          title="AI moderation active · 5 messages / 10s limit"
        >
          <Shield className="w-3 h-3 text-emerald-400" />
          AI Moderated
        </span>
      </div>

      {/* Messages */}
      <div
        aria-live="polite"
        className="flex-1 overflow-y-auto custom-scroll px-3 py-3 space-y-2"
      >
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-xs text-slate-500">
            <MessageSquare className="w-6 h-6 mb-2 opacity-35" />
            Be the first fan in the stadium to cheer!
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = user?.id === msg.userId;
            return (
              <div
                key={msg.id}
                className={`rounded-xl px-3 py-2 text-xs border ${
                  isMine
                    ? 'bg-emerald-500/10 border-emerald-500/25 ml-6'
                    : 'bg-pitch-850/80 border-slate-800/80 mr-4'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <span className="font-bold text-slate-200 flex items-center gap-1">
                    {msg.userName}
                    {msg.userRole === 'admin' && (
                      <span className="px-1.5 py-0 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold uppercase">
                        Admin
                      </span>
                    )}
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">
                    {new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-slate-300 break-words leading-relaxed">{msg.text}</p>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {error && (
        <div
          role="alert"
          className="mx-3 mb-2 px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-[11px] text-rose-200 flex items-start gap-1.5"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Composer */}
      <form onSubmit={handleSubmit} className="p-3 border-t border-slate-800/80 flex items-center gap-2">
        <label htmlFor="chat-input" className="sr-only">
          Chat message
        </label>
        <input
          id="chat-input"
          type="text"
          value={text}
          maxLength={400}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'Cheer your team… (max 5/10s)' : 'Sign in to join fan chat…'}
          className="flex-1 min-w-0 bg-pitch-900 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
        />
        <button
          type="submit"
          disabled={sending || cooldown > 0 || (Boolean(user) && !text.trim())}
          aria-label="Send chat message"
          className="p-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-pitch-950 transition shrink-0"
        >
          {cooldown > 0 ? (
            <span className="text-[11px] font-mono font-bold px-1">{cooldown}s</span>
          ) : (
            <Send className="w-4 h-4" />
          )}
        </button>
      </form>
    </section>
  );
}
