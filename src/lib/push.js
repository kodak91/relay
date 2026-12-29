import { doc, setDoc, updateDoc, deleteField, serverTimestamp } from 'firebase/firestore';
import { app, db } from './firebase';

// 폰 푸시 — 이 기기의 FCM 토큰을 users/{uid}.pushDevices.{deviceId} 에 등록한다.
// 실제 발송은 firebase-push/ 의 Cloud Functions, 표시는 public/sw.js 가 맡는다.
const KEY = 'relay_push_device'; // { uid, deviceId, token }

function readDevice() {
  try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; }
}

export const isIOS = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const isPushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export function isPushEnabled(uid) {
  return !!uid && isPushSupported() && Notification.permission === 'granted' && readDevice()?.uid === uid;
}

function deviceLabel() {
  const ua = navigator.userAgent;
  if (/iPad/.test(ua)) return 'iPad';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return 'Android';
  return 'PC';
}

async function saveToken(uid) {
  const { getMessaging, getToken } = await import('firebase/messaging');
  await navigator.serviceWorker.register('/sw.js');
  const registration = await navigator.serviceWorker.ready;
  const token = await getToken(getMessaging(app), { serviceWorkerRegistration: registration });
  if (!token) throw new Error('기기 토큰을 받지 못했습니다.');

  const prev = readDevice();
  if (prev?.uid === uid && prev.token === token) return;
  const deviceId = prev?.deviceId || crypto.randomUUID().replaceAll('-', '');
  await setDoc(doc(db, 'users', uid), {
    pushDevices: { [deviceId]: { token, label: deviceLabel(), updatedAt: serverTimestamp() } },
  }, { merge: true });
  localStorage.setItem(KEY, JSON.stringify({ uid, deviceId, token }));
}

// 버튼 클릭에서 바로 호출할 것 — 권한 요청은 사용자 동작 안에서만 뜬다.
export async function enablePush(uid) {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('permission-denied');
  await saveToken(uid);
}

export async function disablePush(uid) {
  const device = readDevice();
  if (!device || device.uid !== uid) return;
  await updateDoc(doc(db, 'users', uid), { [`pushDevices.${device.deviceId}`]: deleteField() });
  localStorage.removeItem(KEY);
  const { getMessaging, deleteToken } = await import('firebase/messaging');
  await deleteToken(getMessaging(app)).catch(() => {}); // 등록 정보는 이미 지웠으니 실패해도 알림은 안 온다
}

// FCM 토큰은 가끔 바뀐다 — 앱을 열 때마다 확인해서 바뀌었으면 다시 저장한다.
export async function refreshPush(uid) {
  if (!isPushEnabled(uid)) return;
  await saveToken(uid).catch((e) => console.warn('Push refresh:', e.message));
}
