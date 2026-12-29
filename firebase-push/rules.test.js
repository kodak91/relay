const test = require('node:test');
const assert = require('node:assert/strict');
const { wantsCategory, deviceTokens, teamRecipients, teamPayload, notificationPayload } = require('./rules');

const users = {
  boss:   { position: '대표' },
  lead:   { position: '팀장' },
  staff:  { position: '사원' },
  legacy: { role: 'lead' },
  muted:  { position: '팀장', notifPrefs: { featureChat: false, general: false } },
};
const project = { name: '스쿱', memberUids: ['boss', 'lead', 'staff', 'legacy', 'muted', 'ghost'] };

test('대상 없는 컨펌은 보낸 사람을 뺀 팀장급에게만', () => {
  assert.deepEqual(teamRecipients({ type: 'approval', senderUid: 'lead' }, project, users), ['boss', 'legacy']);
});
test('대상이 지정된 컨펌은 개인 알림이 담당하므로 중복으로 보내지 않는다', () => {
  assert.deepEqual(teamRecipients({ type: 'approval', senderUid: 'staff', targetUid: 'boss' }, project, users), []);
});
test('공지는 보낸 사람·멘션된 사람을 뺀 전원', () => {
  assert.deepEqual(
    teamRecipients({ type: 'announce', senderUid: 'boss', mentions: ['staff'] }, project, users), ['lead', 'legacy']);
});
test('일반 채팅과 보관된 워크스페이스는 보내지 않는다', () => {
  assert.deepEqual(teamRecipients({ type: 'text', senderUid: 'boss' }, project, users), []);
  assert.deepEqual(teamRecipients({ type: 'announce', senderUid: 'boss' }, { ...project, status: '보관' }, users), []);
});
test('알림 종류 설정 — 기본값과 끈 항목', () => {
  assert.equal(wantsCategory({}, 'mention'), true);
  assert.equal(wantsCategory({}, 'allThread'), false);
  assert.equal(wantsCategory({}, undefined), true);
  assert.equal(wantsCategory({ notifPrefs: { general: false } }, 'unknown'), false);
});
test('토큰 없는 기기는 제외', () => {
  assert.deepEqual(deviceTokens({ pushDevices: { a: { token: 't' }, b: {} } }), [{ deviceId: 'a', token: 't' }]);
  assert.deepEqual(deviceTokens({}), []);
});
test('FCM data 값은 모두 문자열', () => {
  const payloads = [
    notificationPayload({ title: 'x', projectId: null, messageId: null }),
    teamPayload({ type: 'vote', text: '점심' }, project, 'p', 'm'),
  ];
  for (const p of payloads) for (const v of Object.values(p)) assert.equal(typeof v, 'string');
});
