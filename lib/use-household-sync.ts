"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { parseHouseholdData, type HouseholdData } from "@/lib/household-data";
import { applyImageReplacements, applyTaskImageReplacements, isEmbeddedImage } from "@/lib/household-images";
import {
  householdChangeChannel,
  HouseholdChangedError,
  HouseholdDraftChangedError,
  HouseholdStorageError,
  initializeHousehold,
  readHouseholdState,
  writeHouseholdState,
  type HouseholdState,
  type StoredHousehold,
} from "@/lib/household-storage";
import { canPull, decideReconnect, type SyncBase } from "@/lib/sync-policy";
import { mergeHousehold, type MergeConflictArea } from "@/lib/household-merge";
import type { SyncChoices, SyncConflict } from "@/lib/sync-merge";
import type { CommentAuthor } from "@/lib/household-identity";
import { syncErrorDetails, syncLog, type SyncLogEntry } from "@/lib/sync-log";

type Remote = { revision: number; data: HouseholdData | null; author?: CommentAuthor | null };
type Phase = "local" | "checking" | "choose" | "synced" | "saving" | "conflict" | "error";
type ConflictReview = {
  id: number;
  saved: SyncBase;
  revision: number;
  snapshot: string;
  conflicts: SyncConflict[];
  choices?: SyncChoices;
};
type StorageIssue = "recovery" | "unavailable" | "other-tab" | null;
const RECOVERY_MESSAGE =
  "Der lokale Haushaltsstand fehlt oder ist ungültig. Lade die gemeinsamen Daten oder eine Sicherung.";
const TAB_MESSAGE =
  "Ein anderer Tab hat die Haushaltsdaten geändert. Sichere offene Änderungen, bevor du den neuen Stand übernimmst.";
const CONFLICT_WARNING =
  "Änderungen lassen sich gerade nicht automatisch zusammenführen. Deine Daten bleiben auf diesem Gerät erhalten.";
class SessionExpiredError extends Error {
  constructor(public status?: number) {
    super("Deine Anmeldung ist abgelaufen oder dein Zugriff wurde verweigert. Bitte melde dich erneut an.");
    this.name = "SessionExpiredError";
  }
}
class SyncHttpError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "SyncHttpError";
  }
}
class InvalidSyncResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidSyncResponseError";
  }
}
const errorMessage = (error: unknown, fallback: string) =>
  error instanceof Error && !["TimeoutError", "AbortError", "TypeError"].includes(error.name)
    ? error.message
    : fallback;
const logSync = (entry: Omit<SyncLogEntry, "time">) => syncLog.append({ ...entry, online: navigator.onLine });

export function useHouseholdSync(
  ready: boolean,
  data: HouseholdData,
  apply: (value: HouseholdData) => void,
  applyImages: (before: HouseholdData, after: HouseholdData) => void,
  suspendPull = false,
  onRemote?: (base: HouseholdData, local: HouseholdData, remote: HouseholdData, author: CommentAuthor | null) => void,
  normalizeLocal: (value: HouseholdData) => HouseholdData = (value) => value,
) {
  const [localReady, setLocalReady] = useState(false);
  const [storageIssue, setStorageIssue] = useState<StorageIssue>(null);
  const [storageMessage, setStorageMessage] = useState("");
  const [hasSyncBase, setHasSyncBase] = useState(false);
  const [connectionGeneration, setConnectionGeneration] = useState(0);
  const [phase, setPhase] = useState<Phase>("local");
  const [message, setMessage] = useState("");
  const [warning, setWarning] = useState("");
  const [requiresLogin, setRequiresLogin] = useState(false);
  const [remote, setRemote] = useState<Remote | null>(null);
  const [conflictArea, setConflictArea] = useState<MergeConflictArea>();
  const [conflictReview, setConflictReview] = useState<ConflictReview>();
  const [resolvingConflicts, setResolvingConflicts] = useState(false);
  const nextReviewId = useRef(0);
  const current = JSON.stringify(data);
  const currentRef = useRef(current);
  const initial = useRef(data);
  const applyRef = useRef(apply);
  const applyImagesRef = useRef(applyImages);
  const onRemoteRef = useRef(onRemote);
  const normalizeRef = useRef(normalizeLocal);
  const base = useRef<{ revision: number; data: string } | null>(null);
  const stored = useRef<StoredHousehold | null>(null);
  const storedSnapshot = useRef<string | null>(null);
  const issueRef = useRef<StorageIssue>(null);
  const localQueue = useRef(Promise.resolve());
  const channel = useRef<BroadcastChannel | null>(null);
  const pendingPreviousSnapshot = useRef<string | null>(null);
  const interruptedDraft = useRef(false);
  const busy = useRef(false);
  const started = useRef(false);
  const deferredMerge = useRef(false);
  const suspendPullRef = useRef(suspendPull);
  useLayoutEffect(() => {
    currentRef.current = current;
    applyRef.current = apply;
    applyImagesRef.current = applyImages;
    onRemoteRef.current = onRemote;
    normalizeRef.current = normalizeLocal;
    suspendPullRef.current = suspendPull;
    if (pendingPreviousSnapshot.current !== current) pendingPreviousSnapshot.current = null;
  }, [current, apply, applyImages, onRemote, suspendPull, normalizeLocal]);

  const updateStorageIssue = useCallback((issue: StorageIssue, detail = "") => {
    issueRef.current = issue;
    setStorageIssue(issue);
    setStorageMessage(detail);
  }, []);

  const handleStorageError = useCallback(
    (error: unknown) => {
      if (error instanceof HouseholdChangedError) updateStorageIssue("other-tab", TAB_MESSAGE);
      if (error instanceof HouseholdStorageError) updateStorageIssue("unavailable", error.message);
    },
    [updateStorageIssue],
  );

  const queueLocal = useCallback(<T>(operation: () => Promise<T>): Promise<T> => {
    const result = localQueue.current.then(operation);
    localQueue.current = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }, []);

  const remember = useCallback((value: StoredHousehold) => {
    stored.current = value;
    storedSnapshot.current = value.data === null ? null : JSON.stringify(value.data);
    base.current = value.base;
    setHasSyncBase(value.base !== null);
  }, []);

  const applyStored = useCallback((value: HouseholdData) => {
    const snapshot = JSON.stringify(value);
    pendingPreviousSnapshot.current = snapshot === currentRef.current ? null : currentRef.current;
    applyRef.current(value);
  }, []);

  const writeLocal = useCallback(
    async (state: HouseholdState, backup = false, guard?: () => boolean) => {
      if (!stored.current) throw new HouseholdStorageError();
      const value = await writeHouseholdState(stored.current.version, state, backup, guard);
      remember(value);
      try {
        channel.current?.postMessage(value.version);
      } catch {
        /* The next write still checks the current IndexedDB version. */
      }
    },
    [remember],
  );

  const persistDraft = useCallback(
    () =>
      queueLocal(async () => {
        if (issueRef.current || !stored.current?.data || pendingPreviousSnapshot.current) return;
        const draft = currentRef.current;
        if (draft !== storedSnapshot.current)
          await writeLocal({ data: JSON.parse(draft) as HouseholdData, base: base.current });
      }),
    [queueLocal, writeLocal],
  );

  const adopt = useCallback(
    (value: StoredHousehold) => {
      const previous = stored.current;
      remember(value);
      if (value.data) {
        applyStored(value.data);
        updateStorageIssue(null);
        setLocalReady(true);
        if (
          previous &&
          (previous.base?.revision !== value.base?.revision || previous.base?.data !== value.base?.data)
        ) {
          started.current = false;
          setConnectionGeneration((generation) => generation + 1);
          setPhase("local");
          setConflictReview(undefined);
          setConflictArea(undefined);
        }
      } else {
        if (!previous?.data) setLocalReady(false);
        updateStorageIssue("recovery", RECOVERY_MESSAGE);
      }
    },
    [applyStored, remember, updateStorageIssue],
  );

  const retryLocal = useCallback(
    async (passive = false) => {
      try {
        await queueLocal(async () => {
          if (interruptedDraft.current || (passive && (busy.current || suspendPullRef.current))) return;
          const previous = stored.current;
          if (!previous) {
            adopt(await initializeHousehold(initial.current, normalizeRef.current));
            return;
          }
          const latest = await readHouseholdState();
          const dirty = Boolean(
            previous.data && !pendingPreviousSnapshot.current && currentRef.current !== storedSnapshot.current,
          );
          if (latest.version !== previous.version) {
            if (dirty || suspendPullRef.current || busy.current) throw new HouseholdChangedError();
            adopt(latest);
          } else if (latest.data) {
            if (dirty) await writeLocal({ data: JSON.parse(currentRef.current) as HouseholdData, base: base.current });
            updateStorageIssue(null);
          } else {
            adopt(latest);
          }
        });
      } catch (error) {
        handleStorageError(error);
      }
    },
    [adopt, handleStorageError, queueLocal, updateStorageIssue, writeLocal],
  );

  useEffect(() => {
    if (!ready || storageIssue === "unavailable" || storageIssue === "recovery" || (stored.current && suspendPull))
      return;
    const timer = window.setTimeout(() => {
      void retryLocal(stored.current !== null);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [ready, retryLocal, storageIssue, suspendPull]);

  useEffect(() => {
    if (!ready || !localReady || storageIssue) return;
    void persistDraft().catch(handleStorageError);
  }, [ready, localReady, storageIssue, current, persistDraft, handleStorageError]);

  const acceptRemote = useCallback(
    (snapshot: string, value: HouseholdData, revision: number, incoming: HouseholdData, backup = false) =>
      queueLocal(async () => {
        const previousBase = base.current;
        const unchanged = () =>
          currentRef.current === snapshot &&
          !pendingPreviousSnapshot.current &&
          !suspendPullRef.current &&
          issueRef.current !== "other-tab" &&
          issueRef.current !== "unavailable" &&
          (backup || (previousBase?.revision ?? 0) <= revision);
        if (!unchanged()) throw new HouseholdDraftChangedError();
        await writeLocal({ data: value, base: { revision, data: JSON.stringify(incoming) } }, backup, unchanged);
        if (currentRef.current === snapshot) applyStored(value);
        else {
          // The edit arrived while IndexedDB was committing. Keep it in memory
          // and pause uploads until the user can save the draft separately.
          interruptedDraft.current = true;
          updateStorageIssue(
            "other-tab",
            "Der Entwurf hat sich beim Übernehmen neuer Daten geändert. Sichere den Entwurf vor dem Neuladen.",
          );
        }
      }),
    [applyStored, queueLocal, updateStorageIssue, writeLocal],
  );

  const notifyIncoming = useCallback(
    (saved: SyncBase | null, snapshot: string, incoming: HouseholdData, author: CommentAuthor | null | undefined) => {
      if (!saved) return;
      try {
        onRemoteRef.current?.(
          JSON.parse(saved.data) as HouseholdData,
          JSON.parse(snapshot) as HouseholdData,
          incoming,
          author === "PersonB" || author === "PersonA" ? author : null,
        );
      } catch {
        /* Notifications must not interfere with synchronizing user data. */
      }
    },
    [],
  );

  const mergeRemote = useCallback(
    async (saved: SyncBase | null, result: Remote, choices?: SyncChoices) => {
      if (!choices) {
        setConflictArea(undefined);
        setConflictReview(undefined);
      }
      if (!saved || !result.data || suspendPullRef.current) {
        logSync({
          operation: "merge",
          outcome: "deferred",
          reason: suspendPullRef.current ? "editing" : "missing-local",
          revision: saved?.revision,
          remoteRevision: result.revision,
        });
        return false;
      }
      try {
        const snapshot = currentRef.current;
        const local = JSON.parse(snapshot) as HouseholdData;
        let area: MergeConflictArea | undefined;
        const merged = mergeHousehold(
          JSON.parse(saved.data) as HouseholdData,
          local,
          result.data,
          (value) => {
            area = value;
          },
          {
            choices,
            onConflict: (conflicts) =>
              setConflictReview({
                id: ++nextReviewId.current,
                saved,
                revision: result.revision,
                snapshot,
                conflicts,
                choices,
              }),
          },
        );
        if (!merged) {
          setConflictArea(area);
          logSync({
            operation: "merge",
            outcome: "conflict",
            reason: "merge-conflict",
            conflictArea: area,
            revision: saved.revision,
            remoteRevision: result.revision,
          });
          return false;
        }
        await acceptRemote(snapshot, merged, result.revision, result.data, Boolean(choices));
        notifyIncoming(saved, snapshot, result.data, result.author);
        setConflictReview(undefined);
        setConflictArea(undefined);
        logSync({ operation: "merge", outcome: "success", revision: saved.revision, remoteRevision: result.revision });
        return true;
      } catch (error) {
        logSync({
          operation: "merge",
          outcome: "error",
          ...syncErrorDetails(error),
          revision: saved.revision,
          remoteRevision: result.revision,
        });
        throw error;
      }
    },
    [acceptRemote, notifyIncoming],
  );

  const fetchRemote = useCallback(async (): Promise<Remote> => {
    const response = await fetch("/api/household", {
      cache: "no-store",
      credentials: "same-origin",
      headers: { "X-Requested-With": "XMLHttpRequest" },
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 401 || response.status === 403 || response.redirected)
      throw new SessionExpiredError(response.status);
    if (!response.ok)
      throw new SyncHttpError(
        "Der gemeinsame Speicher ist vorübergehend nicht erreichbar. Deine Änderungen bleiben auf diesem Gerät.",
        response.status,
      );
    if (!response.headers.get("content-type")?.includes("application/json"))
      throw new SessionExpiredError(response.status);
    const result = (await response.json()) as Remote;
    const incoming = result?.data === null ? null : parseHouseholdData(result?.data);
    if (
      !result ||
      !Number.isSafeInteger(result.revision) ||
      result.revision < 0 ||
      (!incoming && (result.revision > 0 || result.data !== null))
    )
      throw new InvalidSyncResponseError("Die Antwort des gemeinsamen Speichers ist ungültig.");
    return { ...result, data: incoming };
  }, []);

  const connect = useCallback(async () => {
    if (busy.current || !stored.current?.data || issueRef.current) return;
    busy.current = true;
    const startedAt = Date.now();
    logSync({ operation: "connect", outcome: "started", revision: base.current?.revision });
    setPhase("checking");
    setMessage("");
    try {
      await persistDraft();
      const result = await fetchRemote();
      await persistDraft();
      if (issueRef.current) return;
      setRequiresLogin(false);
      setRemote(result);
      const saved = base.current;
      const decision = decideReconnect(
        saved,
        currentRef.current,
        result.revision,
        Boolean(result.data),
        suspendPullRef.current,
      );
      const conflict = decision === "conflict" && !(await mergeRemote(saved, result));
      if (decision !== "conflict") {
        setConflictReview(undefined);
        setConflictArea(undefined);
      }
      logSync({
        operation: "connect",
        outcome: conflict ? "conflict" : "success",
        revision: saved?.revision,
        remoteRevision: result.revision,
        durationMs: Date.now() - startedAt,
      });
      if (decision === "choose") setPhase("choose");
      else {
        if (conflict) {
          deferredMerge.current = suspendPullRef.current;
          setPhase("conflict");
          setWarning(CONFLICT_WARNING);
        } else {
          if (decision === "pull" && result.data) {
            const snapshot = currentRef.current;
            await acceptRemote(snapshot, result.data, result.revision, result.data);
            notifyIncoming(saved, snapshot, result.data, result.author);
          }
          setPhase("synced");
          setWarning("");
        }
      }
    } catch (error) {
      handleStorageError(error);
      logSync({
        operation: "connect",
        outcome: "error",
        ...syncErrorDetails(error),
        revision: base.current?.revision,
        durationMs: Date.now() - startedAt,
      });
      setRequiresLogin(error instanceof SessionExpiredError);
      setPhase("error");
      const detail = errorMessage(error, "Verbindung fehlgeschlagen. Deine Änderungen bleiben auf diesem Gerät.");
      setMessage(detail);
      setWarning(detail);
    } finally {
      busy.current = false;
    }
  }, [acceptRemote, fetchRemote, handleStorageError, mergeRemote, notifyIncoming, persistDraft]);

  useEffect(() => {
    if (!ready || !localReady || storageIssue || started.current) return;
    const timer = window.setTimeout(() => {
      started.current = true;
      if (base.current) void connect();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [ready, localReady, storageIssue, connect, connectionGeneration]);

  const save = useCallback(
    async (revision: number, initialCreation = false) => {
      if (busy.current || issueRef.current || !stored.current?.data) return;
      busy.current = true;
      const startedAt = Date.now();
      logSync({ operation: "save", outcome: "started", revision });
      setPhase("saving");
      try {
        await persistDraft();
        const latestLocal = await readHouseholdState();
        if (latestLocal.version !== stored.current.version) throw new HouseholdChangedError();
        const snapshot = storedSnapshot.current;
        if (
          issueRef.current ||
          !snapshot ||
          pendingPreviousSnapshot.current ||
          currentRef.current !== snapshot ||
          (!initialCreation && base.current?.revision !== revision)
        ) {
          setPhase(base.current ? "synced" : "choose");
          return;
        }
        const response = await fetch("/api/household", {
          method: "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
          body: JSON.stringify({ revision, data: JSON.parse(snapshot) }),
          signal: AbortSignal.timeout(15000),
        });
        if (response.status === 401 || response.status === 403 || response.redirected)
          throw new SessionExpiredError(response.status);
        if (response.status === 409) {
          logSync({
            operation: "save",
            outcome: "conflict",
            reason: "http",
            status: 409,
            revision,
            durationMs: Date.now() - startedAt,
          });
          const latest = await fetchRemote();
          setRemote(latest);
          if (initialCreation || !base.current) {
            setPhase("choose");
            return;
          }
          await persistDraft();
          if (await mergeRemote(base.current, latest)) {
            setMessage("");
            setWarning("");
            setPhase("synced");
            return;
          }
          deferredMerge.current = suspendPullRef.current;
          setPhase("conflict");
          setWarning(CONFLICT_WARNING);
          return;
        }
        if (!response.ok) {
          const result = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new SyncHttpError(result?.error ?? "Änderungen konnten nicht gespeichert werden.", response.status);
        }
        const result = (await response.json()) as { revision: number; data: HouseholdData };
        const saved = parseHouseholdData(result?.data);
        if (!saved || !Number.isSafeInteger(result.revision) || result.revision <= revision)
          throw new InvalidSyncResponseError("Die Speicherantwort ist unvollständig.");
        const before = JSON.parse(snapshot) as HouseholdData;
        await queueLocal(async () => {
          if (issueRef.current) throw new HouseholdChangedError();
          const draft = JSON.parse(currentRef.current) as HouseholdData;
          const updated = {
            ...draft,
            recipes: applyImageReplacements(draft.recipes, before.recipes, saved.recipes),
            tasks: applyTaskImageReplacements(draft.tasks, before.tasks, saved.tasks),
          };
          await writeLocal({ data: updated, base: { revision: result.revision, data: JSON.stringify(saved) } });
          applyImagesRef.current(before, saved);
        });
        setMessage("");
        setPhase("synced");
        setWarning("");
        logSync({
          operation: "save",
          outcome: "success",
          revision,
          remoteRevision: result.revision,
          durationMs: Date.now() - startedAt,
        });
      } catch (error) {
        handleStorageError(error);
        logSync({
          operation: "save",
          outcome: "error",
          ...syncErrorDetails(error),
          revision,
          durationMs: Date.now() - startedAt,
        });
        setRequiresLogin(error instanceof SessionExpiredError);
        setPhase("error");
        const detail = errorMessage(
          error,
          "Änderungen konnten nicht gespeichert werden. Sie bleiben auf diesem Gerät.",
        );
        setMessage(detail);
        setWarning(detail);
      } finally {
        busy.current = false;
      }
    },
    [fetchRemote, handleStorageError, mergeRemote, persistDraft, queueLocal, writeLocal],
  );

  const resolveConflicts = useCallback(
    async (reviewId: number, choices: SyncChoices) => {
      if (
        busy.current ||
        issueRef.current ||
        phase !== "conflict" ||
        !conflictReview ||
        reviewId !== conflictReview.id ||
        conflictReview.conflicts.some(({ key }) => !choices.has(key))
      )
        return;
      if (suspendPullRef.current) {
        setMessage("Schließe zuerst den offenen Editor.");
        return;
      }
      busy.current = true;
      setResolvingConflicts(true);
      setMessage("");
      try {
        const latest = await fetchRemote();
        if (suspendPullRef.current) throw new Error("Schließe zuerst den offenen Editor.");
        if (!latest.data) throw new Error("Der gemeinsame Stand ist gerade nicht verfügbar.");
        const saved = conflictReview.saved;
        await persistDraft();
        const local = await readHouseholdState();
        if (
          local.version !== stored.current?.version ||
          local.base?.revision !== saved.revision ||
          local.base.data !== saved.data
        )
          throw new HouseholdChangedError();
        setRemote(latest);
        const stale = latest.revision !== conflictReview.revision || currentRef.current !== conflictReview.snapshot;
        const decisions = stale ? undefined : new Map([...(conflictReview.choices ?? []), ...choices]);
        if (await mergeRemote(saved, latest, decisions)) {
          setWarning("");
          setPhase("synced");
        } else if (stale) {
          setMessage("Seit dem Vergleich gab es Änderungen. Prüfe den aktuellen Stand erneut.");
        } else {
          setMessage("Prüfe die weiteren Konflikte, um den Abgleich abzuschließen.");
        }
      } catch (error) {
        handleStorageError(error);
        if (error instanceof SessionExpiredError) {
          setRequiresLogin(true);
          setWarning(error.message);
          setPhase("error");
        }
        const details = syncErrorDetails(error);
        setMessage(
          details.reason === "storage" || error instanceof HouseholdStorageError
            ? "Die lokale Sicherung konnte nicht gespeichert werden. Die Auswahl wurde nicht übernommen."
            : errorMessage(
                error,
                "Der gemeinsame Stand konnte nicht geprüft werden. Deine Auswahl wurde nicht übernommen.",
              ),
        );
      } finally {
        busy.current = false;
        setResolvingConflicts(false);
      }
    },
    [phase, conflictReview, fetchRemote, handleStorageError, mergeRemote, persistDraft],
  );

  useEffect(() => {
    if (phase === "conflict" && !suspendPull && deferredMerge.current) {
      deferredMerge.current = false;
      void connect();
    }
  }, [phase, suspendPull, connect]);

  useEffect(() => {
    const hasImages =
      data.recipes.some((recipe) => isEmbeddedImage((recipe as { image?: unknown })?.image)) ||
      data.tasks.some((task) => {
        const images = (task as { images?: unknown })?.images;
        return Array.isArray(images) && images.some(isEmbeddedImage);
      });
    if (
      phase !== "synced" ||
      storageIssue ||
      !localReady ||
      !base.current ||
      (base.current.data === current && !hasImages)
    )
      return;
    const timer = window.setTimeout(() => {
      if (base.current) void save(base.current.revision);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [phase, current, localReady, storageIssue, save, data.recipes, data.tasks]);

  const refresh = useCallback(async (): Promise<HouseholdData | null> => {
    if (
      phase !== "synced" ||
      issueRef.current ||
      pendingPreviousSnapshot.current ||
      !canPull(base.current, currentRef.current, busy.current, suspendPullRef.current)
    )
      return null;
    const before = currentRef.current;
    const startedAt = Date.now();
    try {
      const result = await fetchRemote();
      if (
        canPull(base.current, currentRef.current, busy.current, suspendPullRef.current) &&
        base.current &&
        result.data &&
        result.revision >= base.current.revision &&
        before === currentRef.current
      ) {
        if (result.revision > base.current.revision) {
          logSync({
            operation: "refresh",
            outcome: "success",
            revision: base.current.revision,
            remoteRevision: result.revision,
            durationMs: Date.now() - startedAt,
          });
          const saved = base.current;
          await acceptRemote(before, result.data, result.revision, result.data);
          notifyIncoming(saved, before, result.data, result.author);
        }
        return issueRef.current ? null : result.data;
      }
    } catch (error) {
      if (error instanceof HouseholdDraftChangedError) return null;
      handleStorageError(error);
      logSync({
        operation: "refresh",
        outcome: "error",
        ...syncErrorDetails(error),
        revision: base.current?.revision,
        durationMs: Date.now() - startedAt,
      });
      if (!busy.current) {
        setRequiresLogin(error instanceof SessionExpiredError);
        const detail = errorMessage(error, "Verbindung unterbrochen. Änderungen bleiben auf diesem Gerät.");
        setMessage(detail);
        setWarning(detail);
        setPhase("error");
      }
    }
    return null;
  }, [phase, acceptRemote, fetchRemote, handleStorageError, notifyIncoming]);

  useEffect(() => {
    if (phase !== "synced" || storageIssue) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const initialRefresh = suspendPull ? undefined : window.setTimeout(onVisible, 0);
    const timer = window.setInterval(onVisible, 15000);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(timer);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [phase, refresh, storageIssue, suspendPull]);

  useEffect(() => {
    if (phase !== "error" || requiresLogin || storageIssue) return;
    const retry = () => {
      if (document.visibilityState === "visible" && navigator.onLine) void connect();
    };
    const timer = window.setInterval(retry, 30000);
    window.addEventListener("online", retry);
    window.addEventListener("focus", retry);
    document.addEventListener("visibilitychange", retry);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", retry);
      window.removeEventListener("focus", retry);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [phase, connect, requiresLogin, storageIssue]);

  useEffect(() => {
    if (phase !== "synced") return;
    const offline = () => {
      logSync({ operation: "network", outcome: "error", reason: "network", revision: base.current?.revision });
      const detail = "Keine Internetverbindung. Änderungen bleiben auf diesem Gerät.";
      setMessage(detail);
      setWarning(detail);
      setPhase("error");
    };
    window.addEventListener("offline", offline);
    if (!navigator.onLine) offline();
    return () => window.removeEventListener("offline", offline);
  }, [phase]);

  const useCloud = useCallback(async () => {
    if (busy.current || !stored.current || (issueRef.current && issueRef.current !== "recovery")) return;
    busy.current = true;
    const snapshot = currentRef.current;
    const startedAt = Date.now();
    logSync({ operation: "load-cloud", outcome: "started", revision: base.current?.revision });
    try {
      await persistDraft();
      // Re-read after the user decides, rather than accepting a stale snapshot.
      const result = await fetchRemote();
      if (!result.data) throw new Error("Es sind keine gemeinsamen Daten vorhanden.");
      await acceptRemote(snapshot, result.data, result.revision, result.data, true);
      if (issueRef.current === "recovery") updateStorageIssue(null);
      setLocalReady(true);
      setConflictReview(undefined);
      setConflictArea(undefined);
      setMessage("");
      setPhase("synced");
      setWarning("");
      logSync({
        operation: "load-cloud",
        outcome: "success",
        remoteRevision: result.revision,
        durationMs: Date.now() - startedAt,
      });
    } catch (error) {
      handleStorageError(error);
      logSync({
        operation: "load-cloud",
        outcome: "error",
        ...syncErrorDetails(error),
        revision: base.current?.revision,
        durationMs: Date.now() - startedAt,
      });
      setRequiresLogin(error instanceof SessionExpiredError);
      setPhase("error");
      const detail = errorMessage(error, "Gemeinsame Daten konnten nicht geladen werden.");
      setMessage(detail);
      setWarning(detail);
    } finally {
      busy.current = false;
    }
  }, [acceptRemote, fetchRemote, handleStorageError, persistDraft, updateStorageIssue]);

  const restoreLocal = useCallback(
    async (value: HouseholdData) => {
      if (busy.current || !stored.current || (issueRef.current && issueRef.current !== "recovery"))
        throw new HouseholdStorageError();
      const restoring = issueRef.current === "recovery";
      const snapshot = currentRef.current;
      busy.current = true;
      try {
        await persistDraft();
        await queueLocal(async () => {
          const unchanged = () =>
            currentRef.current === snapshot && (issueRef.current === null || issueRef.current === "recovery");
          await writeLocal({ data: value, base: restoring ? null : base.current }, true, unchanged);
          if (!unchanged()) {
            interruptedDraft.current = true;
            updateStorageIssue(
              "other-tab",
              "Der Entwurf hat sich beim Laden der Sicherung geändert. Sichere den Entwurf vor dem Neuladen.",
            );
            throw new HouseholdDraftChangedError();
          }
          applyStored(value);
        });
        if (restoring) {
          setPhase("local");
          setMessage("");
          setWarning("");
          setConflictReview(undefined);
          setConflictArea(undefined);
        }
        updateStorageIssue(null);
        setLocalReady(true);
      } catch (error) {
        handleStorageError(error);
        throw error;
      } finally {
        busy.current = false;
      }
    },
    [applyStored, handleStorageError, persistDraft, queueLocal, updateStorageIssue, writeLocal],
  );

  useEffect(() => {
    if (!ready) return;
    const check = () => {
      if (document.visibilityState === "visible" && issueRef.current !== "unavailable") void retryLocal(true);
    };
    try {
      channel.current = new BroadcastChannel(householdChangeChannel);
      channel.current.onmessage = check;
    } catch {
      /* Focus and IndexedDB version checks also detect changes. */
    }
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
      channel.current?.close();
      channel.current = null;
    };
  }, [ready, retryLocal]);

  const importLocal = useCallback(() => {
    // Initial creation only. A concurrent creation returns 409 instead of overwriting.
    if (remote?.revision === 0 && !issueRef.current && stored.current?.data) void save(0, true);
  }, [remote, save]);

  return {
    phase,
    message,
    warning,
    requiresLogin,
    remote,
    conflictArea,
    conflictReview,
    resolvingConflicts,
    resolveConflicts,
    connect,
    useCloud,
    importLocal,
    refresh,
    localReady,
    storageIssue,
    storageMessage,
    hasSyncBase,
    retryLocal,
    restoreLocal,
  };
}
