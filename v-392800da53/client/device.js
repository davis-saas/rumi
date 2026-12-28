// Sound, vibration, keeping the screen on, sharing and copying.

import { inviteLink } from './place.js';

let audio = null;

/** Browsers only allow sound after a touch or key press, so the first one unlocks it. */
export function unlockSound() {
  const Context = window.AudioContext ?? window.webkitAudioContext;
  if (!Context) return;
  audio ??= new Context();
  if (audio.state !== 'running') audio.resume().catch(() => {});
}

function note(frequency, start, length, volume) {
  const at = audio.currentTime + start;
  const tone = audio.createOscillator();
  const gain = audio.createGain();
  tone.type = 'triangle';
  tone.frequency.value = frequency;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  tone.connect(gain).connect(audio.destination);
  tone.start(at);
  tone.stop(at + length);
}

/** Two short notes, like a spoon on a cup. */
export function chime() {
  navigator.vibrate?.([50, 50, 50]);
  if (audio?.state !== 'running') return;
  note(880, 0, 0.35, 0.16);
  note(1318.5, 0.11, 0.5, 0.13);
}

/** A soft click for a tile that lands. */
export function tap() {
  if (audio?.state !== 'running') return;
  note(520, 0, 0.05, 0.07);
}

let lock = null;
let keepAwake = false;
let asking = false;

/** Browsers only keep the screen on for pages with https, so on a home network a phone may fall asleep between turns. */
export const mayFallAsleep = () => !navigator.wakeLock && matchMedia('(pointer: coarse)').matches;

/** What the player calls it. */
export const thisDevice = () => (matchMedia('(pointer: coarse)').matches ? 'phone' : 'computer');

/** Also called on every touch: an iPhone refuses until the page has been touched. */
export async function requestLock() {
  if (!keepAwake || lock || asking || document.visibilityState !== 'visible' || !navigator.wakeLock) return;
  asking = true;
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { lock = null; });
    if (!keepAwake) lock.release();
  } catch { /* low battery or not allowed */ }
  asking = false;
}
document.addEventListener('visibilitychange', requestLock);

export function stayAwake(on) {
  keepAwake = on;
  if (on) requestLock();
  else lock?.release().catch(() => {});
}

/** Copies text. The clipboard API needs HTTPS, so there is an older way for tables on a home network. */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch { /* fall through */ }
  const field = document.createElement('textarea');
  field.value = text;
  field.className = 'offscreen';
  field.readOnly = true;
  const host = document.querySelector('dialog[open]') ?? document.body;
  const focused = document.activeElement;
  host.append(field);
  field.select();
  field.setSelectionRange(0, text.length);
  let done = false;
  try { done = document.execCommand('copy'); } catch { /* not supported */ }
  field.remove();
  focused?.focus?.({ preventScroll: true });
  return done;
}

/** Opens the phone's share menu, or copies the link. Says which: 'shared', 'copied', 'cancelled' or 'failed'. */
export async function sendInvite(code, address) {
  const url = inviteLink(code, address);
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Rumi', text: `Come and play. The table code is ${code}.`, url });
      return 'shared';
    } catch (error) {
      if (error.name === 'AbortError') return 'cancelled';
    }
  }
  return (await copyText(url)) ? 'copied' : 'failed';
}
