import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, projectTranscript, queryTranscript } from '../api/workspace-reader.js';

const host = 'relay-theta-livid.vercel.app';
const when = Date.parse('2026-12-03T10:00:00Z');
const key = '91'.repeat(32); // Synthetic fixture, never a production access key.
const env = { VERCEL_ENV: 'production', FIREBASE_SERVICE_ACCOUNT: 'test-only',
  RELAY_READER_PROJECT_ID: 'hs-123', RELAY_READER_ACCESS_KEY: key };
const request = (method = 'GET', options = {}) => ({
  ...options, method, headers: { host, ...options.headers },
});
const form = (accessKey, custom = {}) => request('POST', {
  body: new URLSearchParams({ accessKey }).toString(),
  headers: { origin: 'https://' + host, 'content-type': 'application/x-www-form-urlencoded', ...custom },
});
async function invoke(handler, req) {
  const output = { headers: {} };
  await handler(req, {
    setHeader(k, v) { output.headers[k] = v; return this; },
    status(v) { output.status = v; return this; },
    send(v) { output.body = v; return this; },
  });
  return output;
}

test('missing config, preview and wrong host all fail closed', async () => {
  for (const [e, req] of [
    [{ ...env, RELAY_READER_PROJECT_ID: '' }, request()],
    [{ ...env, VERCEL_ENV: 'preview' }, request()],
    [{ ...env, RELAY_READER_ACCESS_KEY: 'weak' }, request()],
    [env, request('GET', { headers: { host: 'another.vercel.app' } })],
  ]) {
    assert.equal((await invoke(createHandler({ env: e, read: () => assert.fail('must not read') }), req)).status, 404);
  }
});

test('no DB access from unauthenticated, cross-origin, query credentials or unsupported methods', async () => {
  const h = createHandler({ env, time: () => when, read: () => assert.fail('must not read') });
  const anon = await invoke(h, request('GET', { query: { accessKey: key, project: 'other' } }));
  assert.match(anon.body, /type="password"/);
  assert.match(anon.headers['Cache-Control'], /no-store/);
  assert.equal((await invoke(h, form('21'.repeat(32)))).status, 401);
  assert.equal((await invoke(h, form(key, { origin: 'https://other.example' }))).status, 403);
  assert.equal((await invoke(h, request('PUT'))).status, 405);
  assert.equal((await invoke(h, request('DELETE'))).status, 405);
});

test('verified session is project-bound, expires, and is revoked when key rotates', async () => {
  let hits = 0;
  const read = async ({ projectId }) => {
    hits++;
    assert.equal(projectId, 'hs-123');
    return [{ id: 'msg-1', at: '2026-12-02', name: '테스트', type: 'approval', body: '<script>alert(1)</script>', replies: [] }];
  };
  const h = createHandler({ env, time: () => when, read });
  const login = await invoke(h, form(key));
  assert.equal(login.status, 303);
  assert.equal(login.headers.Location, '/api/workspace-reader');
  const cookie = login.headers['Set-Cookie'];
  assert.match(cookie, /HttpOnly; Secure; SameSite=Strict/);
  assert.equal(cookie.includes(key), false);
  const cookieParam = cookie.split(';')[0];
  const req = request('GET', { headers: { cookie: cookieParam }, query: { project: 'other' } });
  const response = await invoke(h, req);
  assert.match(response.body, /&lt;script&gt;/);
  assert.doesNotMatch(response.body, /<script>/);
  assert.equal(hits, 1);
  const dup = request('GET', { headers: { cookie: cookieParam + '; ' + cookieParam } });
  assert.match((await invoke(h, dup)).body, /type="password"/);
  assert.match((await invoke(h, request('GET', { headers: { cookie: cookieParam.slice(0, -1) + 'x' } }))).body, /type="password"/);
  for (const opts of [
    { env: { ...env, RELAY_READER_ACCESS_KEY: '42'.repeat(32) }, time: () => when },
    { env: { ...env, RELAY_READER_PROJECT_ID: 'other' }, time: () => when },
    { env, time: () => when + 7 * 86400000 },
  ]) assert.match((await invoke(createHandler({ ...opts, read }), req)).body, /type="password"/);
  assert.equal(hits, 1);
});

test('projection includes selected text fields only; strips links, file metadata and internal paths', () => {
  const [m] = projectTranscript([{ id: 'id-from-doc', data: () => ({
    id: 'data-id', senderName: '이름', senderUid: 'private-user-id', type: 'approval',
    createdAt: { toDate: () => new Date(when) },
    text: '[소재](https://example.test/asset) https://example.test/download \\labangba\\internal',
    attachments: [{ url: 'https://example.test/private' }],
    thread: [{ ts: '2026-12-03T10:01:00Z', senderName: '답글 작성자', text: '확인', attachment: 'secret' }],
  }) }]);
  assert.deepEqual(m, { id: 'id-from-doc', at: '2026-12-03T10:00:00.000Z', name: '이름', type: 'approval',
    body: '소재 [링크 생략] [내부 경로 생략]', replies: [{ at: '2026-12-03T10:01:00.000Z', name: '답글 작성자', body: '확인' }] });
});

test('DB operation only queries designated project messages, with a time and row limit', async () => {
  const operations = [];
  const chain = {};
  for (const name of ['collection', 'doc', 'where', 'orderBy', 'select', 'limit']) {
    chain[name] = (...args) => { operations.push([name, ...args]); return chain; };
  }
  chain.get = async () => { operations.push(['get']); return { docs: [] }; };
  await queryTranscript(chain, 'hs-123', when / 1000, ms => ms);
  assert.deepEqual(operations, [
    ['collection', 'projects'], ['doc', 'hs-123'], ['collection', 'messages'],
    ['where', 'createdAt', '>=', when - 14 * 86400000], ['where', 'createdAt', '<=', when],
    ['orderBy', 'createdAt', 'desc'],
    ['select', 'createdAt', 'senderName', 'type', 'text', 'title', 'thread'],
    ['limit', 60], ['get'],
  ]);
});
