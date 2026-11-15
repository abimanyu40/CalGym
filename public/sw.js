// Minimal service worker: handles workout/rest notifications and focuses
// or routes back to /gym when the user taps a notification.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (list) => {
      const existing = list.find((c) => "focus" in c);
      if (existing) {
        await existing.focus();
        existing.postMessage({ type: "WORKOUT_NOTIFICATION_CLICKED" });
        return;
      }
      return self.clients.openWindow("/gym");
    })
  );
});

self.addEventListener("notificationclose", (event) => {
  if (event.notification?.tag !== "calgym-workout-active") return;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        client.postMessage({ type: "WORKOUT_NOTIFICATION_DISMISSED" });
      }
    })
  );
});
