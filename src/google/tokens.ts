/** Guarda os tokens do Google neste aparelho (localStorage). */

// calendar.events: hábitos <-> eventos. drive.appdata: pasta privada do app no Drive (sync entre aparelhos).
export const SCOPE = 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/drive.appdata';

const ACCESS_KEY = 'ritmo:gtoken';
const REFRESH_KEY = 'ritmo:grefresh';
const OAUTH_KEY = 'ritmo:oauth';

export interface StoredToken {
  value: string;
  expiresAt: number;
}

export function readToken(): StoredToken | null {
  try {
    const raw = localStorage.getItem(ACCESS_KEY);
    if (!raw) return null;
    const t = JSON.parse(raw) as StoredToken;
    return t.expiresAt - 60_000 > Date.now() ? t : null;
  } catch {
    return null;
  }
}

export function saveToken(t: StoredToken | null) {
  try {
    if (t) localStorage.setItem(ACCESS_KEY, JSON.stringify(t));
    else localStorage.removeItem(ACCESS_KEY);
  } catch {
    /* ignora */
  }
}

export function readRefresh(): string | null {
  try {
    return localStorage.getItem(REFRESH_KEY);
  } catch {
    return null;
  }
}

export function saveRefresh(token: string | null) {
  try {
    if (token) localStorage.setItem(REFRESH_KEY, token);
    else localStorage.removeItem(REFRESH_KEY);
  } catch {
    /* ignora */
  }
}

/** Dados do login em andamento (sobrevivem se o Android recriar o app enquanto o navegador está aberto). */
export interface OAuthSession {
  verifier: string;
  state: string;
}

export function readOAuthSession(): OAuthSession | null {
  try {
    const raw = localStorage.getItem(OAUTH_KEY);
    return raw ? (JSON.parse(raw) as OAuthSession) : null;
  } catch {
    return null;
  }
}

export function saveOAuthSession(s: OAuthSession | null) {
  try {
    if (s) localStorage.setItem(OAUTH_KEY, JSON.stringify(s));
    else localStorage.removeItem(OAUTH_KEY);
  } catch {
    /* ignora */
  }
}
