import { ActionPanel, Action, List, showToast, Toast, Icon, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { searchFiles, listTmuxSessions, openFileInSession, createSessionAndOpen } from "./utils";
import * as path from "path";

// ── Session picker ────────────────────────────────────────────────────────────

function SessionPicker({ filePath }: { filePath: string }) {
  const { pop } = useNavigation();
  const [query, setQuery] = useState("");

  const { data: sessions = [], isLoading } = usePromise(listTmuxSessions, []);

  const defaultName = path.basename(path.dirname(filePath));
  const newName = query.trim() || defaultName;
  const filtered = sessions.filter((s) => !query || s.toLowerCase().includes(query.toLowerCase()));

  async function handleCreate() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Creating session…" });
    try {
      await createSessionAndOpen(newName, filePath);
      toast.style = Toast.Style.Success;
      toast.title = `Session "${newName}" created`;
      pop();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed";
      toast.message = String(err);
    }
  }

  async function handleOpen(session: string) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Opening…" });
    try {
      await openFileInSession(session, filePath);
      toast.style = Toast.Style.Success;
      toast.title = path.basename(filePath);
      toast.message = `tmux: ${session}`;
      pop();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed";
      toast.message = String(err);
    }
  }

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Session name or filter existing…"
      filtering={false}
      navigationTitle={path.basename(filePath)}
    >
      <List.Section title="New Session">
        <List.Item
          icon={Icon.Plus}
          title={`"${newName}"`}
          subtitle="Create and attach in a new WezTerm window"
          actions={
            <ActionPanel>
              <Action title={`Create Session "${newName}"`} icon={Icon.Terminal} onAction={handleCreate} />
            </ActionPanel>
          }
        />
      </List.Section>

      {filtered.length > 0 && (
        <List.Section title="Existing Sessions">
          {filtered.map((session) => (
            <List.Item
              key={session}
              icon={Icon.Terminal}
              title={session}
              subtitle="Open a new window in this session"
              actions={
                <ActionPanel>
                  <Action title={`Open in "${session}"`} icon={Icon.Document} onAction={() => handleOpen(session)} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}

// ── File search ───────────────────────────────────────────────────────────────

export default function Command() {
  const [query, setQuery] = useState("");
  const { push } = useNavigation();

  const { data: files = [], isLoading } = usePromise(searchFiles, [query]);

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search files…"
      filtering={false}
      throttle
    >
      {files.length === 0 && !isLoading ? (
        <List.EmptyView icon={Icon.Document} title="No files found" description="Try a different search term" />
      ) : (
        files.map((file) => (
          <List.Item
            key={file.path}
            icon={Icon.Document}
            title={file.name}
            subtitle={file.subtitle}
            actions={
              <ActionPanel>
                <Action
                  title="Pick tmux Session"
                  icon={Icon.Terminal}
                  onAction={() => push(<SessionPicker filePath={file.path} />)}
                />
                <Action.CopyToClipboard title="Copy Path" content={file.path} shortcut={{ modifiers: ["cmd"], key: "." }} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
