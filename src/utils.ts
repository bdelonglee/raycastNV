import { execFile, exec, spawn } from "child_process";
import { getPreferenceValues } from "@raycast/api";
import * as os from "os";
import * as path from "path";

interface Preferences {
  searchRoot: string;
}

// Include homebrew paths and WezTerm's app bundle so Raycast (which doesn't
// source .zshrc) can find fd, tmux, wezterm, and aerospace.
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

export interface FileItem {
  name: string;
  path: string;
  subtitle: string;
}

function getSearchRoot(): string {
  const { searchRoot } = getPreferenceValues<Preferences>();
  return (searchRoot || "~").replace(/^~/, os.homedir());
}

function parseOutput(stdout: string): FileItem[] {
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

// Detached so it survives Raycast tearing down the extension process after closeMainWindow().
function focusNewWeztermWindow(knownIds: number[]): void {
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
        resolve(parseOutput(stdout));
        return;
      }
      // Fallback to find
      const findArgs = [root, "-type", "f",
        "-not", "-path", "*/.git/*",
        "-not", "-path", "*/node_modules/*",
        "-not", "-name", ".DS_Store",
      ];
      if (query) findArgs.push("-name", `*${query}*`);
      execFile("find", findArgs, { env: SHELL_ENV }, (_, out) => {
        resolve(parseOutput(out).slice(0, 200));
      });
    });
  });
}

// knownIds must be captured before calling this, while Raycast is still open.
export function openInWezterm(filePath: string, knownIds: number[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile("wezterm", ["start", "--", "nvim", filePath], { env: SHELL_ENV }, (err) => {
      if (err) { reject(new Error(`Failed to launch WezTerm: ${err.message}`)); return; }
      focusNewWeztermWindow(knownIds);
      resolve();
    });
  });
}

export function listTmuxSessions(): Promise<string[]> {
  return new Promise((resolve) => {
    execFile("tmux", ["list-sessions", "-F", "#{session_name}"], { env: SHELL_ENV }, (err, stdout) => {
      resolve(err ? [] : stdout.trim().split("\n").filter(Boolean));
    });
  });
}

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

// knownIds must be captured before calling this, while Raycast is still open.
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
