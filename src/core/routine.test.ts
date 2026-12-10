import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeHabit, makeTask } from './defaults';
import {
  ROUTINE_TEMPLATE, alarmKey, alarmsDue, dayBlocks, daysLabel, durationLabel, minutesUntil, nowView, overlaps, templateBlocksFor, templateToHabit,
} from './routine';
import { isDue } from './habits';

const KEY = '2026-12-10'; // quinta
const hm = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const mk = (id: string, time: string, extra = {}) => makeHabit({ id, name: id, time, durationMin: 30, startDate: '2026-01-01', ...extra });

test('dayBlocks: só hábitos com horário e previstos no dia, mais tarefas com horário; em ordem', () => {
  const blocks = dayBlocks(KEY, KEY, [
    mk('b', '09:00'), mk('a', '07:00'), mk('sem-horario', ''), mk('outro-dia', '08:00', { frequency: { type: 'weekdays', days: [1] } }),
    mk('arq', '10:00', { archived: true }),
  ].map((h) => (h.time === '' ? { ...h, time: null } : h)), [
    makeTask({ id: 't', title: 'Ligar', dueDate: KEY, dueTime: '08:00', durationMin: 15 }),
    makeTask({ id: 't2', title: 'Sem hora', dueDate: KEY }),
  ]);
  assert.deepEqual(blocks.map((b) => b.id), ['a', 't', 'b']);
  assert.equal(blocks[1].end - blocks[1].start, 15);
});

test('nowView: atual, próximo e atrasados', () => {
  const blocks = dayBlocks(KEY, KEY, [mk('manha', '07:00'), mk('meio', '09:00', { log: { [KEY]: 'done' } }), mk('tarde', '15:00'), mk('noite', '21:00')], []);
  const at = (t: string) => nowView(blocks, hm(t));
  assert.equal(at('07:10').current?.id, 'manha');
  assert.equal(at('07:10').next?.id, 'tarde'); // 'meio' já está feito
  assert.deepEqual(at('12:00').late.map((b) => b.id), ['manha']);
  assert.equal(at('12:00').current, null);
  assert.equal(at('12:00').next?.id, 'tarde');
  assert.equal(at('23:00').next, null);
  assert.deepEqual([at('12:00').done, at('12:00').total], [1, 4]);
});

test('alarmsDue: só com alarme, na hora, pendentes e ainda não tocados; janela de 10 min', () => {
  const blocks = dayBlocks(KEY, KEY, [mk('x', '07:00', { alarm: true }), mk('y', '07:00', { alarm: false }), mk('z', '07:00', { alarm: true, log: { [KEY]: 'done' } })], []);
  assert.deepEqual(alarmsDue(blocks, KEY, hm('06:59'), {}).map((b) => b.id), []);
  assert.deepEqual(alarmsDue(blocks, KEY, hm('07:00'), {}).map((b) => b.id), ['x']);
  assert.deepEqual(alarmsDue(blocks, KEY, hm('07:09'), {}).map((b) => b.id), ['x']);
  assert.deepEqual(alarmsDue(blocks, KEY, hm('07:10'), {}).map((b) => b.id), []);
  assert.deepEqual(alarmsDue(blocks, KEY, hm('07:05'), { [alarmKey(blocks[0], KEY)]: true }), []);
});

test('rótulos e utilitários', () => {
  assert.equal(durationLabel(45), '45 min');
  assert.equal(durationLabel(60), '1 h');
  assert.equal(durationLabel(90), '1 h 30');
  assert.equal(minutesUntil(100, 99.2), 1);
  assert.equal(minutesUntil(100, 120), 0);
  assert.equal(daysLabel([1, 3, 4]), 'Seg, Qua e Qui');
  assert.equal(daysLabel([0, 1, 2, 3, 4, 5, 6]), 'Todos os dias');
});

test('semana-modelo: nenhum conflito de horário em nenhum dia da semana', () => {
  for (let day = 0; day < 7; day++) {
    const blocks = templateBlocksFor(day).map((b) => ({ ...b, kind: 'habit' as const, id: b.key, title: b.name, emoji: '', time: '', durationMin: 0, alarm: false, status: 'pending' as const }));
    const clash = overlaps(blocks);
    assert.deepEqual(clash.map(([a, b]) => `${a.title}×${b.title}`), [], `conflito no dia ${day}`);
  }
});

test('semana-modelo: academia 5x (sem terça), cabelo 3x, unhas no sábado, acordar às 7h (6h na terça), dormir até 00h', () => {
  const days = (name: RegExp) => ROUTINE_TEMPLATE.filter((i) => name.test(i.name)).flatMap((i) => i.days).sort();
  assert.deepEqual(days(/^Academia/), [1, 3, 4, 5, 6]);
  assert.deepEqual(days(/^(Lavar o cabelo|Banho \+ lavar)/), [2, 4, 6]);
  assert.deepEqual(days(/unhas/), [6]);
  const wake = ROUTINE_TEMPLATE.filter((i) => /^Acordar/.test(i.name));
  assert.ok(wake.every((i) => i.alarm));
  for (let d = 0; d < 7; d++) {
    const w = wake.filter((i) => i.days.includes(d));
    assert.equal(w.length, 1, `um despertador no dia ${d}`);
    assert.equal(w[0].time, d === 2 ? '06:00' : '07:00');
  }
  const sleep = ROUTINE_TEMPLATE.find((i) => i.key === 'dormir')!;
  assert.ok(sleep.days.length === 7 && sleep.time < '24:00' && sleep.time >= '22:00');
  assert.deepEqual(days(/^Estudar/), [0, 3, 4]);
  assert.equal(days(/Bela/).length, 7);
  // chaves únicas
  assert.equal(new Set(ROUTINE_TEMPLATE.map((i) => i.key)).size, ROUTINE_TEMPLATE.length);
});

test('templateToHabit gera hábito válido e previsto nos dias certos', () => {
  const item = ROUTINE_TEMPLATE.find((i) => i.key === 'sair-trabalho')!;
  const h = makeHabit(templateToHabit(item, 'trabalho', '2026-12-07'));
  assert.equal(h.alarm, true);
  assert.equal(h.reminderMinutes, 0);
  assert.equal(isDue(h, '2026-12-07'), true); // segunda
  assert.equal(isDue(h, '2026-12-09'), false); // quarta
  const daily = makeHabit(templateToHabit(ROUTINE_TEMPLATE.find((i) => i.key === 'dormir')!, 'saude', '2026-12-07'));
  assert.deepEqual(daily.frequency, { type: 'daily' });
});
