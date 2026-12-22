import assert from 'node:assert/strict';
import { test } from 'vitest';
import { TARGETS, checkSeedPassword, report } from '../../scripts/release/check-seed-password.ts';

const PASSWORD = 'not-a-real-password';
const { auth, callback, email } = TARGETS.stage;

/** A stand-in auth server: the form, then `answer` for the posted password. */
function server(answer: () => Response, form: () => Response = () => new Response('form', { headers: { 'set-cookie': 'authorization=abc; Path=/' } })) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (init.method === 'POST') return answer();
    if (url.includes('/authorize?')) return new Response(null, { status: 302, headers: { location: '/password/authorize' } });
    return form();
  }) as typeof fetch;
  return { calls, fetchImpl, posts: () => calls.filter((c) => c.init.method === 'POST') };
}
const redirect = (location: string) => () => new Response(null, { status: 302, headers: { location } });
const run = (s: ReturnType<typeof server>) => checkSeedPassword('stage', PASSWORD, { fetchImpl: s.fetchImpl, pauseMs: 0 });

test('a redirect to the app with a code means the password works, and the app is never called', async () => {
  const s = server(redirect(`${callback}?code=c&state=s`));
  assert.deepEqual(await run(s), { result: 'ok' });
  assert.ok(s.calls.every((c) => new URL(c.url).origin === auth));
  const post = s.posts()[0];
  assert.equal(new URLSearchParams(String(post.init.body)).get('email'), email);
  assert.match((post.init.headers as Record<string, string>).cookie, /authorization=abc/);
});

test('the sign-in is started with PKCE, and a refusal to start it is named', async () => {
  const s = server(redirect(`${callback}?code=c`));
  await run(s);
  const query = new URL(s.calls[0].url).searchParams;
  assert.equal(query.get('code_challenge_method'), 'S256');
  assert.match(query.get('code_challenge') ?? '', /^[A-Za-z0-9_-]{43}$/);

  const refused = server(redirect(callback), redirect(`${callback}?error=invalid_request&error_description=PKCE+is+required`));
  assert.deepEqual(await run(refused), { result: 'unknown', reason: 'auth refused to start the sign-in: PKCE is required' });
  assert.equal(refused.posts().length, 0);
});

test('the passkey card counts as signed in', async () => {
  const s = server(() => new Response('card', { headers: { 'content-location': '/passkeys/card/language' } }));
  assert.deepEqual(await run(s), { result: 'ok' });
});

test('a refused password is sent once only', async () => {
  const s = server(() => new Response('form', { status: 401 }));
  assert.deepEqual(await run(s), { result: 'refused' });
  assert.equal(s.posts().length, 1);
});

test('no answer from auth is tried again and is never called a wrong password', async () => {
  for (const [status, posts] of [[503, 3], [429, 1]]) {
    const s = server(() => new Response('', { status }));
    assert.equal((await run(s)).result, 'unknown');
    assert.equal(s.posts().length, posts, `${status}`);
  }
  const down = server(redirect(callback), () => new Response('', { status: 502 }));
  assert.equal((await run(down)).result, 'unknown');
  assert.equal(down.posts().length, 0);
});

test('a redirect with an error, or to another site, is not a sign-in', async () => {
  assert.equal((await run(server(redirect(`${callback}?error=access_denied`)))).result, 'unknown');
  assert.equal((await run(server(redirect('https://example.com/api/callback?code=c')))).result, 'unknown');
});

test('the message names the secret and the repo; the seed only warns about a refusal', () => {
  const refused = report('stage', 'Al-Ummah-Now/AlUmmahNowCMS', { result: 'refused' });
  assert.equal(refused.exitCode, 1);
  assert.match(refused.line, /^::error::STAGE_SEED_PASSWORD in Al-Ummah-Now\/AlUmmahNowCMS does not match the stage seed accounts; rotate per /);
  const warned = report('qa', 'r', { result: 'refused' }, true);
  assert.equal(warned.exitCode, 0);
  assert.match(warned.line, /^::warning::QA_SEED_PASSWORD/);
  assert.equal(report('qa', 'r', { result: 'unknown', reason: 'x' }, true).exitCode, 1);
});
