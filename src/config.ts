import * as fs from "fs";
import * as os from "os";
import * as path from "path";

// ── Config file ───────────────────────────────────────────────────────────────
//
// Location: ~/.config/nvim-opener/config.json
//
// Edit it directly (or via the "Edit Config" action in Git Repos).
// All paths support ~ for the home directory.

const CONFIG_DIR = path.join(os.homedir(), ".config", "nvim-opener");
export const CONFIG_PATH = path.join(CONFIG_DIR, "config.json");

export interface Config {
  // Directories that are never scanned when searching for git repos.
  excludeDirs: string[];
}

const DEFAULTS: Config = {
  excludeDirs: [
    "~/Library",
    "~/.Trash",
    "~/.cache",
    "~/.local/share/nvim", // lazy.nvim plugins — each is its own git repo
    "~/go/pkg",
  ],
};

// Reads the config file, creating it with defaults if it doesn't exist yet.
export function loadConfig(): Config {
  try {
    const raw = fs.readFileSync(CONFIG_PATH, "utf8");
    const parsed: Partial<Config> = JSON.parse(raw);
    // Merge so new keys added in future versions get default values.
    return { ...DEFAULTS, ...parsed };
  } catch {
    // Missing or malformed — write the defaults so the user has a template.
    try {
      fs.mkdirSync(CONFIG_DIR, { recursive: true });
      fs.writeFileSync(CONFIG_PATH, JSON.stringify(DEFAULTS, null, 2) + "\n", { flag: "wx" });
    } catch {
      // Already exists or not writable — carry on with in-memory defaults.
    }
    return { ...DEFAULTS };
  }
}

// Returns true if filePath starts with any of the excluded directories.
export function isExcluded(filePath: string, excludeDirs: string[]): boolean {
  const target = path.normalize(filePath);
  return excludeDirs.some((dir) => {
    const expanded = path.normalize(dir.replace(/^~/, os.homedir()));
    return target === expanded || target.startsWith(expanded + path.sep);
  });
}
