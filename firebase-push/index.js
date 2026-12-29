// Relay 폰 푸시 — 앱이 꺼져 있어도 알림이 오도록 서버에서 FCM 으로 보낸다.
//
//   notifications/{uid}/items 생성  → 그 사람에게 (멘션·배정·지정 컨펌·댓글·처리 결과)
//   projects/{pid}/messages 생성    → 팀 전체/팀장에게 (공지·보고·투표·대상 미지정 컨펌 등)
//
// 기기 토큰은 앱의 [알림 관리 > 설정 > 폰 알림] 버튼이 users/{uid}.pushDevices 에 저장한다.
// 배포: firebase deploy --config firebase.push.json --only functions:push --project relay-a5af8

const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldPath, FieldValue } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { logger } = require('firebase-functions');
const {
  TEAM_MESSAGES, wantsCategory, deviceTokens, teamRecipients, teamPayload, notificationPayload,
} = require('./rules');

initializeApp();
const db = getFirestore();

const OPTIONS = { region: 'asia-northeast3', memory: '256MiB', maxInstances: 5 };
const DEAD_TOKEN = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

// targets: [{ uid, deviceId, token }]
async function send(targets, payload) {
  // FCM 멀티캐스트는 한 번에 500개까지
  for (let i = 0; i < targets.length; i += 500) {
    const chunk = targets.slice(i, i + 500);
    const { responses, failureCount } = await getMessaging().sendEachForMulticast({
      tokens: chunk.map((t) => t.token),
      data: payload, // 표시는 public/sw.js 가 한다 (값은 모두 문자열)
      webpush: { headers: { Urgency: 'high', TTL: '86400' } },
    });
    if (!failureCount) continue;

    await Promise.all(responses.map((r, j) => {
      if (r.success) return null;
      const { uid, deviceId } = chunk[j];
      if (!DEAD_TOKEN.has(r.error?.code)) {
        logger.warn('push failed', { uid, code: r.error?.code });
        return null;
      }
      // 앱 삭제·권한 해제로 죽은 토큰은 정리한다
      return db.doc(`users/${uid}`).update(new FieldPath('pushDevices', deviceId), FieldValue.delete());
    }));
  }
}

exports.pushOnNotification = onDocumentCreated(
  { ...OPTIONS, document: 'notifications/{uid}/items/{itemId}' },
  async (event) => {
    const item = event.data?.data();
    if (!item) return;
    const { uid } = event.params;
    const user = (await db.doc(`users/${uid}`).get()).data();
    if (!user || !wantsCategory(user, item.category)) return;
    await send(deviceTokens(user).map((d) => ({ uid, ...d })), notificationPayload(item));
  },
);

exports.pushOnMessage = onDocumentCreated(
  { ...OPTIONS, document: 'projects/{projectId}/messages/{messageId}' },
  async (event) => {
    const message = event.data?.data();
    if (!message || !TEAM_MESSAGES[message.type]) return;
    const { projectId, messageId } = event.params;
    const project = (await db.doc(`projects/${projectId}`).get()).data();
    if (!project?.memberUids?.length) return;

    const snaps = await db.getAll(...project.memberUids.map((uid) => db.doc(`users/${uid}`)));
    const users = Object.fromEntries(snaps.filter((s) => s.exists).map((s) => [s.id, s.data()]));
    const targets = teamRecipients(message, project, users)
      .flatMap((uid) => deviceTokens(users[uid]).map((d) => ({ uid, ...d })));
    await send(targets, teamPayload(message, project, projectId, messageId));
  },
);
