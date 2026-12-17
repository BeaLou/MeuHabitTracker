import { addDays, fromKey, toKey, type DateKey } from './dates';
import { alarmKey, dayBlocks, durationLabel } from './routine';
import type { AlarmInfo } from '../alarm';
import type { Habit, Task, TimerState } from './types';

/** Um alarme a ser agendado no sistema Android (toca mesmo com o app fechado). */
export interface PlannedAlarm {
  /** Id numérico da notificação (estável para a mesma ocorrência). */
  id: number;
  /** Mesma chave usada pelo alarme dentro do app (evita tocar duas vezes). */
  key: string;
  at: Date;
  title: string;
  body: string;
  info: {
    id: string;
    kind: 'start';
    blockKind: 'habit' | 'task';
    refId: string;
    title: string;
    emoji: string;
    time: string;
    durationMin: number;
  };
}

/** Hash de 31 bits (ids de notificação do Android são inteiros de 32 bits). */
export function hash31(text: string): number {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return Math.abs(h) % 2147483647 || 1;
}

/**
 * Próximos alarmes dos blocos com 🔔: de agora até `days` dias, sem os que já passaram hoje nem os já feitos.
 * O app reagenda tudo quando algo muda e ao abrir, então o horizonte se renova sozinho.
 */
export function planAlarms(habits: Habit[], tasks: Task[], from: Date, days = 7, max = 120): PlannedAlarm[] {
  const today: DateKey = toKey(from);
  const out: PlannedAlarm[] = [];
  const used = new Set<number>();
  for (let d = 0; d < days; d++) {
    const key = addDays(today, d);
    for (const b of dayBlocks(key, today, habits, tasks)) {
      if (!b.alarm || b.status !== 'pending') continue;
      const at = fromKey(key);
      at.setHours(Math.floor(b.start / 60), b.start % 60, 0, 0);
      if (at.getTime() <= from.getTime()) continue;
      const k = alarmKey(b, key);
      let id = hash31(k);
      while (used.has(id)) id = (id % 2147483646) + 1;
      used.add(id);
      out.push({
        id, key: k, at,
        title: `${b.emoji} ${b.title}`,
        body: `Agora (${b.time}) · ${durationLabel(b.durationMin)}. Toque para começar.`,
        info: { id: k, kind: 'start', blockKind: b.kind, refId: b.id, title: b.title, emoji: b.emoji, time: b.time, durationMin: b.durationMin },
      });
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, max);
}

export interface TimerAlarm {
  at: Date;
  title: string;
  info: AlarmInfo;
}

/** Fim do timer em andamento (ou null). Puro, para teste. */
export function timerAlarm(timer: TimerState, habitName: string | null, habitEmoji: string | null): TimerAlarm | null {
  if (timer.status !== 'running' || timer.endsAt == null) return null;
  const label = timer.label ?? habitName ?? 'Foco';
  const at = new Date(timer.endsAt);
  return {
    at,
    title: `⏱️ Tempo acabou: ${label}`,
    info: {
      id: `end:${timer.endsAt}`, kind: 'end', blockKind: 'timer', refId: timer.habitId, title: label,
      emoji: habitEmoji ?? '⏱️', time: `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`,
      durationMin: Math.round(timer.totalSec / 60),
    },
  };
}

