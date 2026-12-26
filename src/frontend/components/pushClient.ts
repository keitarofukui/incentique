import { API_ROUTES } from '../../shared/apiRoutes';

export interface PushSupportInfo {
  supported: boolean;
  isIos: boolean;
  isStandalone: boolean;
  needsIosHomeScreen: boolean;
  permission: NotificationPermission | 'unsupported';
}

export function detectPushSupport(): PushSupportInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { supported: false, isIos: false, isStandalone: false, needsIosHomeScreen: false, permission: 'unsupported' };
  }
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  const hasApis = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const needsIosHomeScreen = isIos && !isStandalone;
  return {
    supported: hasApis && !needsIosHomeScreen,
    isIos,
    isStandalone,
    needsIosHomeScreen,
    permission: 'Notification' in window ? Notification.permission : 'unsupported',
  };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function getPushRegistration(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register('/sw.js');
  return navigator.serviceWorker.ready;
}

async function requestPushJson<T extends { success?: boolean; error?: string }>(
  url: string,
  options: RequestInit,
  label: string,
  fallbackError: string
): Promise<T> {
  try {
    const res = await fetch(url, options);
    if (!res.ok) {
      const body = await res.text();
      console.error(`[${label}] failed`, res.status, body);
      let serverMsg = '';
      try {
        const parsed = JSON.parse(body) as { error?: string };
        if (parsed.error) serverMsg = parsed.error;
      } catch (parseErr) {
        console.error(`[${label}] non-json error`, parseErr);
      }
      throw new Error(serverMsg || `${fallbackError} (${res.status})`);
    }
    const data = (await res.json()) as T;
    if (data.success === false) {
      console.error(`[${label}] api error`, data.error);
      throw new Error(data.error || fallbackError);
    }
    return data;
  } catch (err) {
    console.error(`[${label}] request error`, err);
    throw err instanceof Error ? err : new Error(fallbackError);
  }
}

export async function fetchPushStatus(userId: string): Promise<{ subscribed: boolean; includeFamilyAlerts: boolean }> {
  const support = detectPushSupport();
  if (!support.supported || !userId) return { subscribed: false, includeFamilyAlerts: false };
  const reg = await navigator.serviceWorker.getRegistration('/sw.js');
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (!sub) return { subscribed: false, includeFamilyAlerts: false };

  const data = await requestPushJson<{ success?: boolean; subscribed?: boolean; includeFamilyAlerts?: boolean }>(
    API_ROUTES.PUSH_STATUS,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: sub.endpoint, userId }),
    },
    'PUSH_STATUS',
    '通知状態の取得に失敗しました'
  );
  return { subscribed: Boolean(data.subscribed), includeFamilyAlerts: Boolean(data.includeFamilyAlerts) };
}

export async function subscribePush(
  userId: string,
  includeFamilyAlerts?: boolean
): Promise<{ subscribed: boolean; includeFamilyAlerts: boolean }> {
  const keyData = await requestPushJson<{ success?: boolean; publicKey?: string | null; configured?: boolean }>(
    API_ROUTES.PUSH_VAPID_KEY,
    { method: 'GET' },
    'PUSH_VAPID_KEY',
    '通知設定情報の取得に失敗しました'
  );
  if (!keyData.configured || !keyData.publicKey) {
    throw new Error('サーバー側のプッシュ通知鍵が未設定です。');
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('ブラウザで通知が許可されませんでした。端末設定をご確認ください。');
  }
  const reg = await getPushRegistration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
    });
  }
  const jsonSub = sub.toJSON();
  const data = await requestPushJson<{ success?: boolean; subscribed?: boolean; includeFamilyAlerts?: boolean }>(
    API_ROUTES.PUSH_SUBSCRIBE,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId,
        subscription: { endpoint: jsonSub.endpoint, keys: jsonSub.keys },
        ...(typeof includeFamilyAlerts === 'boolean' ? { includeFamilyAlerts } : {}),
      }),
    },
    'PUSH_SUBSCRIBE',
    '通知の登録に失敗しました'
  );
  return { subscribed: Boolean(data.subscribed), includeFamilyAlerts: Boolean(data.includeFamilyAlerts) };
}

export async function unsubscribePush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration('/sw.js');
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (!sub) return;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  await requestPushJson(
    API_ROUTES.PUSH_UNSUBSCRIBE,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint }),
    },
    'PUSH_UNSUBSCRIBE',
    '通知の解除に失敗しました'
  );
}

export async function updatePushPreferences(userId: string, includeFamilyAlerts: boolean): Promise<boolean> {
  const reg = await navigator.serviceWorker.getRegistration('/sw.js');
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (!sub) throw new Error('先に通知をONにしてください。');
  const data = await requestPushJson<{ success?: boolean; includeFamilyAlerts?: boolean }>(
    API_ROUTES.PUSH_PREFERENCES,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: sub.endpoint, userId, includeFamilyAlerts }),
    },
    'PUSH_PREFERENCES',
    '通知設定の更新に失敗しました'
  );
  return Boolean(data.includeFamilyAlerts);
}

export async function sendTestPush(userId: string): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration('/sw.js');
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (!sub) throw new Error('先に通知をONにしてください。');
  await requestPushJson(
    API_ROUTES.PUSH_TEST,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: sub.endpoint, userId }),
    },
    'PUSH_TEST',
    'テスト通知の送信に失敗しました'
  );
}
