import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeHabit, makeTask } from './defaults';
import { hash31, planAlarms } from './nativeAlarms';

const habit = (id: string, time: string, extra = {}) => makeHabit({ id, name: id, time, durationMin: 30, alarm: true, startDate: '2026-01-01', ...extra });
// quinta, 17:00 local
const FROM = new Date(2026, 11, 10, 17, 0, 0);
const hm = (d: Date) => `${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

test('planAlarms: só alarmes futuros, de hoje até 7 dias, em ordem', () => {
  const plan = planAlarms([habit('manha', '07:00'), habit('academia', '17:30'), habit('dormir', '23:30')], [], FROM, 2);
  assert.deepEqual(plan.map((p) => hm(p.at)), ['10 17:30', '10 23:30', '11 07:00', '11 17:30', '11 23:30']);
});

test('planAlarms: sem alarme, feito hoje ou arquivado não agenda; dias fora da frequência também não', () => {
  const plan = planAlarms([
    habit('sem-alarme', '18:00', { alarm: false }),
    habit('feito', '18:00', { log: { '2026-12-10': 'done' } }),
    habit('pulado', '18:30', { log: { '2026-12-10': 'skipped' } }),
    habit('arq', '19:00', { archived: true }),
    habit('so-sexta', '20:00', { frequency: { type: 'weekdays', days: [5] } }),
  ], [], FROM, 2); // amanhã = sexta
  assert.deepEqual(plan.map((p) => `${p.info.refId}@${hm(p.at)}`), ['feito@11 18:00', 'pulado@11 18:30', 'so-sexta@11 20:00']); // feito/pulado hoje só valem para hoje
});

test('planAlarms: o "feito hoje" não impede o mesmo hábito amanhã', () => {
  const plan = planAlarms([habit('agua', '18:00', { log: { '2026-12-10': 'done' } })], [], FROM, 3);
  assert.deepEqual(plan.map((p) => hm(p.at)), ['11 18:00', '12 18:00']);
});

test('planAlarms: tarefas com data, horário e alarme entram; sem horário ou sem alarme não', () => {
  const plan = planAlarms([], [
    makeTask({ id: 't1', title: 'Ligar', dueDate: '2026-12-11', dueTime: '09:00', durationMin: 15, alarm: true }),
    makeTask({ id: 't2', title: 'Sem alarme', dueDate: '2026-12-11', dueTime: '10:00' }),
    makeTask({ id: 't3', title: 'Feita', dueDate: '2026-12-11', dueTime: '11:00', alarm: true, done: true }),
  ], FROM, 3);
  assert.deepEqual(plan.map((p) => [p.info.blockKind, p.info.refId, p.title]), [['task', 't1', '📝 Ligar']]);
});

test('planAlarms: ids únicos, estáveis e compatíveis com Android; extra traz o necessário para abrir o aviso', () => {
  const hs = [habit('a', '18:00'), habit('b', '18:00'), habit('c', '19:00')];
  const one = planAlarms(hs, [], FROM, 7);
  const two = planAlarms(hs, [], FROM, 7);
  assert.deepEqual(one.map((p) => p.id), two.map((p) => p.id));
  assert.equal(new Set(one.map((p) => p.id)).size, one.length);
  assert.ok(one.every((p) => Number.isInteger(p.id) && p.id > 0 && p.id < 2 ** 31));
  assert.deepEqual(one[0].info, { id: one[0].key, kind: 'start', blockKind: 'habit', refId: 'a', title: 'a', emoji: one[0].info.emoji, time: '18:00', durationMin: 30 });
});

test('planAlarms respeita o limite máximo e hash31 é determinístico', () => {
  const many = Array.from({ length: 30 }, (_, i) => habit(`h${i}`, `${String(8 + (i % 12)).padStart(2, '0')}:00`));
  assert.equal(planAlarms(many, [], FROM, 7, 50).length, 50);
  assert.equal(hash31('x'), hash31('x'));
  assert.notEqual(hash31('x'), hash31('y'));
});

test('timerAlarm: só com o timer rodando; usa o nome do bloco e a hora do fim', async () => {
  const { timerAlarm } = await import('./nativeAlarms');
  const base = { status: 'running' as const, totalSec: 1800, endsAt: new Date(2026, 11, 10, 21, 45).getTime(), remainingSec: null, habitId: 'h', markDoneOnFinish: true };
  const a = timerAlarm({ ...base, label: 'Banho' }, 'Hábito', '🚿');
  assert.equal(a?.title, '⏱️ Tempo acabou: Banho');
  assert.deepEqual([a?.info.kind, a?.info.blockKind, a?.info.time, a?.info.durationMin, a?.info.emoji], ['end', 'timer', '21:45', 30, '🚿']);
  assert.equal(timerAlarm({ ...base, status: 'paused' }, null, null), null);
  assert.equal(timerAlarm({ ...base, status: 'idle', endsAt: null }, null, null), null);
});
