/**
 * Does this repo's seed password still sign in the seed accounts? (#763)
 *
 *   SEED_PASSWORD=… node --experimental-strip-types scripts/release/check-seed-password.ts --env stage [--warn-only]
 *
 * AlUmmahNow, AlUmmahNowCMS and AlUmmahNowUI each keep a copy of STAGE_SEED_PASSWORD and
 * QA_SEED_PASSWORD. When one copy differs, that repo's E2E fails many minutes into a release with
 * sign-in errors that look like product bugs. This signs in one seed account over HTTP (one
 * attempt with the password, no browser) and says which secret is wrong within seconds.
 * The same file is in the three repos: it has no imports, keep it that way.
 *
 * Exit 1: the password is refused, or auth could not be asked. `--warn-only` (the seed workflow)
 * turns a refusal into a warning: after a rotation the seed is what resets the accounts.
 * The password is never printed. QA and stage only.
 * Rotation: AlUmmahNow docs/operations/seed-passwords.md
 */

export type SeedEnv = 'qa' | 'stage';
export type Outcome = { result: 'ok' } | { result: 'refused' } | { result: 'unknown'; reason: string; locked?: true };

/** The videos web client of each env. Its callback is never visited, so no app session is made. */
export const TARGETS: Record<SeedEnv, { auth: string; clientId: string; callback: string; email: string }> = {
  qa: {
    auth: 'https://auth.qa.alummahnow.net',
    clientId: 'e0de3c30-0304-4ac4-86d6-1e185dec0439',
    callback: 'https://videos.qa.alummahnow.net/api/callback',
    email: 'qa-viewer@delivered.resend.dev',
  },
  stage: {
    auth: 'https://auth.stage.alummahnow.net',
    clientId: 'f0de3c30-0304-4ac4-86d6-1e185dec0439',
    callback: 'https://videos.stage.alummahnow.net/api/callback',
    email: 'qa-viewer@e2e.alummahnow.net',
  },
};

export const secretName = (env: SeedEnv): string => (env === 'stage' ? 'STAGE_SEED_PASSWORD' : 'QA_SEED_PASSWORD');

const MAX_HOPS = 8;
const TIMEOUT_MS = 15_000;

/** Stage takes this client only with PKCE (S256). The code is never exchanged, so the verifier is not kept. */
async function pkceChallenge(): Promise<string> {
  const verifier = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  return btoa(String.fromCharCode(...hash)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** One sign-in attempt, up to the redirect that would carry the code to the app. */
export async function trySignIn(env: SeedEnv, password: string, fetchImpl: typeof fetch = fetch): Promise<Outcome> {
  const target = TARGETS[env];
  const cookies = new Map<string, string>();
  const step = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const response = await fetchImpl(url, {
      ...init,
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { ...(init.headers as Record<string, string>), cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') },
    });
    for (const header of response.headers.getSetCookie()) {
      const pair = header.split(';')[0];
      const at = pair.indexOf('=');
      if (at > 0) cookies.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
    }
    return response;
  };
  /** Follows redirects on the auth host only; anything else is where the sign-in ends. */
  const follow = async (first: Response, from: string): Promise<{ response: Response; left: URL | null }> => {
    let response = first;
    let url = from;
    for (let hop = 0; hop < MAX_HOPS && response.status >= 300 && response.status < 400; hop++) {
      const next = new URL(response.headers.get('location') ?? '', url);
      if (next.origin !== target.auth) return { response, left: next };
      url = next.href;
      response = await step(url);
    }
    return { response, left: null };
  };

  const authorize = new URL('/authorize', target.auth);
  authorize.search = new URLSearchParams({
    client_id: target.clientId,
    redirect_uri: target.callback,
    response_type: 'code',
    state: crypto.randomUUID(),
    code_challenge: await pkceChallenge(),
    code_challenge_method: 'S256',
  }).toString();
  const form = await follow(await step(authorize.href), authorize.href);
  const refusal = form.left?.searchParams.get('error_description') ?? form.left?.searchParams.get('error');
  if (refusal) return { result: 'unknown', reason: `auth refused to start the sign-in: ${refusal}` };
  if (form.left || form.response.status !== 200) {
    return { result: 'unknown', reason: `the sign-in page answered ${form.response.status}` };
  }

  const submit = `${target.auth}/password/authorize`;
  const posted = await step(submit, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: target.auth },
    body: new URLSearchParams({ email: target.email, password }).toString(),
  });
  if (posted.status === 401) return { result: 'refused' };
  if (posted.status === 429) return { result: 'unknown', reason: `${target.email} is locked after too many attempts, try again later`, locked: true };
  const done = await follow(posted, submit);
  if (done.left) {
    const callback = new URL(target.callback);
    const arrived = done.left.origin === callback.origin && done.left.pathname === callback.pathname;
    if (arrived && done.left.searchParams.get('code')) return { result: 'ok' };
    return { result: 'unknown', reason: `the sign-in ended at ${done.left.origin}${done.left.pathname} without a code` };
  }
  // Auth's "add a passkey" card is shown only after the password was accepted
  if (done.response.status === 200 && done.response.headers.get('content-location') === '/passkeys/card/language') return { result: 'ok' };
  return { result: 'unknown', reason: `the password form answered ${done.response.status}` };
}

/** Asks again only when auth gave no answer: a refused or locked account is never tried twice. */
export async function checkSeedPassword(
  env: SeedEnv,
  password: string,
  { fetchImpl = fetch, pauseMs = 5000, attempts = 3 }: { fetchImpl?: typeof fetch; pauseMs?: number; attempts?: number } = {},
): Promise<Outcome> {
  let outcome: Outcome = { result: 'unknown', reason: 'not asked' };
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      outcome = await trySignIn(env, password, fetchImpl);
    } catch (error) {
      outcome = { result: 'unknown', reason: error instanceof Error ? `${error.name}: ${error.message}` : 'request failed' };
    }
    if (outcome.result !== 'unknown' || outcome.locked) return outcome;
    if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, pauseMs));
  }
  return outcome;
}

/** What the run says and whether it stops. */
export function report(env: SeedEnv, repo: string, outcome: Outcome, warnOnly = false): { line: string; exitCode: 0 | 1 } {
  const name = secretName(env);
  if (outcome.result === 'ok') return { line: `${name} signs in the ${env} seed accounts.`, exitCode: 0 };
  if (outcome.result === 'refused') {
    const what = `${name} in ${repo} does not match the ${env} seed accounts`;
    return warnOnly
      ? { line: `::warning::${what}. Expected right after a rotation: the seed resets them where it can.`, exitCode: 0 }
      : { line: `::error::${what}; rotate per AlUmmahNow docs/operations/seed-passwords.md`, exitCode: 1 };
  }
  return { line: `::error::Could not check ${name}: ${outcome.reason} (${TARGETS[env].auth})`, exitCode: 1 };
}

async function main(): Promise<void> {
  const env = process.argv[process.argv.indexOf('--env') + 1];
  if (env !== 'qa' && env !== 'stage') throw new Error('--env must be qa or stage');
  const password = process.env.SEED_PASSWORD ?? '';
  const repo = process.env.GITHUB_REPOSITORY ?? 'this repo';
  if (!password) {
    process.stdout.write(`::error::${secretName(env)} is not set in ${repo}\n`);
    process.exitCode = 1;
    return;
  }
  const { line, exitCode } = report(env, repo, await checkSeedPassword(env, password), process.argv.includes('--warn-only'));
  process.stdout.write(`${line}\n`);
  process.exitCode = exitCode;
}

if (process.argv[1]?.endsWith('check-seed-password.ts')) await main();
