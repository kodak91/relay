import { createHmac, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { env as processEnv } from 'node:process';

const PATH = '/api/workspace-reader';
const PRODUCTION_HOST = 'relay-theta-livid.vercel.app';
const COOKIE = '__Host-relay_workspace_reader';
const DAY = 86400;
const TTL = 7 * DAY;
const LIMIT = 60;
const TEXT_MAX = 2000;
const MAX_REPLIES = 10;

function settings(env) {
  const projectId = env.RELAY_READER_PROJECT_ID?.trim();
  const key = env.RELAY_READER_ACCESS_KEY;
  if (env.VERCEL_ENV !== 'production' || !/^[a-zA-Z0-9_-]{1,128}$/.test(projectId || '')
      || !/^[a-f0-9]{64}$/.test(key || '') || !env.FIREBASE_SERVICE_ACCOUNT) return null;
  return { projectId, key, credential: env.FIREBASE_SERVICE_ACCOUNT };
}

const equal = (a, b) => typeof a === 'string' && typeof b === 'string'
  && a.length === b.length && /^[a-z0-9]+$/.test(a) && /^[a-z0-9]+$/.test(b)
  && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const sign = (config, expiry) => createHmac('sha256', Buffer.from(config.key, 'hex'))
  .update(`relay-workspace-reader:v1:${config.projectId}:${expiry}`).digest('hex');

function hasSession(req, config, now) {
  const matching = (req.headers.cookie || '').split(';').map(v => v.trim())
    .filter(v => v.startsWith(`${COOKIE}=`));
  if (matching.length !== 1) return false;
  const match = /^([0-9]{10})\.([a-f0-9]{64})$/.exec(matching[0].slice(COOKIE.length + 1));
  return Boolean(match && Number(match[1]) > now && Number(match[1]) <= now + TTL
    && equal(match[2], sign(config, match[1])));
}

const escape = value => String(value).replace(/[&<>"']/g, c =>
  ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);

function text(value, max = TEXT_MAX) {
  if (typeof value !== 'string') return '';
  return value.slice(0, max * 4)
    .replace(/\[([^\]\n]*)\]\((?:https?:\/\/|gs:\/\/)[^)\n]*\)/gi, '$1')
    .replace(/(?:https?:\/\/|ftp:\/\/|gs:\/\/|blob:|www\.)[^\s<>"']+/gi, '[링크 생략]')
    .replace(/\\{1,2}labangba[^\r\n]*/gi, '[내부 경로 생략]')
    .slice(0, max).trim();
}

function iso(value) {
  const date = typeof value?.toDate === 'function' ? value.toDate() : new Date(value ?? NaN);
  return Number.isFinite(date.getTime()) ? date.toISOString() : '';
}

export function projectTranscript(docs) {
  return docs.slice(0, LIMIT).flatMap(doc => {
    const raw = doc.data();
    const message = {
      id: doc.id,
      at: iso(raw.createdAt),
      name: text(raw.senderName, 100),
      type: text(raw.type, 40),
      body: text(raw.text || raw.title),
      replies: (Array.isArray(raw.thread) ? raw.thread : []).slice(-MAX_REPLIES).map(reply => ({
        at: iso(reply?.ts),
        name: text(reply?.senderName, 100),
        body: text(reply?.text),
      })).filter(reply => reply.body),
    };
    return message.at && (message.body || message.replies.length) ? [message] : [];
  });
}

async function readMessages({ projectId, credential }, now) {
  const [{ getApps, initializeApp, cert }, { getFirestore, Timestamp }] = await Promise.all([
    import('firebase-admin/app'), import('firebase-admin/firestore'),
  ]);
  const app = getApps().find(item => item.name === 'relay-workspace-reader')
    ?? initializeApp({ credential: cert(JSON.parse(credential)) }, 'relay-workspace-reader');
  return queryTranscript(getFirestore(app), projectId, now, ms => Timestamp.fromMillis(ms));
}

export async function queryTranscript(db, projectId, now, toTimestamp) {
  const snapshot = await db.collection('projects').doc(projectId).collection('messages')
    .where('createdAt', '>=', toTimestamp((now - 14 * DAY) * 1000))
    .where('createdAt', '<=', toTimestamp(now * 1000))
    .orderBy('createdAt', 'desc')
    .select('createdAt', 'senderName', 'type', 'text', 'title', 'thread')
    .limit(LIMIT)
    .get();
  return projectTranscript(snapshot.docs);
}

const layout = body => `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Relay · 읽기 전용</title></head>
<body><main><h1>Relay · 읽기 전용</h1>${body}</main></body></html>`;
const login = error => layout(`${error ? '<p role="alert">접근 키를 확인해 주세요.</p>' : ''}
<form method="post" action="${PATH}"><label for="access-key">접근 키</label>
<input id="access-key" name="accessKey" type="password" autocomplete="current-password" required maxlength="64">
<button type="submit">열기</button></form>`);
const render = messages => layout(`<p>최근 14일 · 최대 ${LIMIT}개 메시지 · 첨부 및 링크 미표시</p>${messages.length
  ? messages.map(m => `<article><h2>${escape(m.name)} · ${escape(m.type)} · ${escape(m.at)}</h2>
  <pre>${escape(m.body)}</pre>${m.replies.map(reply =>
    `<blockquote><p>${escape(reply.name)} ${escape(reply.at)}</p><pre>${escape(reply.body)}</pre></blockquote>`,
  ).join('')}<small>메시지 ID: ${escape(m.id)}</small></article>`).join('')
  : '<p>표시할 최근 대화가 없습니다.</p>'}`);

export function createHandler({ env = processEnv, read = readMessages, time = Date.now } = {}) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    const send = (status, html) => res.status(status).setHeader('Content-Type','text/html; charset=utf-8').send(html);
    const config = settings(env);
    if (!config || req.headers.host !== PRODUCTION_HOST) return send(404, 'Not found');
    if (req.method !== 'POST' && req.method !== 'GET') {
      res.setHeader('Allow', 'GET, POST');
      return send(405, 'Method not allowed');
    }
    const now = Math.floor(time() / 1000);
    if (req.method === 'POST') {
      if (req.headers.origin !== `https://${PRODUCTION_HOST}`
        || req.headers['content-type']?.split(';')[0].trim() !== 'application/x-www-form-urlencoded')
        return send(403, 'Forbidden');
      const provided = typeof req.body === 'string'
        ? new URLSearchParams(req.body).get('accessKey') : req.body?.accessKey;
      if (!equal(provided, config.key)) return send(401, login(true));
      const expiry = now + TTL;
      res.setHeader('Set-Cookie', `${COOKIE}=${expiry}.${sign(config, expiry)}; Path=/; Max-Age=${TTL}; HttpOnly; Secure; SameSite=Strict`);
      res.setHeader('Location', PATH);
      return send(303, '');
    }
    if (!hasSession(req, config, now)) return send(200, login(false));
    try {
      return send(200, render(await read(config, now)));
    } catch {
      return send(503, layout('<p>지금은 대화를 불러올 수 없습니다.</p>'));
    }
  };
}

export default createHandler();
