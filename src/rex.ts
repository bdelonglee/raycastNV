import { execFile } from "child_process";
import * as fs from "fs";
import * as os from "os";

// Minimal Rex helpers for Git Repos (same approach as the "Rex" extension,
// ~/Documents/PROJECTS/DEV/raycast_rex/src/rex.ts: extensions can't share code).

// The rex CLI lives inside Rex's app bundle and isn't on Raycast's PATH.
const REX_BUNDLED = `${os.homedir()}/Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex`;
const REX = fs.existsSync(REX_BUNDLED) ? REX_BUNDLED : "rex";

const SHELL_ENV = {
  HOME: os.homedir(),
  PATH: ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"].join(":"),
};

export interface RexSessionRef {
  id: string;
  label: string;
}

function rex(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(REX, ["--autostart=false", ...args], { env: SHELL_ENV, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) { reject(new Error((stderr || err.message).trim())); return; }
      resolve(stdout);
    });
  });
}

// Session names and IDs only (fast). Empty if Rex isn't running.
export async function listRexSessions(): Promise<RexSessionRef[]> {
  try {
    const { sessions = [] } = JSON.parse(await rex(["ls", "--json"])) as {
      sessions?: { session_id: string; label: string }[];
    };
    return sessions.map((s) => ({ id: s.session_id, label: s.label }));
  } catch {
    return [];
  }
}

async function switchToRexSession(id: string): Promise<void> {
  const { clients = [] } = JSON.parse(await rex(["client", "ls", "--json"])) as {
    clients?: { client_id: string; connection_state: string; info?: { kind?: string } }[];
  };
  const app = clients.find((c) => c.info?.kind === "app" && c.connection_state === "connected");
  if (!app) throw new Error("The Rex app isn't running");
  await rex(["-C", app.client_id, "do", "session.select", `session_id=${id}`]);
  execFile("open", ["-a", "Rex"], { env: SHELL_ENV });
}

// Edit a file in Neovim in its own Rex session (closes when Neovim quits).
// If that session is still open, just switch to it.
export async function editFileInRex(sessionName: string, filePath: string): Promise<void> {
  const existing = (await listRexSessions()).find((s) => s.label === sessionName);
  let id = existing?.id;
  if (!id) {
    const dir = filePath.slice(0, filePath.lastIndexOf("/")) || "/";
    // Rex keeps a session open after its command exits, so the wrapper kills it
    // once Neovim quits. REX_BIN_DIR is set inside every Rex pane.
    const wrapper = 'nvim "$1"; "$REX_BIN_DIR/rex" kill "$2"';
    const created = JSON.parse(
      await rex(["new", sessionName, "--cwd", dir, "--json", "--", "sh", "-c", wrapper, "sh", filePath, sessionName])
    ) as { session_id: string };
    id = created.session_id;
  }
  await switchToRexSession(id);
}

// Switch to the session named `name`, or create it in `cwd` first.
export async function openRexSession(name: string, cwd: string, existing?: RexSessionRef): Promise<void> {
  let id = existing?.id;
  if (!id) {
    const created = JSON.parse(await rex(["new", name, "--cwd", cwd, "--json"])) as { session_id: string };
    id = created.session_id;
  }
  await switchToRexSession(id);
}
