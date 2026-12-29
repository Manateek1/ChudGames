import { useEffect, useRef, useState } from "react";
import { CloudArrowUp, UserCircle, X } from "@phosphor-icons/react";
import type { Session, User } from "@supabase/supabase-js";
import App from "../App";
import { cloudClient } from "../engine/cloud/client";
import { describeEmpire, PIRATES_KEY } from "../games/pirates/keys";
import { readProfileText, selectProfile } from "../engine/profileStorage";
import { createSaveSync, importGuestFlag, type SaveBackup, type SyncStatus } from "../engine/cloud/sync";
import "./CloudProfile.css";

const returnRouteKey = "chudgames.auth.return-route";
const statusText: Record<SyncStatus, string> = {
  syncing: "Syncing saves…",
  saved: "Cloud saves up to date",
  offline: "Offline. Changes are saved on this device.",
  retry: "Some saves are still on this device. Sync will retry.",
};

const atLauncher = () => !/\/play\/?$/.test(window.location.hash);

export function CloudProfile() {
  const [session, setSession] = useState<Session | null | undefined>(cloudClient ? undefined : null);
  const [authFailed, setAuthFailed] = useState(false);

  useEffect(() => {
    if (!cloudClient) return;
    const url = new URL(location.href);
    const returning = url.searchParams.has("chudgames_auth");
    const failed = url.searchParams.has("error") || location.hash.includes("error_description=");
    const { data: { subscription } } = cloudClient.auth.onAuthStateChange((event, current) => {
      setSession(current);
      if (returning && (event === "INITIAL_SESSION" || event === "SIGNED_IN")) {
        const clean = new URL(location.href);
        for (const field of ["chudgames_auth", "error", "error_code", "error_description"]) clean.searchParams.delete(field);
        clean.hash = sessionStorage.getItem(returnRouteKey) || "#/home";
        sessionStorage.removeItem(returnRouteKey);
        history.replaceState(null, "", clean);
        setAuthFailed(failed || !current);
      }
    });
    const deadline = window.setTimeout(() => setSession((current) => current ?? null), 5000);
    return () => {
      subscription.unsubscribe();
      window.clearTimeout(deadline);
    };
  }, []);

  if (!cloudClient) return <App />;
  if (session === undefined) return <div className="cloud-loading" role="status">Opening ChudGames…</div>;
  return <PlayerProfile key={session?.user.id ?? "guest"} user={session?.user} authFailed={authFailed} />;
}

function PlayerProfile({ user, authFailed }: { user?: User; authFailed: boolean }) {
  const [ready, setReady] = useState(false);
  const [revision, setRevision] = useState(0);
  const [status, setStatus] = useState<SyncStatus>("syncing");
  const [open, setOpen] = useState(authFailed);
  const sync = useRef<ReturnType<typeof createSaveSync> | null>(null);
  const started = useRef(false);
  const userId = user?.id;

  useEffect(() => {
    selectProfile(userId);
    if (!cloudClient || !userId) {
      const timer = window.setTimeout(() => setReady(true), 0);
      return () => window.clearTimeout(timer);
    }
    let disposed = false;
    let restoredWhilePlaying = false;
    const instance = createSaveSync(cloudClient, userId, {
      alive: () => !disposed,
      canRestore: () => !started.current || atLauncher(),
      onRestore: () => {
        if (!started.current) return;
        if (atLauncher()) setRevision((n) => n + 1);
        else restoredWhilePlaying = true;
      },
      onStatus: setStatus,
    });
    sync.current = instance;
    const markReady = () => {
      if (!disposed) {
        started.current = true;
        setReady(true);
      }
    };
    const deadline = window.setTimeout(markReady, 4500);
    void instance.sync().then(markReady, markReady);

    const refresh = () => {
      if (atLauncher()) {
        if (restoredWhilePlaying) {
          restoredWhilePlaying = false;
          setRevision((n) => n + 1);
        }
        instance.retry();
      }
    };
    const offline = () => setStatus("offline");
    window.addEventListener("focus", refresh);
    window.addEventListener("hashchange", refresh);
    window.addEventListener("online", instance.retry);
    window.addEventListener("offline", offline);
    return () => {
      disposed = true;
      instance.stop();
      sync.current = null;
      window.clearTimeout(deadline);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("hashchange", refresh);
      window.removeEventListener("online", instance.retry);
      window.removeEventListener("offline", offline);
    };
  }, [userId]);

  if (!ready) return <div className="cloud-loading" role="status">Opening your saves…</div>;
  return <>
    <App key={revision} account={
      <button className="cloud-trigger" type="button" onClick={() => setOpen(true)} aria-label={user ? "Cloud saves" : "Sign in"}>
        {user ? <CloudArrowUp size={21} /> : <UserCircle size={22} />}
        <span>{user ? "Cloud saves" : "Sign in"}</span>
      </button>
    } />
    {open && <AccountDialog user={user} status={status} authFailed={authFailed} sync={sync} close={() => setOpen(false)} />}
  </>;
}

function AccountDialog({ user, status, authFailed, sync, close }: {
  user?: User;
  status: SyncStatus;
  authFailed: boolean;
  sync: { current: ReturnType<typeof createSaveSync> | null };
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [importGuest, setImportGuest] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(authFailed ? "Google sign-in couldn’t finish. Please try again." : "");
  const [game, setGame] = useState<"pond" | "pirates">("pond");
  const [backups, setBackups] = useState<SaveBackup[] | null>(null);

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => { element.close(); };
  }, []);

  async function signIn() {
    if (!cloudClient) return;
    setBusy(true);
    setError("");
    try {
      sessionStorage.setItem(returnRouteKey, location.hash);
      if (importGuest) sessionStorage.setItem(importGuestFlag, "yes");
      else sessionStorage.removeItem(importGuestFlag);
      const redirectTo = new URL("/?chudgames_auth=1", location.origin).href;
      const { error: failure } = await cloudClient.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
      if (failure) throw failure;
    } catch {
      setError("Couldn’t open Google sign-in. Please try again.");
      setBusy(false);
    }
  }

  async function signOut() {
    if (!cloudClient) return;
    setBusy(true);
    setError("");
    if (sync.current) {
      await Promise.race([
        sync.current.sync(),
        new Promise<void>((resolve) => window.setTimeout(resolve, 2000)),
      ]);
    }
    const { error: failure } = await cloudClient.auth.signOut({ scope: "local" });
    if (failure) {
      setError("Couldn’t sign out. Please try again.");
      setBusy(false);
    }
  }

  async function showBackups(which: "pond" | "pirates") {
    setBusy(true);
    setGame(which);
    setBackups(null);
    try {
      const versions = await sync.current?.backups(which) ?? [];
      if (which === "pirates") {
        const raw = localStorage.getItem(PIRATES_KEY);
        if (raw && raw !== readProfileText(PIRATES_KEY) && describeEmpire(raw)) {
          versions.unshift({raw, key:"guest", at:""});
        }
      }
      setBackups(versions);
    } catch {
      setError("Backups couldn’t load. Try again when connected.");
    } finally {
      setBusy(false);
    }
  }

  async function restoreBackup(raw: string) {
    setBusy(true);
    setError("");
    try {
      await sync.current?.restoreBackup(raw, game);
      close();
    } catch {
      setError("That backup couldn’t be restored. Try again when connected.");
    } finally {
      setBusy(false);
    }
  }

  return <dialog className="cloud-dialog" ref={dialog} aria-labelledby="cloud-title" onCancel={(event) => { event.preventDefault(); close(); }}>
    <button className="cloud-close" type="button" aria-label="Close cloud saves" onClick={close}><X size={20} /></button>
    <h2 id="cloud-title">{user ? "Cloud saves" : "Take your saves with you"}</h2>
    {user
      ? <>
          <p>{user.email}</p>
          <p aria-live="polite">{statusText[status]}</p>
          <div className="cloud-dialog-actions">
            <button type="button" className="orange-button" onClick={() => sync.current?.retry()}>Sync now</button>
            <button type="button" disabled={busy} onClick={() => void signOut()}>Sign out</button>
          </div>
          <button className="cloud-backups" type="button" disabled={busy} onClick={() => void showBackups("pond")}>View pond backups</button>
          <button className="cloud-backups" type="button" disabled={busy} onClick={() => void showBackups("pirates")}>View pirate saves</button>
          {backups && game === "pirates" && <p>Current · {describeEmpire(readProfileText(PIRATES_KEY) ?? "") || "No captain"}. Choosing a save backs up your current empire.</p>}
          {backups?.length === 0 && <p>No alternate {game} saves.</p>}
          {backups?.map(({ raw, at, key }) => <button className="cloud-backups" key={key} type="button" disabled={busy} onClick={() => void restoreBackup(raw)}>{game === "pond" ? "Restore backup from " + new Date(at).toLocaleString() : (key === "guest" ? "Import guest · " : "Restore · ") + describeEmpire(raw)}</button>)}
        </>
      : <>
          <p>Sign in to sync your game progress and worlds across devices. You can keep playing as a guest.</p>
          <label className="cloud-import"><input type="checkbox" checked={importGuest} onChange={(event) => setImportGuest(event.target.checked)} /> Copy saves from this device</label>
          <div className="cloud-dialog-actions">
            <button type="button" className="orange-button" disabled={busy} onClick={() => void signIn()}>Continue with Google</button>
            <button type="button" onClick={close}>Keep playing</button>
          </div>
        </>}
    {error && <p role="alert">{error}</p>}
  </dialog>;
}
