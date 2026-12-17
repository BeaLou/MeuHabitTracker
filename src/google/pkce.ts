/** Partes puras do login OAuth 2.0 com PKCE (usado pelo APK, que abre o login no navegador do celular). */

export function base64url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Texto aleatório seguro (43–128 caracteres, como pede o PKCE). */
export function randomString(byteLength = 48): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

export async function codeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

export interface AuthUrlParams {
  clientId: string;
  redirectUri: string;
  scope: string;
  challenge: string;
  state: string;
}

export function buildAuthUrl(p: AuthUrlParams): string {
  const q = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    response_type: 'code',
    scope: p.scope,
    code_challenge: p.challenge,
    code_challenge_method: 'S256',
    state: p.state,
    access_type: 'offline', // devolve o refresh token (login que dura semanas)
    prompt: 'consent', // sem isso o Google não devolve o refresh token de novo
    include_granted_scopes: 'true',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q.toString()}`;
}

export interface Callback {
  code: string | null;
  state: string | null;
  error: string | null;
}

/** Lê o retorno `com.bealou.ritmo://oauth?code=…&state=…`. Devolve null se a URL não é do login. */
export function parseCallback(url: string, prefix: string): Callback | null {
  if (!url.startsWith(prefix)) return null;
  const qs = url.includes('?') ? url.slice(url.indexOf('?') + 1).split('#')[0] : '';
  const q = new URLSearchParams(qs);
  return { code: q.get('code'), state: q.get('state'), error: q.get('error') };
}
