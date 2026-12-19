"use client";
import { useEffect, useRef, useState } from "react";
import { restorePushDevice } from "./push-restore";
import { defaultPushPreferences, parsePushPreferences, type PushPreferences } from "./push-subscription";
import { readPushDiagnostics, writePushDiagnostic } from "./push-diagnostics";
import { version as appVersion } from "../package.json";

const KEY = "nest-push-enabled-v1";
const preferencesKey = (owner: string) => "nest-push-preferences-v1:" + owner;
function readLocal(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeLocal(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* The browser may block persistent storage. */ }
}
function readPreferences(owner?: string) {
  if (!owner) return;
  const saved = readLocal(preferencesKey(owner));
  if (!saved) return;
  try { return parsePushPreferences(JSON.parse(saved)); } catch { return undefined; }
}
class PushApiError extends Error { constructor(message: string, public status: number, public providerStatus?: number) { super(message); } }
function logError(event: "restore" | "activate" | "deactivate" | "test" | "preferences", error: unknown) { void writePushDiagnostic({ event, outcome: "error", ...(error instanceof PushApiError ? { status: error.status, providerStatus: error.providerStatus } : {}) }); }
function supportedBrowser() { return typeof window !== "undefined" && window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window; }
async function api(method: string, body?: unknown) {
  const response = await fetch("/api/push", { method, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(10000), ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const result = await response.json() as { configured?: boolean; publicKey?: string; owner?: string; error?: string; enabled?: boolean; reminderTime?: string; shoppingEnabled?: boolean; providerStatus?: number; attempts?: { time: string; type: string; outcome: string; providerStatus?: number }[] };
  if (!response.ok) throw new PushApiError(result.error ?? "Benachrichtigungen konnten nicht eingerichtet werden.", response.status, result.providerStatus);
  return result;
}
function publicKeyBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}
async function activeWorker() {
  const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  if (registration.active) return registration;
  await Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Die Benachrichtigungsfunktion ist noch nicht bereit. Bitte erneut versuchen.")), 15000))]);
  return registration;
}
function usesPushKey(subscription: PushSubscription, key: Uint8Array<ArrayBuffer>) {
  const currentKey = subscription.options.applicationServerKey;
  return !currentKey || currentKey.byteLength === key.length && new Uint8Array(currentKey).every((byte, index) => byte === key[index]);
}
async function subscribeDevice(key: Uint8Array<ArrayBuffer>) {
  const registration = await activeWorker();
  const existing = await registration.pushManager.getSubscription();
  if (existing && usesPushKey(existing, key)) return existing;
  if (existing) await existing.unsubscribe();
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}
const registerDevice = (subscription: PushSubscription, owner?: string) =>
  api("POST", { subscription: subscription.toJSON(), initialPreferences: readPreferences(owner) });

export function usePushNotifications(ready: boolean) {
  const supported = ready && supportedBrowser();
  const [configured, setConfigured] = useState(false);
  const [deviceStatus, setStatus] = useState<"checking" | "enabled" | "disabled" | "unavailable">("checking");
  const status = ready && !supported ? "disabled" : deviceStatus;
  const enabled = status === "enabled";
  const [busy, setBusy] = useState(false);
  const [{ reminderTime, shoppingEnabled }, setPreferences] = useState(defaultPushPreferences);
  const [message, setMessage] = useState("");
  const operating = useRef(false);
  const owner = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    const restore = async () => {
      if (operating.current || document.visibilityState !== "visible") return;
      operating.current = true;
      try {
        const config = await api("GET");
        if (cancelled) return;
        owner.current = config.owner;
        setConfigured(Boolean(config.configured));
        if (!config.configured || !config.publicKey) { setStatus("unavailable"); return; }
        const key = publicKeyBytes(config.publicKey);
        const intent = readLocal(KEY);
        const wanted = intent === "true" ? true : intent === "false" ? false : undefined;
        let preferences: PushPreferences | undefined;
        const result = await restorePushDevice(Notification.permission, async () => {
          const registration = await navigator.serviceWorker.getRegistration("/");
          const subscription = await registration?.pushManager.getSubscription();
          return subscription && usesPushKey(subscription, key) ? subscription : null;
        }, async subscription => { preferences = parsePushPreferences(await registerDevice(subscription, config.owner)); },
        wanted, () => subscribeDevice(key));
        if (!cancelled) {
          setStatus(result); void writePushDiagnostic({ event: "restore", outcome: result });
          if (result === "enabled") {
            const settings = preferences ?? defaultPushPreferences;
            setPreferences(settings);
            if (config.owner) writeLocal(preferencesKey(config.owner), JSON.stringify(settings));
            writeLocal(KEY, "true");
          }
        }
      } catch (error) { if (!cancelled) { setStatus("unavailable"); logError("restore", error); } }
      finally { operating.current = false; }
    };
    if (status !== "disabled") {
      const needsRetry = status === "checking" || status === "unavailable";
      if (needsRetry) void restore();
      const retry = () => { void restore(); };
      const timer = needsRetry ? window.setInterval(retry, 30000) : undefined;
      if (needsRetry) {
        window.addEventListener("online", retry);
        window.addEventListener("focus", retry);
        document.addEventListener("visibilitychange", retry);
      }
      navigator.serviceWorker.addEventListener("controllerchange", retry);
      return () => {
        cancelled = true;
        window.clearInterval(timer);
        window.removeEventListener("online", retry);
        window.removeEventListener("focus", retry);
        document.removeEventListener("visibilitychange", retry);
        navigator.serviceWorker.removeEventListener("controllerchange", retry);
      };
    }
    return () => { cancelled = true; };
  }, [supported, status]);
  async function enable() {
    if (operating.current) return;
    operating.current = true;
    setBusy(true); setMessage("");
    try {
      if (!supportedBrowser()) throw new Error("Dieser Browser unterstützt keine Push-Benachrichtigungen. Auf iPhone und iPad Nuzzle zuerst zum Home-Bildschirm hinzufügen.");
      // Request before any network awaits so Safari keeps the user gesture.
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Benachrichtigungen sind nicht erlaubt. Bitte die Berechtigung in den Browser- oder Geräteeinstellungen freigeben.");
      const config = await api("GET");
      if (!config.configured || !config.publicKey) throw new Error("Benachrichtigungen sind serverseitig noch nicht eingerichtet.");
      owner.current = config.owner;
      const subscription = await subscribeDevice(publicKeyBytes(config.publicKey));
      const settings = parsePushPreferences(await registerDevice(subscription, config.owner)) ?? defaultPushPreferences;
      setPreferences(settings);
      if (config.owner) writeLocal(preferencesKey(config.owner), JSON.stringify(settings));
      writeLocal(KEY, "true");
      setStatus("enabled"); setConfigured(true); setMessage("Benachrichtigungen auf diesem Gerät aktiviert."); void writePushDiagnostic({ event: "activate", outcome: "success" });
    } catch (error) { logError("activate", error); setMessage(error instanceof Error ? error.message : "Aktivierung fehlgeschlagen."); }
    finally { operating.current = false; setBusy(false); }
  }
  async function disable() {
    if (operating.current) return;
    operating.current = true;
    setBusy(true); setMessage("");
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) await api("DELETE", { endpoint: subscription.endpoint });
      writeLocal(KEY, "false");
      try { await subscription?.unsubscribe(); } catch { /* The server registration was deleted. */ }
      setStatus("disabled"); setMessage("Benachrichtigungen auf diesem Gerät deaktiviert."); void writePushDiagnostic({ event: "deactivate", outcome: "success" });
    } catch (error) { logError("deactivate", error); setMessage(error instanceof Error ? error.message : "Deaktivierung fehlgeschlagen."); }
    finally { operating.current = false; setBusy(false); }
  }
  async function test() {
    if (operating.current) return;
    operating.current = true;
    setBusy(true); setMessage("");
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription) {
        setStatus("checking");
        throw new Error("Nuzzle prüft die Geräteanmeldung erneut.");
      }
      const result = await api("POST", { action: "test", endpoint: subscription.endpoint });
      void writePushDiagnostic({ event: "test", outcome: "success", providerStatus: result.providerStatus });
      setMessage("Testnachricht an den Benachrichtigungsdienst versendet.");
    } catch (error) {
      logError("test", error);
      if (error instanceof PushApiError && (error.status === 404 || error.status === 409)) {
        if (error.status === 409) {
          try { const registration = await navigator.serviceWorker.getRegistration("/"); const stale = await registration?.pushManager.getSubscription(); await stale?.unsubscribe(); } catch { /* The user can retry activation. */ }
        }
        setStatus("checking");
      }
      setMessage(error instanceof Error ? error.message : "Test fehlgeschlagen.");
    }
    finally { operating.current = false; setBusy(false); }
  }
  async function savePreferences(time: string, shopping: boolean) {
    if (operating.current) return;
    operating.current = true;
    setBusy(true); setMessage("");
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription) throw new Error("Bitte Benachrichtigungen zuerst aktivieren.");
      const result = await api("POST", { action: "preferences", endpoint: subscription.endpoint, reminderTime: time, shoppingEnabled: shopping });
      const settings = parsePushPreferences(result) ?? { reminderTime: time, shoppingEnabled: shopping };
      setPreferences(settings);
      if (owner.current) writeLocal(preferencesKey(owner.current), JSON.stringify(settings));
      setMessage("Einstellungen gespeichert."); void writePushDiagnostic({ event: "preferences", outcome: "success" });
    } catch (error) { logError("preferences", error); setMessage(error instanceof Error ? error.message : "Einstellungen konnten nicht gespeichert werden."); }
    finally { operating.current = false; setBusy(false); }
  }
  async function downloadDiagnostics() {
    try {
      const local = await readPushDiagnostics();
      let subscription: PushSubscription | null = null;
      try { const registration = await navigator.serviceWorker?.getRegistration("/"); subscription = await registration?.pushManager?.getSubscription() ?? null; } catch { /* Report as unavailable below. */ }
      let server: { state: string; attempts?: { time: string; type: string; outcome: string; providerStatus?: number }[]; status?: number } = { state: "no_subscription" };
      if (subscription) {
        try { const result = await api("POST", { action: "diagnostics", endpoint: subscription.endpoint }); server = { state: "available", attempts: result.attempts ?? [] }; }
        catch (error) { server = { state: "unavailable", ...(error instanceof PushApiError ? { status: error.status } : {}) }; }
      }
      const report = { format: "nest-push-diagnostics-v1", exportedAt: new Date().toISOString(), appVersion, device: { supported, permission: typeof Notification === "undefined" ? "unsupported" : Notification.permission, status, configured, subscriptionPresent: Boolean(subscription), online: navigator.onLine, shoppingEnabled, reminderTime }, local, server };
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob), link = document.createElement("a"); link.href = url; link.download = "nuzzle-benachrichtigungsprotokoll.json"; link.click(); URL.revokeObjectURL(url);
      setMessage(local.available ? "Benachrichtigungsprotokoll heruntergeladen." : "Protokoll heruntergeladen; der lokale Diagnosespeicher ist nicht verfügbar.");
    } catch { setMessage("Das Benachrichtigungsprotokoll konnte nicht heruntergeladen werden."); }
  }
  return { supported, configured, enabled, status, busy, message, reminderTime, shoppingEnabled, savePreferences, enable, disable, test, downloadDiagnostics };
}
