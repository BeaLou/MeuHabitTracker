import { useEffect, useRef } from 'react';
import { setDayStatus, startTimer, toggleTask } from '../actions';
import { alarms, useAlarm } from '../alarm';
import { todayKey } from '../core/dates';
import { snoozeCurrent } from '../hooks';
import { durationLabel } from '../core/routine';
import { store } from '../store';

/** Aviso em tela cheia quando um bloco começa (ou o timer acaba): som em loop, vibração e botões grandes. */
export function AlarmOverlay() {
  const a = useAlarm();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
  }, [a?.id]);
  if (!a) return null;

  const begin = () => {
    startTimer(a.durationMin * 60, a.blockKind === 'habit' ? a.refId : null, a.blockKind === 'habit', a.title);
    alarms.dismiss();
  };
  const markDone = () => {
    if (a.refId && a.blockKind === 'habit') setDayStatus(a.refId, todayKey(), 'done');
    if (a.refId && a.blockKind === 'task' && !store.get().tasks.find((t) => t.id === a.refId)?.done) toggleTask(a.refId);
    alarms.dismiss();
  };
  const more = () => {
    startTimer(10 * 60, a.refId, false, a.title);
    alarms.dismiss();
  };

  return (
    <div className="alarm" role="alertdialog" aria-modal="true" aria-labelledby="alarm-title">
      <div className="alarm-card">
        <div className="alarm-emoji" aria-hidden="true">{a.emoji}</div>
        <small>{a.kind === 'end' ? 'Acabou o tempo' : `Agora · ${a.time}`}</small>
        <h2 id="alarm-title">{a.title}</h2>
        {a.kind === 'start' && <p>{durationLabel(a.durationMin)} para fazer</p>}
        <div className="btns">
          {a.kind === 'start' ? (
            <>
              <button ref={first} className="btn big" onClick={begin}>Começar · {durationLabel(a.durationMin)}</button>
              <button className="btn ghost" onClick={markDone}>Já fiz</button>
              <div className="btns row2">
                <button className="btn ghost" onClick={() => snoozeCurrent(10)}>Adiar 10 min</button>
                <button className="btn ghost" onClick={() => alarms.dismiss()}>Dispensar</button>
              </div>
            </>
          ) : (
            <>
              <button ref={first} className="btn big" onClick={() => alarms.dismiss()}>Ok</button>
              <button className="btn ghost" onClick={more}>Mais 10 min</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
