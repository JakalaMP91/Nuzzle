// With no channel, Playwright uses its installed Chromium headless shell.
export function browserLaunchOptions(env = process.env) {
  return env.BROWSER_CHANNEL ? { channel: env.BROWSER_CHANNEL } : {};
}
