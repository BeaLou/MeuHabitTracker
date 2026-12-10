import { useMemo, useState } from 'react';
import { addRoutine } from '../actions';
import { ROUTINE_TEMPLATE, daysLabel, durationLabel } from '../core/routine';
import type { Habit } from '../core/types';

/** Semana-modelo: escolha o que entra e ajuste depois em cada hábito. */
export function RoutineSheet({ habits, googleConnected, onClose }: { habits: Habit[]; googleConnected: boolean; onClose: () => void }) {
  const [calendar, setCalendar] = useState(googleConnected);
  const have = useMemo(
    () => new Set(habits.filter((h) => !h.archived).map((h) => `${h.name.trim().toLowerCase()}|${h.time}`)),
    [habits],
  );
  const exists = (key: string) => {
    const i = ROUTINE_TEMPLATE.find((t) => t.key === key)!;
    return have.has(`${i.name.trim().toLowerCase()}|${i.time}`);
  };
  const [on, setOn] = useState<Record<string, boolean>>(() => Object.fromEntries(ROUTINE_TEMPLATE.map((i) => [i.key, !exists(i.key)])));
  const groups = [...new Set(ROUTINE_TEMPLATE.map((i) => i.group))];
  const chosen = ROUTINE_TEMPLATE.filter((i) => on[i.key]);

  return (
    <div className="form">
      <p className="hint">Montei uma semana com base no que você me contou. Marque o que quer e ajuste horários depois, em cada hábito. Itens com 🔔 tocam alarme na hora.</p>
      {groups.map((g) => (
        <div key={g} className="field">
          <span className="label">{g}</span>
          {ROUTINE_TEMPLATE.filter((i) => i.group === g).map((i) => (
            <label key={i.key} className="routine-item" htmlFor={`r-${i.key}`}>
              <input id={`r-${i.key}`} type="checkbox" checked={!!on[i.key]} disabled={exists(i.key)} onChange={(e) => setOn((p) => ({ ...p, [i.key]: e.target.checked }))} />
              <span className="main">
                <b>{i.emoji} {i.name} {i.alarm && <span aria-label="com alarme">🔔</span>}</b>
                <small>{i.time} · {durationLabel(i.durationMin)} · {daysLabel(i.days)}{exists(i.key) ? ' · já existe' : ''}</small>
              </span>
            </label>
          ))}
        </div>
      ))}
      <label className="routine-item" htmlFor="r-cal">
        <input id="r-cal" type="checkbox" checked={calendar && googleConnected} disabled={!googleConnected} onChange={(e) => setCalendar(e.target.checked)} />
        <span className="main">
          <b>Colocar os blocos com 🔔 no Google Agenda</b>
          <small>{googleConnected ? 'É o que avisa com som alto quando o app está fechado.' : 'Conecte o Google em Mais → Ajustes para ativar.'}</small>
        </span>
      </label>
      <div className="btns row2">
        <button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn" disabled={chosen.length === 0} onClick={() => { addRoutine(chosen, { calendar: calendar && googleConnected }); onClose(); }}>
          Adicionar {chosen.length} {chosen.length === 1 ? 'item' : 'itens'}
        </button>
      </div>
    </div>
  );
}
