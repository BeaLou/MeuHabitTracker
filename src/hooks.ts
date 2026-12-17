import { useEffect, useRef, useState } from 'react';
import { finishTimer, setGoogleState, syncPorOShape } from './actions';
import { readPorOShape } from './poroshape';
import { nowTimeKey, timeToMinutes, todayKey } from './core/dates';
import { alarms, snoozeAlarm, takeDueSnoozes, unlockAudio, type AlarmInfo } from './alarm';
import { cellStatus, isDue } from './core/habits';
import { alarmKey, alarmsDue, dayBlocks } from './core/routine';
import { shareSignature } from './core/merge';
import type { AppState } from './core/types';
import { googleConfigured, renewTokenSilently, tokenMsLeft } from './google/auth';
import { driveSyncNow } from './google/drive';
import { isNative } from './native/platform';
import { syncNow } from './google/sync';
import { notify } from './notify';
import { store, useAppState } from './store';

/** Traz o que foi feito no Por o Shape: ao abrir, ao voltar para o app e ao mudar um vínculo. */
export function usePorOShape() {
  const links = useAppState().habits.filter((h) => h.link && !h.archived).map((h) => `${h.id}:${h.link}:${h.startDate}:${h.goal?.target ?? 0}`).join('|');
  useEffect(() => {
    if (!links) return;
    const pull = () => {
      if (document.visibilityState !== 'visible') return;
      void readPorOShape().then((records) => { if (records) syncPorOShape(records); });
    };
    pull();
    document.addEventListener('visibilitychange', pull);
    window.addEventListener('focus', pull);
    return () => {
      document.removeEventListener('visibilitychange', pull);
      window.removeEventListener('focus', pull);
    };
  }, [links]);
}

/** true enquanto a media query casar (ex.: tela larga). */
export function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(() => (typeof matchMedia === 'function' ? matchMedia(query).matches : false));
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

/** Re-renderiza a cada `ms`. */
export function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** Detecta o fim do timer mesmo com outra aba do app aberta; avisa 5 min antes (timers longos) e toca o alarme no fim. */
export function useTimerWatcher() {
  useEffect(() => {
    let warnedFor: number | null = null;
    const id = setInterval(() => {
      const t = store.get().timer;
      if (t.status !== 'running' || t.endsAt == null) return;
      const habit = store.get().habits.find((h) => h.id === t.habitId);
      const label = t.label ?? habit?.name ?? 'Foco';
      const left = t.endsAt - Date.now();
      if (left <= 0) {
        const endsAt = t.endsAt;
        finishTimer();
        alarms.raise({
          id: `end:${endsAt}`, kind: 'end', blockKind: 'timer', refId: t.habitId, title: label,
          emoji: habit?.emoji ?? '⏱️', time: nowTimeKey(), durationMin: Math.round(t.totalSec / 60),
        });
        if (document.hidden && !isNative()) void notify('Tempo acabou ⏱️', habit && t.markDoneOnFinish ? `${label}: marcado como feito.` : label, { loud: true, tag: `end:${endsAt}` });
      } else if (t.totalSec >= 15 * 60 && left <= 5 * 60_000 && warnedFor !== t.endsAt) {
        warnedFor = t.endsAt;
        void notify('Faltam 5 minutos', label, { tag: `warn:${t.endsAt}` });
      }
    }, 500);
    return () => clearInterval(id);
  }, []);
}

/** No APK: liga o login nativo e os alarmes do Android uma vez, ao abrir o app. */
export function useNativeApp() {
  useEffect(() => {
    if (!isNative()) return;
    void import('./google/nativeAuth').then((m) => m.initNativeAuth()).catch((e) => console.warn('[ritmo] login nativo', e));
    void import('./native/scheduler').then((m) => m.initNativeAlarms()).catch((e) => console.warn('[ritmo] alarmes nativos', e));
  }, []);
}

const ALARM_FIRED_KEY = 'ritmo:alarms-fired';

function readAlarmFired(): Record<string, true> {
  try {
    return JSON.parse(localStorage.getItem(ALARM_FIRED_KEY) ?? '{}') as Record<string, true>;
  } catch {
    return {};
  }
}

/**
 * Alarmes dos blocos da rotina (hábitos/tarefas com horário e "alarme barulhento"):
 * na hora, abre o aviso em tela cheia com som em loop e vibração; se o app estiver em segundo plano, manda notificação insistente.
 * Também devolve os alarmes adiados. Só funciona com o app aberto — com ele fechado, quem avisa é o Google Agenda.
 */
export function useAlarms() {
  useEffect(() => {
    // navegadores só liberam som depois de um toque
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });

    const tick = () => {
      const s = store.get();
      const today = todayKey();
      const nowMin = timeToMinutes(nowTimeKey());
      for (const info of takeDueSnoozes()) {
        alarms.raise(info);
        if (document.hidden && !isNative()) void notify(`${info.emoji} ${info.title}`, 'Adiado: hora de começar', { loud: true, tag: info.id });
      }
      const fired = readAlarmFired();
      const due = alarmsDue(dayBlocks(today, today, s.habits, s.tasks), today, nowMin, fired);
      if (!due.length) return;
      for (const b of due) fired[alarmKey(b, today)] = true;
      const keep = Object.fromEntries(Object.entries(fired).filter(([k]) => k.includes(`:${today}:`)));
      try {
        localStorage.setItem(ALARM_FIRED_KEY, JSON.stringify(keep));
      } catch {
        /* ignora */
      }
      for (const b of due) {
        const info: AlarmInfo = {
          id: alarmKey(b, today), kind: 'start', blockKind: b.kind, refId: b.id, title: b.title, emoji: b.emoji,
          time: b.time, durationMin: b.durationMin,
        };
        alarms.raise(info);
        if (document.hidden && !isNative()) void notify(`${b.emoji} ${b.title}`, `Agora (${b.time}) · ${b.durationMin} min`, { loud: true, tag: info.id });
      }
    };
    tick();
    const id = setInterval(tick, 5_000);
    const onVisible = () => { if (document.visibilityState === 'visible') tick(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);
}

/** Adia o alarme atual e fecha o aviso. */
export function snoozeCurrent(minutes: number) {
  const a = alarms.get();
  if (!a) return;
  snoozeAlarm(a, minutes);
  alarms.dismiss();
}

const FIRED_KEY = 'ritmo:fired';

function readFired(): Record<string, true> {
  try {
    return JSON.parse(localStorage.getItem(FIRED_KEY) ?? '{}') as Record<string, true>;
  } catch {
    return {};
  }
}

/**
 * Lembretes enquanto o app está aberto (ou em segundo plano na aba).
 * Navegadores não permitem agendar notificações com o app fechado sem um servidor de push;
 * para isso, hábitos sincronizados com o Google Agenda usam o lembrete nativo da agenda.
 */
export function useReminders() {
  useEffect(() => {
    const tick = () => {
      const s = store.get();
      const today = todayKey();
      const nowMin = timeToMinutes(nowTimeKey());
      const fired = readFired();
      let changed = false;
      for (const h of s.habits) {
        if (h.archived || !h.time || h.reminderMinutes == null || !isDue(h, today)) continue;
        if (h.alarm && h.reminderMinutes === 0) continue; // o alarme barulhento já cobre a hora exata
        const st = cellStatus(h, today, today);
        if (st === 'done' || st === 'skipped') continue;
        const at = timeToMinutes(h.time) - h.reminderMinutes;
        const key = `${h.id}:${today}`;
        if (nowMin >= at && nowMin <= at + 120 && !fired[key]) {
          fired[key] = true;
          changed = true;
          void notify(`${h.emoji} ${h.name}`, h.reminderMinutes === 0 ? `Agora (${h.time})` : `Começa às ${h.time}`);
        }
      }
      if (changed) {
        // guarda só os disparos de hoje para o objeto não crescer para sempre
        const keep = Object.fromEntries(Object.entries(fired).filter(([k]) => k.endsWith(`:${today}`)));
        try {
          localStorage.setItem(FIRED_KEY, JSON.stringify(keep));
        } catch {
          /* ignora */
        }
      }
    };
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);
}

const signature = (s: AppState) =>
  s.habits.map((h) => `${h.id}:${h.updatedAt}:${h.gcal ? 1 : 0}:${h.syncToCalendar ? 1 : 0}`).join('|') + `#${s.pendingEventDeletes.length}`;

/** Sincroniza ao abrir, ao voltar para o app e alguns segundos depois de editar hábitos. */
export function useAutoSync() {
  const state = useAppState();
  const sig = signature(state);
  const connected = state.google.connected && googleConfigured;
  const lastRun = useRef(0);

  const run = useRef(async () => {
    lastRun.current = Date.now();
    try {
      await syncNow();
    } catch {
      setGoogleState({ lastSyncMessage: 'Sessão do Google expirada: toque em Sincronizar para reconectar.' });
    }
  });

  useEffect(() => {
    if (!connected) return;
    const id = setTimeout(() => void run.current(), 4000);
    return () => clearTimeout(id);
  }, [connected, sig]);

  useEffect(() => {
    if (!connected) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRun.current > 5 * 60_000) void run.current();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [connected]);
}

/** Sincroniza os dados entre aparelhos (Drive): ao abrir, ao voltar para o app ou para a internet, a cada 30 s e 2 s depois de editar. */
export function useAutoDriveSync() {
  const state = useAppState();
  const enabled = state.google.connected && state.google.driveSync && googleConfigured;
  const sig = shareSignature(state);

  const run = useRef(async () => {
    try {
      await driveSyncNow();
    } catch {
      setGoogleState({ lastDriveMessage: 'Não foi possível sincronizar: toque em Sincronizar em Mais → Ajustes para reconectar.' });
    }
  });

  useEffect(() => {
    if (!enabled) return;
    const id = setTimeout(() => void run.current(), 2000);
    return () => clearTimeout(id);
  }, [enabled, sig]);

  useEffect(() => {
    if (!enabled) return;
    const pull = () => {
      if (document.visibilityState === 'visible') void run.current();
    };
    const flush = () => {
      if (document.visibilityState === 'hidden') void run.current(); // ao sair do app, manda o que mudou
    };
    document.addEventListener('visibilitychange', pull);
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('focus', pull);
    window.addEventListener('online', pull);
    const id = setInterval(pull, 30_000);
    return () => {
      document.removeEventListener('visibilitychange', pull);
      document.removeEventListener('visibilitychange', flush);
      window.removeEventListener('focus', pull);
      window.removeEventListener('online', pull);
      clearInterval(id);
    };
  }, [enabled]);
}

/** Mantém o login do Google vivo: renova em segundo plano quando faltam menos de 10 min (ou ao voltar para o app). */
export function useTokenRenewal() {
  const connected = useAppState().google.connected && googleConfigured;
  useEffect(() => {
    if (!connected) return;
    let busy = false;
    const check = async () => {
      if (busy || tokenMsLeft() > 10 * 60_000) return;
      busy = true;
      await renewTokenSilently();
      busy = false;
    };
    void check();
    const id = setInterval(() => void check(), 60_000);
    const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [connected]);
}

/** true enquanto o aparelho tem internet. */
export function useOnline(): boolean {
  const [on, setOn] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const up = () => setOn(true);
    const down = () => setOn(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return on;
}
