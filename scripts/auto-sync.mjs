import fs from "fs";
import path from "path";
import { execSync } from "child_process";

const ROOT = process.cwd();
const isWatch = process.argv.includes("--watch");
const customMsg = process.argv
  .slice(2)
  .filter((a) => a !== "--watch")
  .join(" ")
  .trim();

const IGNORE_DIRS = new Set([".git", "node_modules", ".next", ".venv"]);
let timer = null;
let syncing = false;
let pending = false;

function run(cmd, ignoreError = false) {
  try {
    return execSync(cmd, {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, SKIP_POST_COMMIT_PUSH: "1" },
    }).trim();
  } catch (err) {
    if (ignoreError) return "";
    const msg = (err.stderr || err.message || "").toString().trim();
    throw new Error(msg || `Command failed: ${cmd}`);
  }
}

function syncNow(messageOverride = "") {
  if (syncing) {
    pending = true;
    return;
  }
  syncing = true;
  try {
    run("git add -A");
    const status = run("git status --porcelain");
    if (!status) {
      if (!isWatch) {
        console.log("[GitHub Sync] ไม่มีการเปลี่ยนแปลงใหม่ (Working tree clean)");
      }
      return;
    }

    const changedFiles = status
      .split(/\r?\n/)
      .map((line) => line.slice(3).trim())
      .filter(Boolean);

    const now = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Bangkok" });
    const summary =
      changedFiles.length <= 3
        ? changedFiles.join(", ")
        : `${changedFiles.slice(0, 3).join(", ")} +${changedFiles.length - 3} files`;
    const commitMsg = messageOverride || `chore(sync): update ${summary} (${now})`;

    console.log(`[GitHub Sync] กำลัง Commit: ${commitMsg}`);
    execSync(`git commit -m ${JSON.stringify(commitMsg)}`, {
      cwd: ROOT,
      stdio: "inherit",
      env: { ...process.env, SKIP_POST_COMMIT_PUSH: "1" },
    });

    console.log("[GitHub Sync] กำลัง Push ขึ้น GitHub (origin main)...");
    execSync("git push -u origin main", {
      cwd: ROOT,
      stdio: "inherit",
    });
    console.log("[GitHub Sync] อัปโหลดขึ้น GitHub สำเร็จแล้ว!");
  } catch (err) {
    console.error(`[GitHub Sync] Error: ${err.message}`);
  } finally {
    syncing = false;
    if (pending) {
      pending = false;
      setTimeout(() => syncNow(), 1500);
    }
  }
}

if (!isWatch) {
  syncNow(customMsg);
} else {
  console.log("[GitHub Auto-Watch] กำลังเฝ้าดูการแก้ไขไฟล์... (Debounce 5 วินาที -> Auto Commit & Push)");
  console.log("[GitHub Auto-Watch] กด Ctrl+C เพื่อหยุด");
  syncNow();

  const watchDir = (dir) => {
    try {
      fs.watch(dir, { recursive: true }, (_eventType, filename) => {
        if (!filename) return;
        const normalized = filename.replace(/\\/g, "/");
        const top = normalized.split("/")[0];
        if (IGNORE_DIRS.has(top) || normalized.endsWith(".db") || normalized.endsWith(".db-journal")) {
          return;
        }
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          syncNow();
        }, 5000);
      });
    } catch (err) {
      console.error("[GitHub Auto-Watch] Watch error:", err.message);
      process.exit(1);
    }
  };

  watchDir(ROOT);
}
