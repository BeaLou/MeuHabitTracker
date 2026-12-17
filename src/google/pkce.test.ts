import assert from 'node:assert/strict';
import { test } from 'node:test';
import { base64url, buildAuthUrl, codeChallenge, parseCallback, randomString } from './pkce';

test('codeChallenge confere com o exemplo da RFC 7636', async () => {
  assert.equal(await codeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
});

test('base64url e randomString usam só caracteres seguros e têm tamanho de PKCE', () => {
  assert.equal(base64url(new Uint8Array([251, 255, 254])), '-__-');
  const v = randomString(64);
  assert.match(v, /^[A-Za-z0-9_-]+$/);
  assert.ok(v.length >= 43 && v.length <= 128);
  assert.notEqual(randomString(), randomString());
});

test('buildAuthUrl pede código + PKCE + refresh token', () => {
  const u = new URL(buildAuthUrl({ clientId: 'cid', redirectUri: 'https://x/y.html', scope: 'a b', challenge: 'ch', state: 'st' }));
  assert.equal(u.origin + u.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  const q = u.searchParams;
  assert.deepEqual(
    [q.get('client_id'), q.get('redirect_uri'), q.get('response_type'), q.get('scope'), q.get('code_challenge'), q.get('code_challenge_method'), q.get('state'), q.get('access_type'), q.get('prompt')],
    ['cid', 'https://x/y.html', 'code', 'a b', 'ch', 'S256', 'st', 'offline', 'consent'],
  );
});

test('parseCallback lê código/estado/erro e ignora outras URLs', () => {
  const p = 'com.bealou.ritmo://oauth';
  assert.deepEqual(parseCallback(`${p}?code=4%2F0abc&state=xyz&scope=s`, p), { code: '4/0abc', state: 'xyz', error: null });
  assert.deepEqual(parseCallback(`${p}?error=access_denied&state=xyz`, p), { code: null, state: 'xyz', error: 'access_denied' });
  assert.deepEqual(parseCallback(p, p), { code: null, state: null, error: null });
  assert.equal(parseCallback('https://outro.site/?code=1', p), null);
});
