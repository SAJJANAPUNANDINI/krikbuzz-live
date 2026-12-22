import { useState } from 'react';
import { Mic, MicOff, Send, ShieldCheck, Sparkles, Volume2 } from 'lucide-react';
import type { AskResult } from '../types';

interface AskPanelProps {
  onAsk: (question: string) => Promise<AskResult>;
}

interface QAItem {
  id: number;
  question: string;
  result: AskResult;
}

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'What is the current run rate?',
  'Show extras breakdown',
  'What is the fall of wickets?',
];

export function AskPanel({ onAsk }: AskPanelProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<QAItem[]>([]);
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  async function submitQuestion(qText: string) {
    const cleaned = qText.trim();
    if (!cleaned || loading) return;
    setLoading(true);
    setVoiceNotice(null);
    try {
      const result = await onAsk(cleaned);
      setHistory((prev) => [{ id: Date.now(), question: cleaned, result }, ...prev].slice(0, 10));
      setQuestion('');
    } catch (err) {
      setHistory((prev) => [
        {
          id: Date.now(),
          question: cleaned,
          result: {
            answer: err instanceof Error ? err.message : 'Unable to answer right now.',
            grounded: false,
          },
        },
        ...prev,
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleVoiceAsk() {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceNotice('Voice input isn’t supported in this browser. Try Chrome or Edge.');
      return;
    }

    if (listening) return;
    try {
      const recognition = new SpeechRec() as {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onstart: (() => void) | null;
        onend: (() => void) | null;
        onerror: (() => void) | null;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        start: () => void;
      };
      recognition.lang = 'en-IN';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onstart = () => setListening(true);
      recognition.onend = () => setListening(false);
      recognition.onerror = () => {
        setListening(false);
        setVoiceNotice('Could not capture voice. Please try typing your question.');
      };
      recognition.onresult = (e) => {
        const transcript = e.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          setQuestion(transcript);
          submitQuestion(transcript);
        }
      };
      recognition.start();
    } catch {
      setListening(false);
      setVoiceNotice('Voice recognition failed to start.');
    }
  }

  function speakAnswer(text: string) {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.05;
    window.speechSynthesis.speak(utter);
  }

  return (
    <section aria-label="Ask the match AI" className="glass-card rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-sky-400" />
            Ask the Match
          </h2>
          <p className="text-[11px] text-slate-400">
            Strictly grounded in stored match data — zero invented stats.
          </p>
        </div>
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
      </div>

      {/* Quick chips */}
      <div className="flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={loading}
            onClick={() => submitQuestion(s)}
            className="px-2.5 py-1 rounded-full bg-pitch-850 hover:bg-pitch-800 border border-slate-700/70 text-[11px] text-slate-300 transition"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Input + Voice */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuestion(question);
        }}
        className="flex items-center gap-2"
      >
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about this match
        </label>
        <input
          id="ask-input"
          type="text"
          value={question}
          maxLength={300}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask e.g. Who is the top scorer?"
          className="flex-1 min-w-0 bg-pitch-900 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
        />
        <button
          type="button"
          onClick={handleVoiceAsk}
          aria-label="Voice Ask the match"
          title="Ask using voice"
          className={`p-2 rounded-xl border transition shrink-0 ${
            listening
              ? 'bg-rose-500 border-rose-400 text-white animate-pulse'
              : 'bg-pitch-850 border-slate-700 text-slate-300 hover:text-white'
          }`}
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Ask question"
          className="p-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-pitch-950 transition shrink-0"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>

      {voiceNotice && <p className="text-[11px] text-amber-300">{voiceNotice}</p>}

      {/* Q&A History */}
      {history.length > 0 && (
        <div className="space-y-2 max-h-[280px] overflow-y-auto custom-scroll pr-1">
          {history.map((item) => (
            <div
              key={item.id}
              className="rounded-xl bg-pitch-850/80 border border-slate-800 p-3 space-y-1.5 text-xs"
            >
              <div className="font-semibold text-sky-300">Q: {item.question}</div>
              <p className="text-slate-200 leading-relaxed">{item.result.answer}</p>
              <div className="flex items-center justify-between gap-2 pt-1 text-[10px] text-slate-500">
                <span className="inline-flex items-center gap-1 font-mono">
                  {item.result.refused ? (
                    <span className="text-amber-400">Refused · out of scope</span>
                  ) : item.result.grounded ? (
                    <span className="text-emerald-400">Grounded · {item.result.source}</span>
                  ) : (
                    <span>Error</span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => speakAnswer(item.result.answer)}
                  className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-200"
                  title="Read answer aloud"
                >
                  <Volume2 className="w-3 h-3" />
                  Listen
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
