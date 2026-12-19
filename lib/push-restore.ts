// A transient server failure is not evidence that browser permission or the
// push subscription was removed. Never request permission during restoration.
export async function restorePushDevice<T>(
  permission: NotificationPermission,
  getSubscription: () => Promise<T | null>,
  register: (value: T) => Promise<void>,
  wanted?: boolean,
  renew?: () => Promise<T>,
): Promise<"enabled" | "disabled"> {
  if (permission !== "granted" || wanted === false) return "disabled";
  const existing = await getSubscription();
  const subscription = existing ?? (wanted && renew ? await renew() : null);
  if (!subscription) return "disabled";
  await register(subscription);
  return "enabled";
}
