export function notificationsSupported(): boolean {
  return typeof Notification !== 'undefined';
}

export async function askNotificationPermission(): Promise<NotificationPermission> {
  if (!notificationsSupported()) return 'denied';
  return Notification.requestPermission();
}

export interface NotifyOptions {
  /** Insistente: não some sozinha e vibra em padrão longo. */
  loud?: boolean;
  tag?: string;
}

export async function notify(title: string, body: string, opts: NotifyOptions = {}): Promise<void> {
  const pattern = opts.loud ? [400, 150, 400, 150, 800] : [120, 60, 120];
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* ignora */
  }
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body,
    icon: './icon-192.png',
    badge: './icon-192.png',
    vibrate: pattern,
    requireInteraction: !!opts.loud,
    ...(opts.tag ? { tag: opts.tag, renotify: true } : {}),
  };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, options);
    else new Notification(title, options);
  } catch {
    /* alguns navegadores móveis só aceitam showNotification */
  }
}
