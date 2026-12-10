import { getAccessToken } from '../google/auth';
import { driveSyncNow, useDriveStatus } from '../google/drive';
import { shareSignature } from '../core/merge';
import type { AppState } from '../core/types';
import { useNow, useOnline } from '../hooks';

const ago = (ms: number) => {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  return `há ${Math.floor(min / 60)} h`;
};

/** Selo no topo: mostra se este aparelho está em dia com os outros e deixa sincronizar com um toque. */
export function SyncBadge({ state }: { state: AppState }) {
  const st = useDriveStatus();
  const online = useOnline();
  const now = useNow(15_000);
  if (!state.google.connected || !state.google.driveSync) return null;

  const pending = st.syncedSig !== null && st.syncedSig !== shareSignature(state);
  const last = state.google.lastDriveSyncAt;
  let tone: 'ok' | 'busy' | 'warn' | 'bad' = 'ok';
  let text: string;
  if (!online) { tone = 'warn'; text = 'Offline'; }
  else if (st.phase === 'syncing') { tone = 'busy'; text = 'Sincronizando…'; }
  else if (st.phase === 'error') { tone = 'bad'; text = 'Reconectar'; }
  else if (pending) { tone = 'warn'; text = 'Pendente'; }
  else { text = last ? `Sincronizado ${ago(now - last)}` : 'Sincronizar'; }

  const tap = async () => {
    try {
      if (st.phase === 'error') await getAccessToken(true); // reconectar precisa de um toque (abre o login)
      await driveSyncNow();
    } catch {
      /* o selo já mostra o erro */
    }
  };

  return (
    <button className={`sync-badge ${tone}`} onClick={() => void tap()} disabled={st.phase === 'syncing'} aria-label={`Sincronização: ${text}. Toque para sincronizar agora.`} title={st.error ?? undefined}>
      <i aria-hidden="true" />
      {text}
    </button>
  );
}
