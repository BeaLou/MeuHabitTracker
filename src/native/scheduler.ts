/**
 * Alarmes de verdade no APK: agenda notificações no Android (AlarmManager exato) que tocam com o app fechado,
 * com canal de importância máxima, som em loop e vibração. Só é carregado quando o app roda dentro do APK.
 */
import { alarms, type AlarmInfo } from '../alarm';
import { planAlarms, timerAlarm, type PlannedAlarm } from '../core/nativeAlarms';
import type { LocalNotificationSchema } from '@capacitor/local-notifications';
import { store } from '../store';

export const CHANNEL_ID = 'ritmo-alarmes-v1';
const TIMER_ID = 1; // id fixo da notificação do fim do timer (os alarmes dos blocos usam hash > 1)
const DAYS_AHEAD = 7;

type LN = typeof import('@capacitor/local-notifications').LocalNotifications;
let LN_: LN | null = null;
let started = false;
let syncing = false;
let again = false;

async function plugin(): Promise<LN> {
  LN_ ??= (await import('@capacitor/local-notifications')).LocalNotifications;
  return LN_;
}

function toNotification(p: PlannedAlarm): LocalNotificationSchema {
  return {
    id: p.id, title: p.title, body: p.body, channelId: CHANNEL_ID, smallIcon: 'ic_stat_ritmo',
    schedule: { at: p.at, allowWhileIdle: true }, extra: p.info,
  };
}

/** Recalcula e reagenda tudo (barato: no máximo ~120 notificações). */
export async function syncNativeAlarms(): Promise<void> {
  if (syncing) { again = true; return; }
  syncing = true;
  try {
    const ln = await plugin();
    if ((await ln.checkPermissions()).display !== 'granted') return;
    const s = store.get();
    const plan = planAlarms(s.habits, s.tasks, new Date(), DAYS_AHEAD);
    const notifications: LocalNotificationSchema[] = plan.map(toNotification);
    const habit = s.habits.find((h) => h.id === s.timer.habitId);
    const t = timerAlarm(s.timer, habit?.name ?? null, habit?.emoji ?? null);
    if (t) notifications.push({ id: TIMER_ID, title: t.title, body: 'Toque para ver.', channelId: CHANNEL_ID, smallIcon: 'ic_stat_ritmo', schedule: { at: t.at, allowWhileIdle: true }, extra: t.info });
    const pending = await ln.getPending();
    if (pending.notifications.length) await ln.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
    if (notifications.length) await ln.schedule({ notifications });
  } catch (e) {
    console.warn('[ritmo] não consegui agendar os alarmes', e);
  } finally {
    syncing = false;
    if (again) { again = false; void syncNativeAlarms(); }
  }
}

export async function ensurePermission(): Promise<boolean> {
  const ln = await plugin();
  let st = await ln.checkPermissions();
  if (st.display !== 'granted') st = await ln.requestPermissions();
  return st.display === 'granted';
}

export async function exactAlarmAllowed(): Promise<boolean> {
  try {
    return (await (await plugin()).checkExactNotificationSetting()).exact_alarm === 'granted';
  } catch {
    return true;
  }
}

/** Abre a tela do Android onde se permite "Alarmes e lembretes" (Android 12+). */
export async function openExactAlarmSettings(): Promise<void> {
  await (await plugin()).changeExactNotificationSetting();
}

/** Alarme de teste em `seconds` segundos (some junto com o app fechado: bloqueie a tela para testar). */
export async function scheduleTestAlarm(seconds = 10): Promise<boolean> {
  if (!(await ensurePermission())) return false;
  const ln = await plugin();
  const at = new Date(Date.now() + seconds * 1000);
  const info: AlarmInfo = {
    id: `test:${at.getTime()}`, kind: 'start', blockKind: 'habit', refId: null, title: 'Alarme de teste', emoji: '🔔',
    time: `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`, durationMin: 1,
  };
  await ln.schedule({ notifications: [{ id: 2, title: '🔔 Alarme de teste', body: 'Se tocou, está tudo certo.', channelId: CHANNEL_ID, smallIcon: 'ic_stat_ritmo', schedule: { at, allowWhileIdle: true }, extra: info }] });
  return true;
}

const isInfo = (x: unknown): x is AlarmInfo => !!x && typeof x === 'object' && typeof (x as AlarmInfo).id === 'string' && typeof (x as AlarmInfo).title === 'string';

export async function initNativeAlarms(): Promise<void> {
  if (started) return;
  started = true;
  const [ln, { App }] = await Promise.all([plugin(), import('@capacitor/app')]);
  await ln.createChannel({
    id: CHANNEL_ID, name: 'Alarmes da rotina', description: 'Avisos dos blocos da rotina e do timer', importance: 5,
    visibility: 1, sound: 'alarm.wav', vibration: true, lights: true,
  });
  // tocou com o app aberto: mostra o aviso em tela cheia do próprio app (que já faz som e vibração) e tira a notificação
  await ln.addListener('localNotificationReceived', (n) => {
    if (!isInfo(n.extra)) return;
    void ln.removeAllDeliveredNotifications();
    alarms.raise(n.extra);
  });
  // tocou no aviso com o app fechado/em segundo plano
  await ln.addListener('localNotificationActionPerformed', (e) => {
    const extra = e.notification.extra as unknown;
    if (isInfo(extra)) alarms.raise(extra);
  });
  let timer: ReturnType<typeof setTimeout> | null = null;
  const later = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void syncNativeAlarms(), 1500);
  };
  store.subscribe(later);
  await App.addListener('appStateChange', (st) => { if (st.isActive) later(); });
  if (await ensurePermission()) await syncNativeAlarms();
}
