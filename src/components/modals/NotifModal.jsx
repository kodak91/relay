import { useState } from 'react';
import useAppStore from '../../store/appStore';
import { useNotifications, pushNotif } from '../../hooks/useNotifications';
import { navigateToMessage } from '../../lib/messageNav';
import { enablePush, disablePush, isPushEnabled, isPushSupported, isIOS } from '../../lib/push';

// 알림 카테고리 토글 정의
const CATEGORY_TOGGLES = [
  { key: 'general', label: '일반 알림', sub: '태스크 배정·승인/결정 결과' },
  { key: 'mention', label: '@멘션 알림', sub: '채팅에서 나를 @로 언급했을 때' },
  { key: 'featureChat', label: '기능 채팅 알림', sub: '나에게 온 결정·컨펌·투표 요청' },
  { key: 'myThread', label: '내 글 스레드', sub: '내가 쓴 글에 달린 댓글' },
  { key: 'allThread', label: '모든 스레드', sub: '내가 참여한 스레드의 새 댓글' },
];

function fmtWhen(ts) {
  const d = ts?.toDate?.();
  if (!d) return '';
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return '방금';
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`;
  return d.toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' });
}

export default function NotifModal({ onClose }) {
  const { user } = useAppStore();
  const { unreadItems, unreadCount, prefs, setPref, markRead, markAllRead } = useNotifications(user?.uid);
  const [view, setView] = useState('unread'); // 'unread' | 'settings'
  const [perm, setPerm] = useState(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'denied'
  );
  const [requesting, setRequesting] = useState(false);
  const [pushOn, setPushOn] = useState(() => isPushEnabled(user?.uid));
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMsg, setPushMsg] = useState('');
  const pushSupported = isPushSupported();

  const togglePush = async () => {
    setPushBusy(true);
    setPushMsg('');
    try {
      if (pushOn) await disablePush(user.uid);
      else await enablePush(user.uid);
      setPushOn(!pushOn);
    } catch (e) {
      setPushMsg(e.message === 'permission-denied'
        ? '알림이 차단되어 있습니다. 브라우저의 사이트 설정에서 알림을 허용한 뒤 다시 눌러주세요.'
        : `설정하지 못했습니다: ${e.message}`);
    } finally {
      setPerm(typeof Notification !== 'undefined' ? Notification.permission : 'denied');
      setPushBusy(false);
    }
  };

  const sendTest = async () => {
    await pushNotif(user.uid, { title: '폰 알림 테스트', body: '이 알림이 폰에 보이면 정상입니다.', fromName: 'Relay' });
    setPushMsg('테스트 알림을 보냈습니다. 몇 초 안에 도착합니다.');
  };

  const handleToggle = async () => {
    if (perm === 'granted') { alert('브라우저 설정에서 이 사이트의 알림 권한을 차단하실 수 있습니다.'); return; }
    if (perm === 'denied') { alert('브라우저 설정에서 이 사이트의 알림 권한을 허용해주세요.'); return; }
    setRequesting(true);
    const result = await Notification.requestPermission();
    setPerm(result);
    setRequesting(false);
  };

  // 알림 클릭 — 읽음 처리 후, 좌표가 있는 알림은 원본 메시지로 이동
  const handleItemClick = (n) => {
    markRead(n.id);
    if (n.projectId && n.messageId) {
      navigateToMessage(n.projectId, n.messageId);
      onClose();
    }
  };

  const permLabel = perm === 'granted' ? '허용됨 ✓' : perm === 'denied' ? '차단됨' : '허용하기';
  const permOn = perm === 'granted';

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-card" style={{ maxWidth: 340 }}>
        <div className="modal-head">
          <h3>알림 관리</h3>
          <button className="icon-btn" onClick={onClose} title="닫기">✕</button>
        </div>

        {/* 탭 */}
        <div style={{ display: 'flex', gap: 6, padding: '0 16px', marginBottom: 4 }}>
          <button className={'btn sm' + (view === 'unread' ? ' accent' : ' ghost')} onClick={() => setView('unread')}>
            읽지 않음{unreadCount > 0 ? ` (${unreadCount})` : ''}
          </button>
          <button className={'btn sm' + (view === 'settings' ? ' accent' : ' ghost')} onClick={() => setView('settings')}>
            설정
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {view === 'unread' ? (
            <>
              {unreadItems.length === 0 ? (
                <div style={{ padding: '28px 0', textAlign: 'center', color: 'var(--ink-mute)', fontSize: 13 }}>
                  읽지 않은 알림이 없습니다 ✓
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button className="btn minor sm" onClick={markAllRead}>전체 읽음</button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 360, overflowY: 'auto' }}>
                    {unreadItems.map((n) => (
                      <button
                        key={n.id}
                        onClick={() => handleItemClick(n)}
                        title={n.projectId && n.messageId ? '클릭하면 해당 메시지로 이동합니다' : '클릭하면 읽음 처리됩니다'}
                        style={{
                          textAlign: 'left', padding: '9px 11px', borderRadius: 'var(--r-2)',
                          border: '1px solid var(--border)', background: 'var(--surface-2)', cursor: 'pointer',
                          display: 'flex', flexDirection: 'column', gap: 2,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>{n.title}</span>
                          <span style={{ fontSize: 10, color: 'var(--ink-mute)', flexShrink: 0 }}>{fmtWhen(n.createdAt)}</span>
                        </div>
                        {n.body && <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>{n.body}</span>}
                        {n.fromName && <span style={{ fontSize: 10, color: 'var(--ink-mute)' }}>{n.fromName}</span>}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <div className="notif-row">
                <div>
                  <div className="notif-row-label">📱 폰 알림</div>
                  <div className="notif-row-sub">
                    {pushSupported
                      ? '알림 받을 폰에서 켜주세요. 앱을 닫아도 옵니다.'
                      : isIOS()
                        ? '아이폰·아이패드는 Safari 공유 버튼 → "홈 화면에 추가" 후, 그 아이콘으로 열어서 켜주세요.'
                        : '이 브라우저는 푸시 알림을 지원하지 않습니다. Chrome으로 열어주세요.'}
                  </div>
                </div>
                <button className={'notif-toggle' + (pushOn ? ' on' : '')} onClick={togglePush} disabled={!pushSupported || pushBusy}>
                  {pushBusy ? '설정 중…' : pushOn ? '켜짐 ✓' : '허용하기'}
                </button>
              </div>
              {(pushOn || pushMsg) && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: 'var(--ink-3)' }}>
                  {pushOn && <button className="btn minor sm" style={{ flexShrink: 0 }} onClick={sendTest}>테스트 알림</button>}
                  <span role="status">{pushMsg}</span>
                </div>
              )}

              <div className="notif-row">
                <div>
                  <div className="notif-row-label">브라우저 알림</div>
                  <div className="notif-row-sub">Relay 창이 열려 있을 때 데스크탑 알림</div>
                </div>
                <button className={'notif-toggle' + (permOn ? ' on' : '')} onClick={handleToggle} disabled={requesting}>
                  {permLabel}
                </button>
              </div>

              <div style={{ height: 1, background: 'var(--border)', margin: '2px 0' }} />
              <div style={{ fontSize: 11, color: 'var(--ink-mute)', fontWeight: 700 }}>받을 알림 종류</div>

              {CATEGORY_TOGGLES.map((c) => {
                const on = prefs[c.key] !== false;
                return (
                  <div className="notif-row" key={c.key}>
                    <div>
                      <div className="notif-row-label">{c.label}</div>
                      <div className="notif-row-sub">{c.sub}</div>
                    </div>
                    <button
                      className={'notif-toggle' + (on ? ' on' : '')}
                      onClick={() => setPref(c.key, !on)}
                    >
                      {on ? '켜짐' : '꺼짐'}
                    </button>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
