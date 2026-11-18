export const ONGOING_NOTIFICATION_TAG = "calgym-workout-active";
export const REST_DONE_NOTIFICATION_TAG = "calgym-rest";
export const NOTIFICATION_ICON = "/icons/icon-192x192.png";
export const REST_DONE_SOUND_URL = "/sounds/rest-done.mp3";
export const REST_DONE_VIBRATION_PATTERN = [300, 120, 300, 120, 500, 150, 400];

export function formatClock(totalSec: number): string {
  const safe =
    Number.isFinite(totalSec) && totalSec > 0 ? Math.floor(totalSec) : 0;
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function detectAudioMimeType(bytes: Uint8Array): string {
  if (
    bytes.length >= 8 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return "audio/mp4";
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46
  ) {
    return "audio/wav";
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x4f &&
    bytes[1] === 0x67 &&
    bytes[2] === 0x67 &&
    bytes[3] === 0x53
  ) {
    return "audio/ogg";
  }
  return "audio/mpeg";
}

export function triggerRestVibration(
  pattern: number | number[] = REST_DONE_VIBRATION_PATTERN
): boolean {
  if (
    typeof navigator === "undefined" ||
    typeof navigator.vibrate !== "function"
  ) {
    return false;
  }
  try {
    return Boolean(navigator.vibrate(pattern));
  } catch {
    return false;
  }
}

let cachedRestAudioBytes: ArrayBuffer | null = null;
let restAudioFetchPromise: Promise<ArrayBuffer | null> | null = null;

/** Preloads /sounds/rest-done.mp3 with shared in-flight deduplication across Strict Mode remounts. */
export function preloadRestDoneAudioBytes(
  fetchImpl: typeof fetch = fetch
): Promise<ArrayBuffer | null> {
  if (cachedRestAudioBytes) {
    return Promise.resolve(cachedRestAudioBytes);
  }
  if (restAudioFetchPromise) {
    return restAudioFetchPromise;
  }

  restAudioFetchPromise = Promise.resolve()
    .then(() => fetchImpl(REST_DONE_SOUND_URL))
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .then((buf) => {
      if (buf && buf.byteLength > 0) {
        cachedRestAudioBytes = buf;
        return buf;
      }
      restAudioFetchPromise = null;
      return null;
    })
    .catch(() => {
      restAudioFetchPromise = null;
      return null;
    });

  return restAudioFetchPromise;
}

export function resetRestDoneAudioCacheForTests(): void {
  cachedRestAudioBytes = null;
  restAudioFetchPromise = null;
}

/** Returns true only when a pre-scheduled custom Web Audio buffer is actually firing at completion. */
export function isScheduledAlarmActiveAtCompletion(params: {
  hasScheduledCustomBuffer: boolean;
  scheduledEndsAt: number | null;
  finishedEndsAt: number;
  scheduledStartCtxTime: number | null;
  ctxState: string | undefined;
  ctxCurrentTime: number;
  bufferDurationSec?: number;
}): boolean {
  if (
    !params.hasScheduledCustomBuffer ||
    params.scheduledEndsAt !== params.finishedEndsAt ||
    params.scheduledStartCtxTime === null ||
    params.ctxState !== "running"
  ) {
    return false;
  }
  const duration =
    params.bufferDurationSec && params.bufferDurationSec > 0
      ? params.bufferDurationSec
      : 5;
  return (
    params.ctxCurrentTime >= params.scheduledStartCtxTime - 0.25 &&
    params.ctxCurrentTime <= params.scheduledStartCtxTime + duration
  );
}

export function buildActiveWorkoutNotification(params: {
  workoutName: string;
  elapsedSec: number;
  restRemainingSec: number;
  restRunning: boolean;
}): { title: string; body: string } {
  const title = params.workoutName.trim() || "Active Workout";
  const durationLabel = `Duration: ${formatClock(params.elapsedSec)}`;
  let restLabel = "Rest: Ready";
  if (params.restRunning && params.restRemainingSec > 0) {
    restLabel = `Rest: ${formatClock(params.restRemainingSec)}`;
  } else if (params.restRemainingSec > 0) {
    restLabel = `Rest: ${formatClock(params.restRemainingSec)} (Paused)`;
  }
  return {
    title,
    body: `${durationLabel} | ${restLabel}`,
  };
}

export function buildRestDoneNotification(params: {
  workoutActive: boolean;
  workoutName: string;
  elapsedSec: number;
  restDurationSec: number;
}): { title: string; body: string } {
  const workoutLabel = params.workoutName.trim() || "Workout";
  const title = params.workoutActive
    ? `Rest finished (${workoutLabel})`
    : "Rest finished";
  const restPart =
    params.restDurationSec > 0
      ? `Rest: ${formatClock(params.restDurationSec)} done`
      : "Rest done";
  const body = params.workoutActive
    ? `Duration: ${formatClock(params.elapsedSec)} | ${restPart}. Time for your next set.`
    : `${restPart}. Time for your next set.`;
  return { title, body };
}

export function requestNotificationPermission(): void {
  if (
    typeof window === "undefined" ||
    !("Notification" in window) ||
    Notification.permission !== "default"
  ) {
    return;
  }
  void Notification.requestPermission().catch(() => {});
}

type AppNotificationOptions = NotificationOptions & {
  renotify?: boolean;
  vibrate?: number[];
};

export async function showAppNotification(
  title: string,
  options: AppNotificationOptions
): Promise<void> {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  try {
    // Android Chrome only allows notifications through a service worker.
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(title, options);
    } else {
      new Notification(title, options);
    }
  } catch {
    // Notifications are best-effort.
  }
}

export async function closeNotificationByTag(tag: string): Promise<void> {
  if (typeof navigator === "undefined" || !navigator.serviceWorker) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const list = await reg?.getNotifications({ tag });
    list?.forEach((n) => n.close());
  } catch {
    // Best-effort cleanup.
  }
}

export function playChimeFallback(
  ctx: AudioContext,
  startAt: number
): OscillatorNode[] {
  const tones = [880, 1046.5, 1318.5];
  const created: OscillatorNode[] = [];
  tones.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t0 = startAt + idx * 0.16;
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.35, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.36);
    created.push(osc);
  });
  return created;
}
