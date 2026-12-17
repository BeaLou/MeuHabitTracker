/**
 * Login do Google no APK. O Google bloqueia login dentro de WebView, então o fluxo abre o navegador do celular
 * (OAuth 2.0 com PKCE), volta para o app por um link `com.bealou.ritmo://oauth` e troca o código por um
 * access token + refresh token. Com o refresh token o app renova o acesso sozinho, sem popup e sem o limite de 1 hora.
 */
import { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, OAUTH_REDIRECT } from './config';
import { buildAuthUrl, codeChallenge, parseCallback, randomString } from './pkce';
import { SCOPE, readOAuthSession, readRefresh, saveOAuthSession, saveRefresh, saveToken } from './tokens';

const CLIENT_ID = GOOGLE_CLIENT_ID;
const CLIENT_SECRET = GOOGLE_CLIENT_SECRET;
const REDIRECT_URI = OAUTH_REDIRECT;
export const DEEP_LINK = 'com.bealou.ritmo://oauth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

type FetchFn = typeof fetch;

interface TokenReply {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

async function postToken(params: Record<string, string>, fetchFn: FetchFn): Promise<TokenReply> {
  const res = await fetchFn(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...(CLIENT_SECRET ? { client_secret: CLIENT_SECRET } : {}), ...params }).toString(),
  });
  return (await res.json()) as TokenReply;
}

/** Troca o código do login por tokens e guarda no aparelho. */
export async function exchangeCode(code: string, verifier: string, fetchFn: FetchFn = fetch): Promise<void> {
  const r = await postToken(
    { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: REDIRECT_URI },
    fetchFn,
  );
  if (!r.access_token) throw new Error(r.error_description ?? r.error ?? 'O Google não devolveu o acesso.');
  saveToken({ value: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 });
  if (r.refresh_token) saveRefresh(r.refresh_token);
}

/** Renova o access token com o refresh token. false = precisa entrar de novo (refresh token revogado/expirado). */
export async function refreshAccessToken(fetchFn: FetchFn = fetch): Promise<boolean> {
  const refresh = readRefresh();
  if (!refresh) return false;
  try {
    const r = await postToken({ grant_type: 'refresh_token', refresh_token: refresh }, fetchFn);
    if (r.access_token) {
      saveToken({ value: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 });
      return true;
    }
    if (r.error === 'invalid_grant') saveRefresh(null); // revogado, ou expirou (apps em "Teste" no Google duram 7 dias)
    return false;
  } catch {
    return false; // sem internet: tenta de novo depois, sem apagar nada
  }
}

export function hasRefreshToken(): boolean {
  return readRefresh() !== null;
}

export async function revokeRefreshToken(fetchFn: FetchFn = fetch): Promise<void> {
  const refresh = readRefresh();
  saveRefresh(null);
  if (!refresh) return;
  try {
    await fetchFn(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refresh)}`, { method: 'POST' });
  } catch {
    /* ignora */
  }
}

/* ---------------- login pelo navegador do celular ---------------- */

let pending: { resolve: () => void; reject: (e: Error) => void } | null = null;

/** Abre o login do Google no navegador e espera o retorno do app. Precisa vir de um toque do usuário. */
export async function nativeLogin(): Promise<void> {
  if (!CLIENT_ID) throw new Error('Defina VITE_GOOGLE_CLIENT_ID para usar o Google (veja o README).');
  const verifier = randomString(64);
  const state = randomString(24);
  saveOAuthSession({ verifier, state });
  const url = buildAuthUrl({ clientId: CLIENT_ID, redirectUri: REDIRECT_URI, scope: SCOPE, challenge: await codeChallenge(verifier), state });
  const done = new Promise<void>((resolve, reject) => {
    pending = { resolve, reject };
  });
  const { Browser } = await import('@capacitor/browser');
  await Browser.open({ url });
  return done;
}

/** Trata o link de retorno. Devolve true se era do login. */
export async function handleNativeCallback(url: string): Promise<boolean> {
  const cb = parseCallback(url, DEEP_LINK);
  if (!cb) return false;
  const waiting = pending;
  pending = null;
  try {
    try {
      const { Browser } = await import('@capacitor/browser');
      await Browser.close();
    } catch {
      /* no Android o navegador já fecha sozinho */
    }
    const session = readOAuthSession();
    saveOAuthSession(null);
    if (cb.error) throw new Error(cb.error === 'access_denied' ? 'Login cancelado.' : `O Google recusou o login (${cb.error}).`);
    if (!cb.code || !session || cb.state !== session.state) throw new Error('Retorno do login inválido. Tente de novo.');
    await exchangeCode(cb.code, session.verifier);
    const { setGoogleState } = await import('../actions'); // import tardio: mantém este módulo testável fora do navegador
    setGoogleState({ connected: true });
    waiting?.resolve();
  } catch (e) {
    waiting?.reject(e instanceof Error ? e : new Error('Falha no login do Google.'));
  }
  return true;
}

/** Liga os ouvintes do APK: retorno do login e fechamento do navegador sem concluir. Chamado uma vez ao abrir o app. */
export async function initNativeAuth(): Promise<void> {
  const [{ App }, { Browser }] = await Promise.all([import('@capacitor/app'), import('@capacitor/browser')]);
  await App.addListener('appUrlOpen', (e) => void handleNativeCallback(e.url));
  await Browser.addListener('browserFinished', () => {
    // o retorno chega um instante depois de o navegador fechar; se não chegou, a pessoa cancelou
    setTimeout(() => {
      if (!pending) return;
      pending.reject(new Error('Login cancelado.'));
      pending = null;
    }, 1500);
  });
  const launch = await App.getLaunchUrl();
  if (launch?.url) await handleNativeCallback(launch.url);
}
