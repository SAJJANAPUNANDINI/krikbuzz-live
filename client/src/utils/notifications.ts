import type { Ball } from '../types';

export async function requestWicketNotificationPermission(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  const result = await Notification.requestPermission();
  return result === 'granted' ? 'granted' : 'denied';
}

export function showWicketNotification(ball: Ball, scoreText: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const title = `WICKET! ${ball.battingTeam} ${scoreText}`;
  const body = `${ball.dismissedBatter || ball.batter} out (${ball.wicketType || 'wicket'}) off ${ball.bowler} at ${ball.label}`;

  if (navigator.serviceWorker?.controller) {
    navigator.serviceWorker.ready
      .then((reg) => {
        reg.showNotification(title, {
          body,
          icon: '/icon.svg',
          badge: '/icon.svg',
          tag: `wicket-${ball.matchId}-${ball.seq}`,
        });
      })
      .catch(() => {
        new Notification(title, { body, icon: '/icon.svg' });
      });
  } else {
    new Notification(title, { body, icon: '/icon.svg' });
  }
}

export function playWicketChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.exponentialRampToValueAtTime(329.63, now + 0.18);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  } catch {
    // Audio playback blocked by browser autoplay policy
  }
}
