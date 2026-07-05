import { execFile, exec, spawn, execSync } from "child_process";
import { getPreferenceValues } from "@raycast/api";
import * as os from "os";
import * as path from "path";
import { loadConfig, isExcluded } from "./config";

interface Preferences {
  searchRoot: string;
}

// Explicit PATH because Raycast doesn't source .zshrc.
const SHELL_ENV = {
  HOME: os.homedir(),
  PATH: [
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/usr/bin",
    "/bin",
    "/usr/sbin",
    "/sbin",
    "/Applications/WezTerm.app/Contents/MacOS",
  ].join(":"),
};

const RESURRECT_DIR = path.join(os.homedir(), ".tmux/plugins/tmux-resurrect/scripts");

// ── Types ─────────────────────────────────────────────────────────────────────

export interface FileItem {
  name: string;
  path: string;
  subtitle: string;
}

export interface RepoItem {
  name: string;
  path: string;
  subtitle: string; // path relative to ~
}

export interface TmuxSession {
  name: string;
  windows: number;
  activeWindow: string;
  attached: boolean;
  lastAttached: Date | null;
}

export interface ResurrectInfo {
  savedAt: Date;
  sessionNames: string[];
}

// ── Internal helpers ──────────────────────────────────────────────────────────

function getSearchRoot(): string {
  const { searchRoot } = getPreferenceValues<Preferences>();
  return (searchRoot || "~").replace(/^~/, os.homedir());
}

function parseFileOutput(stdout: string): FileItem[] {
  return stdout
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((filePath) => ({
      name: path.basename(filePath),
      path: filePath,
      subtitle: path.dirname(filePath).replace(os.homedir(), "~"),
    }));
}

function shellQuote(p: string): string {
  return `'${p.replace(/'/g, "'\\''")}'`;
}

// Detached so it survives Raycast tearing down the extension process after closeMainWindow().
export function focusNewWeztermWindow(knownIds: number[]): void {
  const knownStr = knownIds.join(" ");
  const script = `
KNOWN="${knownStr}"
for i in $(seq 1 20); do
  ALL=$(aerospace list-windows --all 2>/dev/null | grep -i wezterm | awk -F'|' '{gsub(/ /,"",$1); print $1}')
  NEW=""
  for id in $ALL; do
    case " $KNOWN " in *" $id "*) ;; *) NEW="$id" ;; esac
  done
  [ -n "$NEW" ] && aerospace focus --window-id "$NEW" && exit 0
  sleep 0.15
done
`.trim();

  const child = spawn("/bin/bash", ["-c", script], {
    env: SHELL_ENV,
    detached: true,
    stdio: "ignore",
  });
  child.unref();
}

export function listWeztermWindowIds(): Promise<number[]> {
  return new Promise((resolve) => {
    execFile("aerospace", ["list-windows", "--all"], { env: SHELL_ENV }, (err, stdout) => {
      if (err || !stdout.trim()) { resolve([]); return; }
      const ids = stdout
        .split("\n")
        .filter((l) => l.toLowerCase().includes("wezterm"))
        .map((l) => parseInt(l.split("|")[0].trim(), 10))
        .filter((n) => !isNaN(n));
      resolve(ids);
    });
  });
}

// ── File search ───────────────────────────────────────────────────────────────

export function searchFiles(query: string): Promise<FileItem[]> {
  return new Promise((resolve) => {
    const root = getSearchRoot();

    const fdArgs = [
      "--type", "f",
      "--hidden",
      "--exclude", ".git",
      "--exclude", "node_modules",
      "--exclude", ".DS_Store",
      "--max-results", "200",
    ];
    if (query) fdArgs.push(query);
    fdArgs.push(root);

    execFile("fd", fdArgs, { env: SHELL_ENV }, (err, stdout) => {
      if (!err && stdout.trim()) {
        resolve(parseFileOutput(stdout));
        return;
      }
      const findArgs = [root, "-type", "f",
        "-not", "-path", "*/.git/*",
        "-not", "-path", "*/node_modules/*",
        "-not", "-name", ".DS_Store",
      ];
      if (query) findArgs.push("-name", `*${query}*`);
      // Fallback to find if fd is not installed
      execFile("find", findArgs, { env: SHELL_ENV }, (_, out) => {
        resolve(parseFileOutput(out).slice(0, 200));
      });
    });
  });
}

// ── Neovim / WezTerm ─────────────────────────────────────────────────────────

// knownIds must be captured before closeMainWindow() so we can detect the new window.
export function openInWezterm(filePath: string, knownIds: number[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile("wezterm", ["start", "--", "nvim", filePath], { env: SHELL_ENV }, (err) => {
      if (err) { reject(new Error(`Failed to launch WezTerm: ${err.message}`)); return; }
      focusNewWeztermWindow(knownIds);
      resolve();
    });
  });
}

// ── tmux sessions ─────────────────────────────────────────────────────────────

export function listTmuxSessions(): Promise<string[]> {
  return new Promise((resolve) => {
    execFile("tmux", ["list-sessions", "-F", "#{session_name}"], { env: SHELL_ENV }, (err, stdout) => {
      resolve(err ? [] : stdout.trim().split("\n").filter(Boolean));
    });
  });
}

export function listTmuxSessionsDetailed(): Promise<TmuxSession[]> {
  // One execFile per field to avoid tmux format string separator issues entirely.
  // Results are aligned by index since list-sessions preserves session order.
  function field(fmt: string): Promise<string[]> {
    return new Promise((resolve) => {
      execFile("tmux", ["list-sessions", "-F", fmt], { env: SHELL_ENV }, (err, stdout) => {
        resolve(err || !stdout ? [] : stdout.replace(/\r/g, "").split("\n").filter(Boolean));
      });
    });
  }

  return Promise.all([
    field("#{session_name}"),
    field("#{session_windows}"),
    field("#{window_name}"),
    field("#{session_last_attached}"),
    field("#{session_attached}"),
  ]).then(([names, windowCounts, windowNames, lastAttacheds, attacheds]) =>
    names
      .map((name, i) => {
        if (!name.trim()) return null;
        const ts = parseInt(lastAttacheds[i] ?? "0", 10);
        return {
          name: name.trim(),
          windows: parseInt(windowCounts[i] ?? "0", 10) || 0,
          activeWindow: (windowNames[i] ?? "").trim(),
          // #{session_attached} is a client count, not a boolean
          attached: parseInt((attacheds[i] ?? "0").trim(), 10) > 0,
          lastAttached: ts > 0 ? new Date(ts * 1000) : null,
        };
      })
      .filter((s): s is TmuxSession => s !== null && !!s.name)
  ).catch((): TmuxSession[] => []);
}

export function renameSession(oldName: string, newName: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile("tmux", ["rename-session", "-t", oldName, newName], { env: SHELL_ENV }, (err) => {
      if (err) { reject(new Error(`tmux: ${err.message}`)); return; }
      resolve();
    });
  });
}

export function killSession(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile("tmux", ["kill-session", "-t", name], { env: SHELL_ENV }, (err) => {
      if (err) { reject(new Error(`tmux: ${err.message}`)); return; }
      resolve();
    });
  });
}

// Focus whichever WezTerm window AeroSpace knows about first.
// Used when the session is already attached — no new window needed.
function focusExistingWeztermWindow(): void {
  const script = [
    `WIN=$(aerospace list-windows --all 2>/dev/null`,
    `  | grep -i wezterm | awk -F'|' '{gsub(/ /,"",$1); print $1}' | head -1)`,
    `[ -n "$WIN" ] && aerospace focus --window-id "$WIN"`,
  ].join("\n");
  const child = spawn("/bin/bash", ["-c", script], { env: SHELL_ENV, detached: true, stdio: "ignore" });
  child.unref();
}

// knownIds must be captured before closeMainWindow().
// Pass alreadyAttached=true (from TmuxSession.attached) to skip spawning a new window.
export function attachToSession(name: string, knownIds: number[], alreadyAttached = false): void {
  if (alreadyAttached) {
    // Bring the existing WezTerm window into focus — no new window needed.
    focusExistingWeztermWindow();
    return;
  }
  execFile("wezterm", ["start", "--", "tmux", "attach-session", "-t", name], { env: SHELL_ENV });
  focusNewWeztermWindow(knownIds);
}

// knownIds must be captured before closeMainWindow().
export function createAndAttachSession(name: string, knownIds: number[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile("tmux", ["new-session", "-d", "-s", name], { env: SHELL_ENV }, (err) => {
      if (err) { reject(new Error(`tmux: ${err.message}`)); return; }
      execFile("wezterm", ["start", "--", "tmux", "attach-session", "-t", name], { env: SHELL_ENV });
      focusNewWeztermWindow(knownIds);
      resolve();
    });
  });
}

// knownIds must be captured before closeMainWindow().
export function openFileInSession(session: string, filePath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const windowName = path.basename(filePath, path.extname(filePath));
    const nvimCmd = `nvim ${shellQuote(filePath)}`;
    execFile(
      "tmux", ["new-window", "-t", session, "-n", windowName, nvimCmd],
      { env: SHELL_ENV },
      (err) => {
        if (err) { reject(new Error(`tmux: ${err.message}`)); return; }
        exec(`osascript -e 'tell application "WezTerm" to activate'`, { env: SHELL_ENV });
        resolve();
      }
    );
  });
}

// knownIds must be captured before closeMainWindow().
export function createSessionAndOpen(sessionName: string, filePath: string, knownIds: number[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const nvimCmd = `nvim ${shellQuote(filePath)}`;
    execFile("tmux", ["new-session", "-d", "-s", sessionName, nvimCmd], { env: SHELL_ENV }, (err) => {
      if (err) { reject(new Error(`tmux: ${err.message}`)); return; }
      execFile("wezterm", ["start", "--", "tmux", "attach-session", "-t", sessionName], { env: SHELL_ENV });
      focusNewWeztermWindow(knownIds);
      resolve();
    });
  });
}

// ── tmux-resurrect ────────────────────────────────────────────────────────────

export function getResurrectInfo(): ResurrectInfo | null {
  const lastFile = path.join(os.homedir(), ".tmux/resurrect/last");
  try {
    // Check the save file exists and the resurrect plugin is installed
    execSync(`test -f ${shellQuote(lastFile)} && test -d ${shellQuote(RESURRECT_DIR)}`, { env: SHELL_ENV });
  } catch {
    return null;
  }

  try {
    const mtimeStr = execSync(`stat -f %m ${shellQuote(lastFile)}`, { encoding: "utf8", env: SHELL_ENV }).trim();
    const savedAt = new Date(parseInt(mtimeStr, 10) * 1000);

    const content = execSync(`cat ${shellQuote(lastFile)}`, { encoding: "utf8", env: SHELL_ENV });
    const sessionNames = [
      ...new Set(
        content
          .split("\n")
          .filter((l) => l.startsWith("pane\t"))
          .map((l) => l.split("\t")[1])
          .filter(Boolean)
      ),
    ];

    return { savedAt, sessionNames };
  } catch {
    return null;
  }
}

// Starts tmux, restores saved state, then opens WezTerm attached to the first session.
// knownIds must be captured before closeMainWindow().
export function resurrectRestore(knownIds: number[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const restoreScript = path.join(RESURRECT_DIR, "restore.sh");
    // Start the server with a temp session, run the restore, kill the temp session.
    // The restore creates its own sessions; the temp session is just to have a
    // running server for `tmux run-shell` to work.
    const script = [
      `tmux new-session -d -s _raycast_init 2>/dev/null || true`,
      `tmux run-shell ${shellQuote(restoreScript)}`,
      `sleep 1`,
      `tmux kill-session -t _raycast_init 2>/dev/null || true`,
    ].join(" && ");

    exec(script, { env: SHELL_ENV }, (err) => {
      if (err) { reject(new Error(`Restore failed: ${err.message}`)); return; }
      execFile("wezterm", ["start", "--", "tmux", "attach"], { env: SHELL_ENV });
      focusNewWeztermWindow(knownIds);
      resolve();
    });
  });
}

export function resurrectSave(): Promise<void> {
  return new Promise((resolve, reject) => {
    const saveScript = path.join(RESURRECT_DIR, "save.sh");
    execFile("tmux", ["run-shell", saveScript], { env: SHELL_ENV }, (err) => {
      if (err) { reject(new Error(`Save failed: ${err.message}`)); return; }
      resolve();
    });
  });
}

// ── Git repos ─────────────────────────────────────────────────────────────────

// tmux uses . and : as target separators, so sanitise repo names that contain them.
export function toSessionName(name: string): string {
  return name.replace(/[.:/\s]/g, "_");
}

function parseRepoPaths(stdout: string): RepoItem[] {
  const home = os.homedir();
  const seen = new Set<string>();
  return stdout
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((gitDir) => {
      // strip trailing /.git or /.git/
      const repoPath = gitDir.replace(/[/\\]\.git[/\\]?$/, "");
      return { name: path.basename(repoPath), path: repoPath,
               subtitle: repoPath.startsWith(home) ? "~" + repoPath.slice(home.length) : repoPath };
    })
    .filter((r) => { if (seen.has(r.path)) return false; seen.add(r.path); return true; });
}

export function searchGitRepos(): Promise<RepoItem[]> {
  const root = getSearchRoot();
  const { excludeDirs } = loadConfig();
  const BUF = 5 * 1024 * 1024;

  function applyExcludes(repos: RepoItem[]): RepoItem[] {
    return repos.filter((r) => !isExcluded(r.path, excludeDirs));
  }

  return new Promise((resolve) => {
    execFile(
      "fd", ["-H", "-t", "d", "^\\.git$", root, "--max-depth", "8"],
      { env: SHELL_ENV, maxBuffer: BUF },
      (err, stdout) => {
        if (!err && stdout?.trim()) { resolve(applyExcludes(parseRepoPaths(stdout))); return; }
        // Fallback: find
        execFile(
          "find", [root, "-name", ".git", "-type", "d", "-maxdepth", "8"],
          { env: SHELL_ENV, maxBuffer: BUF },
          (_, out) => resolve(applyExcludes(parseRepoPaths(out ?? "")))
        );
      }
    );
  });
}

// Returns the GitHub HTTPS URL for a repo's origin remote, or null if not on GitHub.
export function getGithubUrl(repoPath: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile("git", ["-C", repoPath, "remote", "get-url", "origin"], { env: SHELL_ENV }, (err, stdout) => {
      if (err || !stdout.trim()) { resolve(null); return; }
      const remote = stdout.trim();
      // SSH:   git@github.com:user/repo.git
      const ssh = remote.match(/^git@github\.com:(.+?)(?:\.git)?$/);
      if (ssh) { resolve(`https://github.com/${ssh[1]}`); return; }
      // HTTPS: https://github.com/user/repo.git
      const https = remote.match(/^https?:\/\/github\.com\/(.+?)(?:\.git)?$/);
      if (https) { resolve(`https://github.com/${https[1]}`); return; }
      resolve(null);
    });
  });
}

// Create a new tmux session rooted at repoPath and attach in a new WezTerm window.
// knownIds must be captured before closeMainWindow().
export function openRepoInTmux(repoPath: string, sessionName: string, knownIds: number[]): void {
  execFile("tmux", ["new-session", "-d", "-s", sessionName, "-c", repoPath], { env: SHELL_ENV }, (err) => {
    if (err) return;
    execFile("wezterm", ["start", "--", "tmux", "attach-session", "-t", sessionName], { env: SHELL_ENV });
    focusNewWeztermWindow(knownIds);
  });
}

export function openInQSpace(repoPath: string): void {
  execFile("open", ["-a", "QSpace Pro", repoPath], { env: SHELL_ENV }, (err) => {
    if (err) execFile("open", ["-a", "QSpace", repoPath], { env: SHELL_ENV });
  });
}
