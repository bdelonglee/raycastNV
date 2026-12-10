import { ActionPanel, Action, List, Icon, Color, open, showToast, Toast, closeMainWindow } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState, useMemo } from "react";
import {
  searchGitRepos, RepoItem,
  listTmuxSessionsDetailed, TmuxSession,
  toSessionName, openRepoInTmux, attachToSession,
  openInQSpace, getGithubUrl, listWeztermWindowIds,
  openInWezterm,
} from "./utils";
import { CONFIG_PATH } from "./config";
import { listRexSessions, openRexSession, RexSessionRef } from "./rex";

// ── Session helpers ───────────────────────────────────────────────────────────

function findSession(sessions: TmuxSession[], repoName: string): TmuxSession | undefined {
  return sessions.find((s) => s.name === toSessionName(repoName));
}

function tmuxActionTitle(session: TmuxSession | undefined): string {
  if (!session) return "Open in tmux";
  return session.attached ? "Focus tmux Session" : "Resume in tmux";
}

// ── Repo item ─────────────────────────────────────────────────────────────────

function RepoItem({ repo, sessions, rexSessions }: { repo: RepoItem; sessions: TmuxSession[]; rexSessions: RexSessionRef[] }) {
  const session = findSession(sessions, repo.name);
  const sessionName = toSessionName(repo.name);
  // Rex labels can hold any character: the session is simply named after the repo.
  const rexSession = rexSessions.find((s) => s.label === repo.name);

  async function handleRex() {
    try {
      await openRexSession(repo.name, repo.path, rexSession);
      await closeMainWindow();
    } catch (err) {
      await showToast({ style: Toast.Style.Failure, title: "Rex failed", message: String(err) });
    }
  }

  async function handleTmux() {
    try {
      if (!session) {
        // No session yet — create one at the repo root and open WezTerm.
        const knownIds = await listWeztermWindowIds();
        openRepoInTmux(repo.path, sessionName, knownIds);
      } else {
        // Session exists — attach or focus depending on attached state.
        const knownIds = session.attached ? [] : await listWeztermWindowIds();
        attachToSession(sessionName, knownIds, session.attached);
      }
      await closeMainWindow();
    } catch (err) {
      await showToast({ style: Toast.Style.Failure, title: "Failed", message: String(err) });
    }
  }

  async function handleGithub() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Looking up remote…" });
    try {
      const url = await getGithubUrl(repo.path);
      if (!url) {
        toast.style = Toast.Style.Failure;
        toast.title = "No GitHub remote found";
        return;
      }
      toast.hide();
      await open(url);
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed";
      toast.message = String(err);
    }
  }

  const rexAccessory: List.Item.Accessory = rexSession
    ? { icon: { source: Icon.Dot, tintColor: Color.Purple }, tooltip: "Rex session" }
    : { icon: { source: Icon.Dot, tintColor: Color.SecondaryText }, tooltip: "no Rex session" };

  const sessionAccessory: List.Item.Accessory = session
    ? {
        icon: { source: Icon.Dot, tintColor: session.attached ? Color.Green : Color.Yellow },
        tooltip: session.attached ? "tmux session — attached" : "tmux session — detached",
      }
    : {
        icon: { source: Icon.Dot, tintColor: Color.SecondaryText },
        tooltip: "no tmux session",
      };

  return (
    <List.Item
      icon={Icon.Folder}
      title={repo.name}
      subtitle={repo.subtitle}
      accessories={[rexAccessory, sessionAccessory]}
      actions={
        <ActionPanel>
          <Action
            title={rexSession ? "Switch to Rex Session" : "Open in Rex"}
            icon={Icon.Terminal}
            onAction={handleRex}
          />
          <Action title={tmuxActionTitle(session)} icon={Icon.Terminal} onAction={handleTmux} />
          <Action
            title="Open in QSpace"
            icon={Icon.Finder}
            shortcut={{ modifiers: ["cmd"], key: "o" }}
            onAction={() => openInQSpace(repo.path)}
          />
          <Action.CopyToClipboard
            title="Copy Path"
            content={repo.path}
            shortcut={{ modifiers: ["cmd"], key: "." }}
          />
          <Action
            title="Open on GitHub"
            icon={Icon.Globe}
            shortcut={{ modifiers: ["cmd", "shift"], key: "g" }}
            onAction={handleGithub}
          />
        </ActionPanel>
      }
    />
  );
}

// ── Main command ──────────────────────────────────────────────────────────────

export default function Command() {
  const [query, setQuery] = useState("");
  const { data: repos = [], isLoading } = usePromise(searchGitRepos);
  const { data: sessions = [] } = usePromise(listTmuxSessionsDetailed);
  const { data: rexSessions = [] } = usePromise(listRexSessions);

  const filtered = useMemo(() => {
    if (!query) return repos;
    const q = query.toLowerCase();
    return repos.filter((r) => r.name.toLowerCase().includes(q));
  }, [repos, query]);

  async function handleEditConfig() {
    try {
      const knownIds = await listWeztermWindowIds();
      openInWezterm(CONFIG_PATH, knownIds);
      await closeMainWindow();
    } catch (err) {
      await showToast({ style: Toast.Style.Failure, title: "Failed to open config", message: String(err) });
    }
  }

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Filter repositories…"
      filtering={false}
    >
      {filtered.map((repo) => (
        <RepoItem key={repo.path} repo={repo} sessions={sessions} rexSessions={rexSessions} />
      ))}
      <List.Item
        icon={Icon.Gear}
        title="Edit Config"
        subtitle={CONFIG_PATH.replace(process.env.HOME ?? "", "~")}
        actions={
          <ActionPanel>
            <Action title="Open in Neovim" icon={Icon.Terminal} onAction={handleEditConfig} />
          </ActionPanel>
        }
      />
    </List>
  );
}
