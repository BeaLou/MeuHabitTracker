import { pauseTimer, resetTimer, resumeTimer, setDayStatus, startTimer, toggleTask } from '../actions';
import { minutesToTime, todayKey } from '../core/dates';
import { dayBlocks, durationLabel, minutesUntil, nowView, type Block } from '../core/routine';
import type { AppState } from '../core/types';
import { useNow } from '../hooks';
import { Icon } from './Icon';

const mmss = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
const until = (min: number) => (min < 1 ? 'agora' : `em ${durationLabel(min)}`);

/** Topo da tela Hoje: o que fazer agora, o que vem a seguir e o timer em andamento. */
export function NowCard({ state, onRoutine }: { state: AppState; onRoutine: () => void }) {
  const now = useNow(1000);
  const today = todayKey();
  const d = new Date(now);
  const nowMin = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  const blocks = dayBlocks(today, today, state.habits, state.tasks);
  const view = nowView(blocks, nowMin);
  const t = state.timer;

  const finish = (b: Block) => {
    if (b.kind === 'habit') setDayStatus(b.id, today, 'done');
    else toggleTask(b.id);
  };
  const begin = (b: Block) => startTimer(b.durationMin * 60, b.kind === 'habit' ? b.id : null, b.kind === 'habit', b.title);

  if (t.status !== 'idle') {
    const left = t.status === 'running' && t.endsAt != null ? Math.max(0, Math.ceil((t.endsAt - now) / 1000)) : t.remainingSec ?? 0;
    const pct = t.totalSec > 0 ? Math.round((1 - left / t.totalSec) * 100) : 0;
    const name = t.label ?? state.habits.find((h) => h.id === t.habitId)?.name ?? 'Foco';
    return (
      <section className="now running" aria-label="Timer em andamento">
        <small>{t.status === 'paused' ? 'Pausado' : 'Em andamento'}</small>
        <h2>{name}</h2>
        <div className="big-time" aria-live="off">{mmss(left)}</div>
        <span className="meter"><i style={{ width: `${pct}%` }} /></span>
        <div className="btns row2">
          {t.status === 'running' ? <button className="btn ghost" onClick={pauseTimer}>Pausar</button> : <button className="btn" onClick={resumeTimer}>Continuar</button>}
          <button className="btn danger" onClick={resetTimer}>Cancelar</button>
        </div>
      </section>
    );
  }

  if (blocks.length === 0) {
    return (
      <section className="now" aria-label="Rotina de hoje">
        <small>Rotina</small>
        <h2>Nada com horário hoje</h2>
        <p className="hint">Com horário e duração em cada coisa, o app avisa na hora e conta o tempo para você.</p>
        <button className="btn" onClick={onRoutine}>Montar minha semana</button>
      </section>
    );
  }

  const b = view.current ?? view.next;
  if (!b) {
    return (
      <section className="now done" aria-label="Rotina de hoje">
        <small>Rotina</small>
        <h2>{view.late.length ? `${view.late.length} ficaram para trás` : 'Dia em dia 🎉'}</h2>
        <p className="hint">{view.done} de {view.total} blocos feitos.</p>
      </section>
    );
  }

  const isNow = view.current === b;
  const total = b.end - b.start;
  const pct = isNow ? Math.min(100, Math.round(((nowMin - b.start) / total) * 100)) : 0;
  return (
    <section className={`now${isNow ? ' current' : ''}`} aria-label={isNow ? 'Agora' : 'Próximo'}>
      <small>{isNow ? 'Agora' : 'Próximo'} · {b.time}–{minutesToTime(b.end)}</small>
      <h2><span aria-hidden="true">{b.emoji}</span> {b.title}</h2>
      <p className="hint">
        {isNow ? `Termina ${until(minutesUntil(b.end, nowMin))}` : `Começa ${until(minutesUntil(b.start, nowMin))}`} · {durationLabel(b.durationMin)}
      </p>
      {isNow && <span className="meter"><i style={{ width: `${pct}%` }} /></span>}
      <div className="btns row2">
        <button className="btn" onClick={() => begin(b)}><Icon name="timer" /> Começar {durationLabel(b.durationMin)}</button>
        <button className="btn ghost" onClick={() => finish(b)}>Já fiz</button>
      </div>
      {view.late.length > 0 && <p className="late">{view.late.length} {view.late.length === 1 ? 'atrasado' : 'atrasados'}: {view.late.slice(0, 2).map((x) => x.title).join(', ')}{view.late.length > 2 ? '…' : ''}</p>}
    </section>
  );
}
