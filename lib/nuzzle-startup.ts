import { version } from "../package.json";

export const nuzzleStartedEvent = "nuzzle:started";
export const nuzzleRetryParam = "__nuzzle_retry";

// Keep the loading screen readable before the application stylesheet arrives.
export const nuzzleStartupCss = `
.app-boot {
  position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center;
  justify-content: center; gap: 14px; background: linear-gradient(145deg, #403672, #21194d 55%, #180f38);
  color: #f9f7ff; font: 750 1.5rem/1.5 var(--font-sans, system-ui, sans-serif); letter-spacing: -.04em;
}
:root:is([data-nuzzle-theme="green"], [data-nuzzle-theme="coral"]) .app-boot {
  background: linear-gradient(145deg, #79a98e, #165e57 55%, #064346); color: #fff7ed;
}
.app-boot-icon { width: 104px; height: 104px; }
.app-boot-icon > rect { opacity: 0; }
.app-boot-retry:not([hidden]) { display: grid; gap: 8px; text-align: center; font-size: 1rem; letter-spacing: 0; }
.app-boot-retry a { color: inherit; text-decoration: underline; padding: 8px; }
.app-boot-retry small { font-size: .75rem; font-weight: 400; }
`;

const recoveryDocument = `<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#21194d"><title>Nuzzle</title>
<style>${nuzzleStartupCss}</style></head><body><main class="app-boot">
<span>Nuzzle</span><div id="nuzzle-startup-retry" class="app-boot-retry">
<a href="">Nuzzle neu laden</a><small>Version ${version}</small>
</div></main></body></html>`;

// The inline async module can run before a blocking stylesheet or client bundle.
export const nuzzleStartupScript = `
(() => {
  const retryKey = "nuzzle-startup-retried";
  const timeout = 15000;
  const deadline = Date.now() + timeout;
  let navigating = false;
  const ready = () => document.querySelector(".app-shell, .household-recovery") !== null;
  const retryUrl = () => {
    const url = new URL(location.href);
    url.searchParams.set("${nuzzleRetryParam}", Date.now().toString(36));
    return url.href;
  };
  const navigate = () => {
    navigating = true;
    location.replace(retryUrl());
  };
  const canRetry = () => {
    if (!navigator.onLine) return false;
    try {
      if (sessionStorage.getItem(retryKey)) return false;
      sessionStorage.setItem(retryKey, "1");
      return true;
    } catch {
      return false;
    }
  };
  const showRetry = () => {
    // A stalled parser or render-blocking CSS can make even an existing link
    // unusable. Replace only the failed startup document with a local fallback.
    const pendingStyles = document.readyState !== "complete" &&
      Array.from(document.querySelectorAll('link[rel="stylesheet"]')).some(link => !link.sheet);
    if (pendingStyles || !document.querySelector("#nuzzle-startup-retry a")) {
      document.open();
      document.write(${JSON.stringify(recoveryDocument).replaceAll("<", "\\u003c")});
      document.close();
      listen();
    }
    const retry = document.getElementById("nuzzle-startup-retry");
    const link = retry.querySelector("a");
    link.href = retryUrl();
    link.onclick = (event) => {
      event.preventDefault();
      navigate();
    };
    retry.hidden = false;
  };
  const check = () => {
    if (navigating) return;
    if (ready()) {
      finish();
      return;
    }
    if (document.visibilityState !== "visible" || Date.now() < deadline) return;
    if (canRetry()) {
      navigate();
      return;
    }
    showRetry();
  };
  const timer = setTimeout(check, timeout);
  const finish = () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", check);
    document.removeEventListener("resume", check);
    window.removeEventListener("pageshow", check);
    window.removeEventListener("focus", check);
    window.removeEventListener("online", check);
    window.removeEventListener("${nuzzleStartedEvent}", onStarted);
    try {
      sessionStorage.removeItem(retryKey);
    } catch {
      // Session storage is optional for normal startup.
    }
  };
  const onStarted = () => { if (ready()) finish(); };
  const listen = () => {
    document.addEventListener("visibilitychange", check);
    document.addEventListener("resume", check);
    window.addEventListener("pageshow", check);
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    window.addEventListener("${nuzzleStartedEvent}", onStarted, { once: true });
  };
  listen();
  // An async guard can also execute after React has finished its initial render.
  check();
})();
`;
