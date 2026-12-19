import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const read = (file) => readFileSync(file, "utf8");
const { version } = JSON.parse(read("package.json"));
const lock = JSON.parse(read("package-lock.json"));
const errors = [];

if (!/^\d+\.\d+\.\d+$/.test(version) || lock.version !== version || lock.packages?.[""]?.version !== version) {
  errors.push("Paketversion und beide Versionsfelder in package-lock.json prüfen.");
}
if (
  read("CHANGELOG.md")
    .match(/^## (.+)$/m)?.[1]
    .trim() !== version
) {
  errors.push("Die erste Überschrift im Änderungsprotokoll muss zur Release-Version passen.");
}
if (git("status", "--porcelain", "--untracked-files=all")) {
  errors.push("Vor dem Release alle zugehörigen Änderungen prüfen und committen. Fremde Arbeit erhalten.");
}
if (git("tag", "--list", "v" + version)) {
  errors.push("Für diese Version existiert bereits ein Tag. Für ein neues Release die Version erhöhen.");
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log("Release-Kandidat", version, "aus Commit", git("rev-parse", "HEAD"));
}
