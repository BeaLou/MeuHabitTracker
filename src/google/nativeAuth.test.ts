import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

// localStorage mínimo para os testes em Node
const store = new Map<string, string>();
(globalThis as { localStorage?: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
} as Storage;

const { exchangeCode, refreshAccessToken, revokeRefreshToken, hasRefreshToken } = await import('./nativeAuth');
const { readRefresh, readToken, saveRefresh } = await import('./tokens');

const reply = (body: unknown): typeof fetch => (async () => ({ json: async () => body })) as unknown as typeof fetch;
const spy = (body: unknown) => {
  const calls: { url: string; body: string }[] = [];
  const f = (async (url: string, init: { body?: string }) => {
    calls.push({ url, body: init.body ?? '' });
    return { json: async () => body };
  }) as unknown as typeof fetch;
  return { f, calls };
};

beforeEach(() => store.clear());

test('exchangeCode guarda access e refresh token e envia o PKCE', async () => {
  const { f, calls } = spy({ access_token: 'AT', refresh_token: 'RT', expires_in: 3600 });
  await exchangeCode('code123', 'verifier456', f);
  assert.equal(readToken()?.value, 'AT');
  assert.equal(readRefresh(), 'RT');
  assert.equal(calls[0].url, 'https://oauth2.googleapis.com/token');
  const q = new URLSearchParams(calls[0].body);
  assert.deepEqual([q.get('grant_type'), q.get('code'), q.get('code_verifier')], ['authorization_code', 'code123', 'verifier456']);
});

test('exchangeCode com erro do Google lança mensagem útil e não guarda nada', async () => {
  await assert.rejects(exchangeCode('c', 'v', reply({ error: 'invalid_grant', error_description: 'Bad Request' })), /Bad Request/);
  assert.equal(readToken(), null);
  assert.equal(hasRefreshToken(), false);
});

test('refreshAccessToken renova sem popup e mantém o refresh token', async () => {
  saveRefresh('RT');
  const { f, calls } = spy({ access_token: 'NEW', expires_in: 3599 });
  assert.equal(await refreshAccessToken(f), true);
  assert.equal(readToken()?.value, 'NEW');
  assert.equal(readRefresh(), 'RT');
  const q = new URLSearchParams(calls[0].body);
  assert.deepEqual([q.get('grant_type'), q.get('refresh_token')], ['refresh_token', 'RT']);
});

test('refreshAccessToken: invalid_grant apaga o refresh token; falha de rede não', async () => {
  saveRefresh('RT');
  assert.equal(await refreshAccessToken(reply({ error: 'invalid_grant' })), false);
  assert.equal(readRefresh(), null);
  saveRefresh('RT2');
  const offline = (async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
  assert.equal(await refreshAccessToken(offline), false);
  assert.equal(readRefresh(), 'RT2');
  store.clear();
  assert.equal(await refreshAccessToken(reply({})), false); // sem refresh token
});

test('revokeRefreshToken apaga localmente e avisa o Google', async () => {
  saveRefresh('R/T');
  const { f, calls } = spy({});
  await revokeRefreshToken(f);
  assert.equal(readRefresh(), null);
  assert.equal(calls[0].url, 'https://oauth2.googleapis.com/revoke?token=R%2FT');
});
