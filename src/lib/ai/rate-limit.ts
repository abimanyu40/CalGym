const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_PER_WINDOW = 20;

const userRequestTimestamps = new Map<string, number[]>();

export function resetEstimateFoodRateLimiter() {
  userRequestTimestamps.clear();
}

export function consumeEstimateFoodRateLimit(
  userId: string,
  now = Date.now()
): boolean {
  const cutoff = now - RATE_WINDOW_MS;
  const recent = (userRequestTimestamps.get(userId) ?? []).filter(
    (ts) => ts > cutoff
  );
  if (recent.length >= RATE_LIMIT_PER_WINDOW) {
    userRequestTimestamps.set(userId, recent);
    return false;
  }
  recent.push(now);
  userRequestTimestamps.set(userId, recent);

  if (userRequestTimestamps.size > 1000) {
    for (const [key, timestamps] of userRequestTimestamps.entries()) {
      const valid = timestamps.filter((ts) => ts > cutoff);
      if (valid.length === 0) {
        userRequestTimestamps.delete(key);
      } else {
        userRequestTimestamps.set(key, valid);
      }
    }
  }
  while (userRequestTimestamps.size > 5000) {
    const oldestKey = userRequestTimestamps.keys().next().value;
    if (oldestKey === undefined) break;
    userRequestTimestamps.delete(oldestKey);
  }
  return true;
}
