import assert from 'node:assert/strict';
import test from 'node:test';
import { loginRateLimit } from '../../server/src/middleware/rateLimit.ts';

type Outcome = 200 | 401;

/** ينفّذ middleware الحدّ بمحاكاة طلب Express ثم يُطلق حدث finish. */
function attempt(ip: string, username: string, outcome: Outcome = 401) {
  const handler = loginRateLimit();
  const headers: Record<string, string> = {};
  let body: unknown = null;
  let nextCalled = false;
  const finishListeners: Array<() => void> = [];

  const res = {
    statusCode: 200,
    setHeader(name: string, value: string) {
      headers[name] = value;
    },
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
      return res;
    },
    on(event: string, listener: () => void) {
      if (event === 'finish') finishListeners.push(listener);
      return res;
    },
  };

  const req = { ip, socket: { remoteAddress: ip }, body: { username } };
  handler(req as never, res as never, () => {
    nextCalled = true;
  });

  if (nextCalled) {
    res.statusCode = outcome;
    for (const listener of finishListeners) listener();
  }
  return { status: res.statusCode, headers, body };
}

test('حدّ الدخول يحظر بعد 8 محاولات فاشلة لنفس الحساب والعنوان', () => {
  const ip = '203.0.113.10';
  for (let index = 0; index < 8; index += 1) {
    assert.equal(attempt(ip, 'admin').status, 401);
  }
  const blocked = attempt(ip, 'admin');
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers['Retry-After']) > 0);
});

test('الدخول الناجح يصفّر عدّاد الحساب', () => {
  const ip = '203.0.113.11';
  for (let index = 0; index < 7; index += 1) attempt(ip, 'teacher');
  assert.equal(attempt(ip, 'teacher', 200).status, 200);
  for (let index = 0; index < 7; index += 1) {
    assert.equal(attempt(ip, 'teacher').status, 401);
  }
  assert.equal(attempt(ip, 'teacher', 200).status, 200);
});

test('سقف عام لكل عنوان شبكة يحدّ تجربة أسماء متعددة', () => {
  const ip = '203.0.113.12';
  for (let user = 0; user < 5; user += 1) {
    for (let index = 0; index < 8; index += 1) attempt(ip, `user-${user}`);
  }
  assert.equal(attempt(ip, 'another-user').status, 429);
});

test('عناوين الشبكة المختلفة لا تتشارك العدّاد', () => {
  for (let index = 0; index < 8; index += 1) attempt('203.0.113.13', 'admin');
  assert.equal(attempt('203.0.113.13', 'admin').status, 429);
  assert.equal(attempt('203.0.113.14', 'admin').status, 401);
});
