import { minutesToTime, timeToMinutes, type DateKey } from './dates';
import { cellStatus, isDue, type CellStatus } from './habits';
import type { Category, Habit, Task } from './types';

/** Um bloco da rotina do dia: hábito ou tarefa com horário e duração. */
export interface Block {
  kind: 'habit' | 'task';
  id: string;
  title: string;
  emoji: string;
  /** "HH:mm" */
  time: string;
  /** minutos desde 00:00 */
  start: number;
  end: number;
  durationMin: number;
  alarm: boolean;
  status: CellStatus;
}

const pending = (b: Block) => b.status === 'pending' || b.status === 'missed';

/** Blocos com horário de um dia, em ordem. Hábitos pelo `isDue`; tarefas pela data e horário. */
export function dayBlocks(key: DateKey, today: DateKey, habits: Habit[], tasks: Task[]): Block[] {
  const out: Block[] = [];
  for (const h of habits) {
    if (h.archived || !h.time || !isDue(h, key)) continue;
    const start = timeToMinutes(h.time);
    out.push({
      kind: 'habit', id: h.id, title: h.name, emoji: h.emoji, time: h.time, start,
      end: start + Math.max(5, h.durationMin || 30), durationMin: Math.max(5, h.durationMin || 30),
      alarm: !!h.alarm, status: cellStatus(h, key, today),
    });
  }
  for (const t of tasks) {
    if (t.dueDate !== key || !t.dueTime) continue;
    const start = timeToMinutes(t.dueTime);
    const dur = Math.max(5, t.durationMin ?? 30);
    out.push({
      kind: 'task', id: t.id, title: t.title, emoji: '📝', time: t.dueTime, start, end: start + dur,
      durationMin: dur, alarm: !!t.alarm, status: t.done ? 'done' : key < today ? 'missed' : 'pending',
    });
  }
  return out.sort((a, b) => a.start - b.start || a.title.localeCompare(b.title));
}

export interface NowView {
  /** Bloco em andamento (começou e ainda não terminou), ainda não feito. */
  current: Block | null;
  /** Próximo bloco ainda não feito. */
  next: Block | null;
  /** Blocos que já passaram do horário sem serem feitos. */
  late: Block[];
  total: number;
  done: number;
}

export function nowView(blocks: Block[], nowMin: number): NowView {
  const todo = blocks.filter(pending);
  return {
    current: todo.find((b) => b.start <= nowMin && nowMin < b.end) ?? null,
    next: todo.find((b) => b.start > nowMin) ?? null,
    late: todo.filter((b) => b.end <= nowMin),
    total: blocks.length,
    done: blocks.filter((b) => b.status === 'done').length,
  };
}

/** Quantos minutos faltam para `target` (arredondado para cima, mínimo 0). */
export const minutesUntil = (target: number, nowMin: number) => Math.max(0, Math.ceil(target - nowMin));

export const ALARM_WINDOW_MIN = 10;

/** Blocos com alarme que já chegaram na hora (até 10 min atrás, para recuperar um app que ficou em segundo plano sem tocar alarmes velhos) e ainda não foram feitos. `fired` = chaves já tocadas. */
export function alarmsDue(blocks: Block[], key: DateKey, nowMin: number, fired: Record<string, true>): Block[] {
  return blocks.filter(
    (b) => b.alarm && pending(b) && b.start <= nowMin && nowMin < b.start + ALARM_WINDOW_MIN && !fired[alarmKey(b, key)],
  );
}

export const alarmKey = (b: Pick<Block, 'kind' | 'id' | 'time'>, key: DateKey) => `${b.kind}:${b.id}:${key}:${b.time}`;

/** "07:30–08:00" */
export const rangeLabel = (b: Pick<Block, 'start' | 'end'>) => `${minutesToTime(b.start)}–${minutesToTime(b.end)}`;

/** "1 h 30", "45 min". */
export function durationLabel(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** Pares de blocos que se sobrepõem no mesmo dia (para avisar de conflitos). */
export function overlaps(blocks: Block[]): [Block, Block][] {
  const out: [Block, Block][] = [];
  const sorted = [...blocks].sort((a, b) => a.start - b.start);
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length && sorted[j].start < sorted[i].end; j++) out.push([sorted[i], sorted[j]]);
  }
  return out;
}

/* ---------------- semana-modelo ---------------- */

export interface TemplateItem {
  key: string;
  name: string;
  emoji: string;
  /** id de categoria preferido; se não existir, usa `fallbackCategory` ou a primeira. */
  category: string;
  /** 0 = domingo … 6 = sábado */
  days: number[];
  time: string;
  durationMin: number;
  alarm: boolean;
  description?: string;
  group: string;
  priority?: number;
}

const ALL = [0, 1, 2, 3, 4, 5, 6];
const [DOM, SEG, TER, QUA, QUI, SEX, SAB] = ALL;

/**
 * Semana-modelo da Bea (ajustável): presencial seg/ter/sex (sai 7h40, chega em casa às 20h),
 * home office qua/qui (7h30–17h), academia 5x, estudo qua/qui/dom, cabelo 3x, unhas no sábado.
 */
export const ROUTINE_TEMPLATE: TemplateItem[] = [
  { key: 'acordar', name: 'Acordar', emoji: '⏰', category: 'casa', days: [DOM, SEG, QUA, QUI, SEX, SAB], time: '07:00', durationMin: 15, alarm: true, group: 'Manhã', priority: 10 },
  { key: 'acordar-cedo', name: 'Acordar cedo (lavar o cabelo)', emoji: '⏰', category: 'casa', days: [TER], time: '06:00', durationMin: 15, alarm: true, group: 'Manhã', priority: 10 },
  { key: 'cabelo-manha', name: 'Lavar o cabelo', emoji: '🚿', category: 'autocuidado', days: [TER], time: '06:15', durationMin: 40, alarm: false, group: 'Autocuidado', priority: 8 },
  { key: 'sair-trabalho', name: 'Sair para o trabalho', emoji: '🚪', category: 'trabalho', days: [SEG, TER, SEX], time: '07:40', durationMin: 10, alarm: true, group: 'Trabalho', priority: 10 },
  { key: 'fechar-expediente', name: 'Fechar o expediente', emoji: '💻', category: 'trabalho', days: [QUA, QUI], time: '17:00', durationMin: 15, alarm: true, description: 'Salvar o trabalho e se preparar para a academia.', group: 'Trabalho', priority: 8 },
  { key: 'academia-casa', name: 'Academia', emoji: '🏋️', category: 'saude', days: [QUA, QUI, SAB], time: '17:30', durationMin: 60, alarm: true, description: 'Baixo impacto: respeite o limite do tornozelo.', group: 'Academia', priority: 10 },
  { key: 'academia-curta', name: 'Academia (noite, treino curto)', emoji: '🏋️', category: 'saude', days: [SEG, SEX], time: '20:15', durationMin: 45, alarm: true, description: 'Treino mais curto nos dias presenciais. Baixo impacto: respeite o limite do tornozelo.', group: 'Academia', priority: 10 },
  { key: 'estudar-semana', name: 'Estudar', emoji: '📚', category: 'estudos', days: [QUA, QUI], time: '19:30', durationMin: 90, alarm: true, group: 'Estudo', priority: 9 },
  { key: 'estudar-domingo', name: 'Estudar', emoji: '📚', category: 'estudos', days: [DOM], time: '10:00', durationMin: 120, alarm: true, group: 'Estudo', priority: 9 },
  { key: 'unhas', name: 'Fazer as unhas', emoji: '💅', category: 'autocuidado', days: [SAB], time: '09:00', durationMin: 60, alarm: true, group: 'Autocuidado', priority: 7 },
  { key: 'bela', name: 'Tempo com a Bela', emoji: '🐶', category: 'casa', days: ALL, time: '21:00', durationMin: 30, alarm: false, group: 'Noite', priority: 9 },
  { key: 'banho', name: 'Banho', emoji: '🚿', category: 'saude', days: [DOM, SEG, TER, QUA, SEX], time: '21:30', durationMin: 30, alarm: true, group: 'Noite', priority: 7 },
  { key: 'banho-cabelo', name: 'Banho + lavar o cabelo', emoji: '🚿', category: 'autocuidado', days: [QUI, SAB], time: '21:30', durationMin: 45, alarm: true, group: 'Autocuidado', priority: 8 },
  { key: 'dormir', name: 'Hora de dormir', emoji: '😴', category: 'saude', days: ALL, time: '23:30', durationMin: 30, alarm: true, description: 'Desligar as telas e deitar. Meta: dormir até meia-noite.', group: 'Noite', priority: 10 },
];

export const AUTOCARE_CATEGORY: Omit<Category, 'id'> & { id: string } = { id: 'autocuidado', name: 'Autocuidado', emoji: '💅', color: '#ff6b9d' };

/** Dias da semana por extenso para mostrar no modelo ("Seg, Qua e Qui"). */
export function daysLabel(days: number[]): string {
  if (days.length === 7) return 'Todos os dias';
  const names = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const list = [...days].sort((a, b) => a - b).map((d) => names[d]);
  return list.length > 1 ? `${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}` : list[0];
}

/** Hábito (parcial) pronto para `addHabit` a partir de um item do modelo. */
export function templateToHabit(item: TemplateItem, categoryId: string, startDate: DateKey): Partial<Habit> {
  return {
    name: item.name,
    emoji: item.emoji,
    description: item.description ?? '',
    categoryId,
    priority: item.priority ?? 5,
    frequency: item.days.length === 7 ? { type: 'daily' } : { type: 'weekdays', days: [...item.days].sort((a, b) => a - b) },
    startDate,
    time: item.time,
    durationMin: item.durationMin,
    alarm: item.alarm,
    reminderMinutes: item.alarm ? 0 : null,
  };
}

/** Blocos de um dia da semana (0–6) do modelo, para checar conflitos. */
export function templateBlocksFor(day: number): { key: string; name: string; start: number; end: number }[] {
  return ROUTINE_TEMPLATE.filter((i) => i.days.includes(day)).map((i) => ({
    key: i.key, name: i.name, start: timeToMinutes(i.time), end: timeToMinutes(i.time) + i.durationMin,
  }));
}

