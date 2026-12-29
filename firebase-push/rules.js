// 누구에게 어떤 푸시를 보낼지 정하는 규칙. Firebase 의존이 없어 단독으로 테스트한다.

// ⚠️ src/hooks/useNotifications.js 의 DEFAULT_NOTIF_PREFS 와 같게 유지
const DEFAULT_PREFS = { general: true, featureChat: true, mention: true, myThread: true, allThread: false };
// ⚠️ src/hooks/useAuth.js 의 LEAD_POSITIONS 와 같게 유지
const LEAD_POSITIONS = ['대표', '부장', '팀장'];

// 개인 알림 문서(notifications/)가 따로 생기지 않는 팀 메시지들.
const TEAM_MESSAGES = {
  approval: { label: '컨펌 요청', category: 'featureChat', leadsOnly: true },
  decision: { label: '결정 요청', category: 'featureChat', leadsOnly: true },
  vote:     { label: '투표',     category: 'featureChat' },
  announce: { label: '공지',     category: 'general' },
  update:   { label: '보고',     category: 'general' },
  meeting:  { label: '회의',     category: 'general' },
};

const clip = (s, n) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n) + '…' : t;
};

function wantsCategory(user, category) {
  const key = category in DEFAULT_PREFS ? category : 'general';
  return { ...DEFAULT_PREFS, ...(user?.notifPrefs || {}) }[key] !== false;
}

function isLead(user) {
  return user?.position ? LEAD_POSITIONS.includes(user.position) : user?.role === 'lead';
}

function deviceTokens(user) {
  return Object.entries(user?.pushDevices || {})
    .filter(([, d]) => d?.token)
    .map(([deviceId, d]) => ({ deviceId, token: d.token }));
}

// 팀 메시지를 받을 사람. users: { uid: 사용자 문서 }
// 지정 대상(targetUid)·멘션된 사람은 개인 알림으로 이미 받으므로 뺀다.
function teamRecipients(message, project, users) {
  const rule = TEAM_MESSAGES[message.type];
  if (!rule || !project || ['보관', '삭제됨'].includes(project.status)) return [];
  if (rule.leadsOnly && message.targetUid) return [];
  const skip = new Set([message.senderUid, message.targetUid, ...(message.mentions || [])]);
  return [...new Set(project.memberUids || [])].filter((uid) => {
    const user = users[uid];
    return user && !skip.has(uid) && (!rule.leadsOnly || isLead(user)) && wantsCategory(user, rule.category);
  });
}

function teamPayload(message, project, projectId, messageId) {
  const text = clip(message.title || message.text, 120);
  return {
    title: `${TEAM_MESSAGES[message.type].label} · ${project.name || 'Relay'}`,
    body: [message.senderName, text].filter(Boolean).join(': '),
    projectId,
    messageId,
  };
}

function notificationPayload(item) {
  return {
    title: item.title || '새 알림',
    body: clip(item.body, 120),
    projectId: item.projectId || '',
    messageId: item.messageId || '',
  };
}

module.exports = { TEAM_MESSAGES, wantsCategory, isLead, deviceTokens, teamRecipients, teamPayload, notificationPayload };
