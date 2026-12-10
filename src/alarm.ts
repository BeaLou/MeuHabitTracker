import { useSyncExternalStore } from 'react';

/** Um alarme na tela: início de um bloco da rotina ou fim do timer. */
export interface AlarmInfo {
  /** Identifica o disparo (não repete na fila). */
  id: string;
  kind: 'start' | 'end';
  blockKind: 'habit' | 'task' | 'timer';
  /** Id do hábito/tarefa, quando houver. */
  refId: string | null;
  title: string;
  emoji: string;
  time: string;
  durationMin: number;
}

/* ---------------- som e vibração ---------------- */

type AudioCtor = typeof AudioContext;
let ctx: AudioContext | null = null;
let soundTimer: ReturnType<typeof setInterval> | null = null;
let vibeTimer: ReturnType<typeof setInterval> | null = null;
let hushTimer: ReturnType<typeof setTimeout> | null = null;

/** Navegadores só liberam áudio depois de um toque: chamado no primeiro toque do usuário no app. */
export function unlockAudio(): void {
  try {
    const Ctor: AudioCtor | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
    if (!Ctor) return;
    ctx ??= new Ctor();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    /* sem áudio: segue só com vibração e notificação */
  }
}

function beep(freq: number, at: number, dur: number) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.35, at + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

function pattern() {
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();
  const t = ctx.currentTime;
  beep(880, t, 0.16);
  beep(880, t + 0.26, 0.16);
  beep(1175, t + 0.52, 0.34);
}

const vibrate = () => {
  try {
    navigator.vibrate?.([400, 150, 400, 150, 800]);
  } catch {
    /* ignora */
  }
};

/** Para o som se ninguém atender em 3 minutos (o aviso continua na tela). */
const HUSH_MS = 3 * 60_000;

export function startRing(): void {
  stopRing();
  unlockAudio();
  pattern();
  vibrate();
  soundTimer = setInterval(pattern, 1600);
  vibeTimer = setInterval(vibrate, 2400);
  hushTimer = setTimeout(stopRing, HUSH_MS);
}

export function stopRing(): void {
  if (soundTimer) clearInterval(soundTimer);
  if (vibeTimer) clearInterval(vibeTimer);
  if (hushTimer) clearTimeout(hushTimer);
  soundTimer = vibeTimer = hushTimer = null;
  try {
    navigator.vibrate?.(0);
  } catch {
    /* ignora */
  }
}

/* ---------------- fila de alarmes ---------------- */

let current: AlarmInfo | null = null;
const queue: AlarmInfo[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const alarms = {
  get: () => current,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
  raise(info: AlarmInfo) {
    if (current?.id === info.id || queue.some((q) => q.id === info.id)) return;
    if (current) {
      queue.push(info);
      return;
    }
    current = info;
    startRing();
    emit();
  },
  dismiss() {
    stopRing();
    current = queue.shift() ?? null;
    if (current) startRing();
    emit();
  },
};

export function useAlarm(): AlarmInfo | null {
  return useSyncExternalStore(alarms.subscribe, alarms.get);
}

/* ---------------- adiar (sobrevive a recarregar a página) ---------------- */

const SNOOZE_KEY = 'ritmo:snoozed';

interface Snoozed {
  at: number;
  info: AlarmInfo;
}

function readSnoozed(): Snoozed[] {
  try {
    return JSON.parse(localStorage.getItem(SNOOZE_KEY) ?? '[]') as Snoozed[];
  } catch {
    return [];
  }
}

function writeSnoozed(list: Snoozed[]) {
  try {
    localStorage.setItem(SNOOZE_KEY, JSON.stringify(list));
  } catch {
    /* ignora */
  }
}

export function snoozeAlarm(info: AlarmInfo, minutes: number, now = Date.now()): void {
  const rest = readSnoozed().filter((s) => s.info.id !== info.id);
  writeSnoozed([...rest, { at: now + minutes * 60_000, info: { ...info, id: `${info.id}~${now}` } }]);
}

/** Devolve (e remove) os alarmes adiados que já chegaram na hora. */
export function takeDueSnoozes(now = Date.now()): AlarmInfo[] {
  const all = readSnoozed();
  const due = all.filter((s) => s.at <= now);
  if (due.length) writeSnoozed(all.filter((s) => s.at > now));
  return due.map((s) => s.info);
}
