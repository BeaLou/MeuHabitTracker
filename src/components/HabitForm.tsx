import { useEffect, useState } from 'react';
import { PO_SOURCES, PO_WINDOW } from '../core/poroshape';
import { readPorOShape } from '../poroshape';
import { WEEKDAY_LETTER, todayKey } from '../core/dates';
import { EMOJI_CHOICES } from '../core/defaults';
import type { Category, Frequency, Habit } from '../core/types';
import { googleConfigured } from '../google/auth';

export type HabitDraft = Pick<
  Habit,
  | 'name' | 'description' | 'emoji' | 'categoryId' | 'priority' | 'frequency' | 'startDate' | 'targetDate'
  | 'weeklyTimes' | 'goal' | 'link' | 'time' | 'durationMin' | 'alarm' | 'reminderMinutes' | 'syncToCalendar'
>;

export function draftFrom(h?: Habit, categoryId?: string): HabitDraft {
  return {
    name: h?.name ?? '',
    description: h?.description ?? '',
    emoji: h?.emoji ?? '✅',
    categoryId: h?.categoryId ?? categoryId ?? '',
    priority: h?.priority ?? 5,
    frequency: h?.frequency ?? { type: 'daily' },
    weeklyTimes: h?.weeklyTimes,
    goal: h?.goal,
    link: h?.link,
    startDate: h?.startDate ?? todayKey(),
    targetDate: h?.targetDate ?? null,
    time: h?.time ?? null,
    durationMin: h?.durationMin ?? 30,
    alarm: h?.alarm ?? false,
    reminderMinutes: h?.reminderMinutes ?? null,
    syncToCalendar: h?.syncToCalendar ?? false,
  };
}

const REMINDER_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Sem lembrete' },
  { value: '0', label: 'Na hora' },
  { value: '5', label: '5 min antes' },
  { value: '10', label: '10 min antes' },
  { value: '30', label: '30 min antes' },
  { value: '60', label: '1 hora antes' },
];

function PoStatus({ source }: { source: NonNullable<HabitDraft['link']> }) {
  const [found, setFound] = useState<boolean | null>(null);
  useEffect(() => {
    void readPorOShape().then((records) => setFound(records !== null));
  }, []);
  return (
    <>
      <span className="hint">Ao abrir o Ritmo, confere os últimos {PO_WINDOW} dias. Só marca, nunca desmarca.{(source === 'cardio' || source === 'steps') && ' Com meta por dia, o valor preenche a meta.'}{source === 'steps' && ' Sem meta, conclui com 7 mil passos.'}</span>
      {found === false && <span className="warn">Não encontrei dados do Por o Shape neste navegador. Abra o Por o Shape aqui, no mesmo aparelho.</span>}
      {found && <span className="hint">Por o Shape encontrado neste aparelho ✓</span>}
    </>
  );
}

interface Props {
  initial?: Habit;
  categories: Category[];
  googleConnected: boolean;
  submitLabel: string;
  onSubmit: (draft: HabitDraft) => void;
  onCancel?: () => void;
}

export function HabitForm({ initial, categories, googleConnected, submitLabel, onSubmit, onCancel }: Props) {
  const [d, setD] = useState<HabitDraft>(() => draftFrom(initial, categories[0]?.id));
  const set = <K extends keyof HabitDraft>(k: K, v: HabitDraft[K]) => setD((prev) => ({ ...prev, [k]: v }));

  const freq = d.frequency;
  const toggleDay = (day: number) => {
    const cur = freq.type === 'weekdays' ? freq.days : [];
    const days = cur.includes(day) ? cur.filter((x) => x !== day) : [...cur, day];
    set('frequency', { type: 'weekdays', days });
  };

  const weekly = d.weeklyTimes !== undefined;
  const canSync = googleConnected && !!d.time && !weekly;
  const setGoal = (patch: Partial<NonNullable<HabitDraft['goal']>>) =>
    set('goal', { target: 0, unit: '', step: 1, ...d.goal, ...patch });
  const invalid = d.name.trim() === '' || (freq.type === 'weekdays' && freq.days.length === 0);

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (invalid) return;
        const goal = d.goal && d.goal.target > 0
          ? { target: d.goal.target, unit: d.goal.unit.trim(), step: Math.min(d.goal.target, Math.max(1, d.goal.step)) }
          : undefined;
        onSubmit({ ...d, goal, name: d.name.trim(), alarm: !!d.alarm && !!d.time, syncToCalendar: d.syncToCalendar && !!d.time && !weekly });
      }}
    >
      <div className="field">
        <label htmlFor="h-name">Nome do hábito</label>
        <input id="h-name" value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="Ex.: Pilates" autoFocus={!initial} />
      </div>

      <div className="field">
        <span className="label">Ícone</span>
        <div className="emoji-grid">
          {EMOJI_CHOICES.map((e) => (
            <button type="button" key={e} className={d.emoji === e ? 'on' : ''} onClick={() => set('emoji', e)} aria-label={`Ícone ${e}`}>{e}</button>
          ))}
        </div>
      </div>

      <div className="field">
        <label htmlFor="h-cat">Categoria</label>
        <select id="h-cat" value={d.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}
        </select>
      </div>

      <div className="field">
        <label htmlFor="h-desc">Descrição</label>
        <textarea id="h-desc" rows={2} value={d.description} onChange={(e) => set('description', e.target.value)} />
      </div>

      <div className="field">
        <label htmlFor="h-freq">Frequência</label>
        <select
          id="h-freq"
          value={weekly ? 'weekly' : freq.type}
          onChange={(e) => {
            const v = e.target.value;
            set('weeklyTimes', v === 'weekly' ? 3 : undefined);
            set('frequency', (v === 'weekdays' ? { type: 'weekdays', days: [1, 3, 5] } : { type: 'daily' }) as Frequency);
          }}
        >
          <option value="daily">Todos os dias</option>
          <option value="weekdays">Dias específicos</option>
          <option value="weekly">Vezes por semana</option>
        </select>
        {weekly && (
          <select aria-label="Quantas vezes por semana" value={d.weeklyTimes} onChange={(e) => set('weeklyTimes', Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}x por semana, em qualquer dia</option>)}
          </select>
        )}
        {freq.type === 'weekdays' && (
          <div className="emoji-grid" style={{ marginTop: 4 }}>
            {WEEKDAY_LETTER.map((l, i) => (
              <button type="button" key={i} className={freq.days.includes(i) ? 'on' : ''} onClick={() => toggleDay(i)} aria-label={`Dia ${i}`}>{l}</button>
            ))}
          </div>
        )}
      </div>

      <div className="field">
        <span className="label">Meta por dia (opcional)</span>
        <div className="inline">
          <input aria-label="Quantidade da meta" type="number" inputMode="numeric" min={0} style={{ flex: 1, minWidth: 0 }} placeholder="Ex.: 8" value={d.goal?.target || ''} onChange={(e) => setGoal({ target: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
          <input aria-label="Unidade da meta" style={{ flex: 2, minWidth: 0 }} placeholder="copos, páginas, min" value={d.goal?.unit ?? ''} onChange={(e) => setGoal({ unit: e.target.value })} />
        </div>
        {!!d.goal?.target && (
          <label className="inline">
            Cada toque soma
            <input type="number" inputMode="numeric" min={1} style={{ width: 90 }} value={d.goal.step || ''} onChange={(e) => setGoal({ step: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
          </label>
        )}
      </div>

      <div className="field">
        <label htmlFor="h-link">Concluir pelo Por o Shape</label>
        <select id="h-link" value={d.link ?? ''} onChange={(e) => set('link', (e.target.value || undefined) as HabitDraft['link'])}>
          <option value="">Não vincular</option>
          {PO_SOURCES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        {d.link && <PoStatus source={d.link} />}
      </div>

      <div className="inline">
        <div className="field" style={{ flex: 1 }}>
          <label htmlFor="h-time">Horário</label>
          <input id="h-time" type="time" value={d.time ?? ''} onChange={(e) => set('time', e.target.value || null)} />
        </div>
        <div className="field" style={{ flex: 1 }}>
          <label htmlFor="h-dur">Duração (min)</label>
          <input id="h-dur" type="number" min={5} step={5} value={d.durationMin} onChange={(e) => set('durationMin', Math.max(5, Number(e.target.value) || 30))} />
        </div>
      </div>

      <div className="field">
        <label className="inline" htmlFor="h-alarm" style={{ textTransform: 'none', letterSpacing: 0, fontSize: 15, color: 'var(--text)' }}>
          <input id="h-alarm" type="checkbox" checked={!!d.alarm && !!d.time} disabled={!d.time} onChange={(e) => set('alarm', e.target.checked)} />
          🔔 Alarme barulhento na hora
        </label>
        <span className="hint">Som em loop e vibração com o app aberto, até você tocar em Começar, Já fiz ou Adiar. Com o app fechado, quem avisa é o Google Agenda (veja as dicas em Mais → Ajustes).</span>
      </div>

      <div className="field">
        <label htmlFor="h-rem">Lembrete</label>
        <select
          id="h-rem"
          value={d.reminderMinutes == null ? '' : String(d.reminderMinutes)}
          disabled={!d.time}
          onChange={(e) => set('reminderMinutes', e.target.value === '' ? null : Number(e.target.value))}
        >
          {REMINDER_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {!d.time && <span className="hint">Defina um horário para ativar o lembrete.</span>}
      </div>

      <div className="inline">
        <div className="field" style={{ flex: 1 }}>
          <label htmlFor="h-prio">Prioridade (0–20)</label>
          <input id="h-prio" type="number" min={0} max={20} value={d.priority} onChange={(e) => set('priority', Math.min(20, Math.max(0, Number(e.target.value) || 0)))} />
        </div>
      </div>

      <div className="inline">
        <div className="field" style={{ flex: 1 }}>
          <label htmlFor="h-start">Data de início</label>
          <input id="h-start" type="date" value={d.startDate} onChange={(e) => set('startDate', e.target.value || todayKey())} />
        </div>
        <div className="field" style={{ flex: 1 }}>
          <label htmlFor="h-end">Data alvo</label>
          <input id="h-end" type="date" value={d.targetDate ?? ''} onChange={(e) => set('targetDate', e.target.value || null)} />
        </div>
      </div>

      <div className="field">
        <label className="inline" htmlFor="h-sync" style={{ textTransform: 'none', letterSpacing: 0, fontSize: 15, color: 'var(--text)' }}>
          <input id="h-sync" type="checkbox" checked={d.syncToCalendar && canSync} disabled={!canSync} onChange={(e) => set('syncToCalendar', e.target.checked)} />
          Sincronizar com o Google Agenda
        </label>
        {!googleConfigured && <span className="hint">Configure o Google em Mais → Ajustes para ativar.</span>}
        {googleConfigured && !googleConnected && <span className="hint">Conecte sua conta do Google em Mais → Ajustes.</span>}
        {weekly && <span className="hint">Hábitos com meta semanal não têm dia fixo, então não vão para a agenda. Se já houver um evento criado pelo Ritmo, ele será removido.</span>}
        {googleConnected && !d.time && <span className="hint">Defina um horário para aparecer na agenda.</span>}
      </div>

      <div className="btns row2">
        {onCancel && <button type="button" className="btn ghost" onClick={onCancel}>Cancelar</button>}
        <button type="submit" className="btn" disabled={invalid}>{submitLabel}</button>
      </div>
    </form>
  );
}
