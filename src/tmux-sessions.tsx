import {
  ActionPanel, Action, List, Form, Icon, Color,
  useNavigation, closeMainWindow, confirmAlert, Alert, showToast, Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  listTmuxSessionsDetailed, TmuxSession, ResurrectInfo,
  attachToSession, createAndAttachSession, renameSession, killSession,
  resurrectRestore, resurrectSave, listWeztermWindowIds, getResurrectInfo,
} from "./utils";

// ── Rename form ───────────────────────────────────────────────────────────────

function RenameForm({ session, onDone }: { session: string; onDone: () => void }) {
  const { pop } = useNavigation();

  async function handleSubmit(values: { newName: string }) {
    const name = values.newName.trim();
    if (!name || name === session) { pop(); return; }
    try {
      await renameSession(session, name);
      onDone();
      pop();
    } catch (err) {
      await showToast({ style: Toast.Style.Failure, title: "Rename failed", message: String(err) });
    }
  }

  return (
    <Form
      navigationTitle={`Rename "${session}"`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Rename" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="newName" title="New name" defaultValue={session} />
    </Form>
  );
}

// ── Empty state ───────────────────────────────────────────────────────────────

function EmptyView({ query, resurrect, onCreated }: {
  query: string;
  resurrect: ResurrectInfo | null;
  onCreated: () => void;
}) {
  const name = query.trim();

  async function handleCreate() {
    if (!name) return;
    try {
      const knownIds = await listWeztermWindowIds();
      createAndAttachSession(name, knownIds);
      await closeMainWindow();
    } catch (err) {
      await showToast({ style: Toast.Style.Failure, title: "Failed", message: String(err) });
    }
  }

  async function handleRestore() {
    try {
      const knownIds = await listWeztermWindowIds();
      resurrectRestore(knownIds);
      await closeMainWindow();
    } catch (err) {
      await showToast({ style: Toast.Style.Failure, title: "Restore failed", message: String(err) });
    }
  }

  const description = resurrect
    ? `Last save: ${resurrect.sessionNames.join(", ")} — ${resurrect.savedAt.toLocaleString()}`
    : "No saved state found";

  return (
    <List.EmptyView
      icon={Icon.Terminal}
      title="No tmux sessions"
      description={description}
      actions={
        <ActionPanel>
          {name && <Action title={`Create "${name}"`} icon={Icon.Plus} onAction={handleCreate} />}
          {resurrect && (
            <Action
              title={`Restore ${resurrect.sessionNames.length} Session${resurrect.sessionNames.length !== 1 ? "s" : ""}`}
              icon={Icon.ArrowClockwise}
              onAction={handleRestore}
            />
          )}
        </ActionPanel>
      }
    />
  );
}

// ── Session item ──────────────────────────────────────────────────────────────

function SessionItem({ session, onMutate }: { session: TmuxSession; onMutate: () => void }) {
  const { push } = useNavigation();

  async function handleSwitch() {
    try {
      // If already attached, we just focus the existing window — no new WezTerm needed.
      const knownIds = session.attached ? [] : await listWeztermWindowIds();
      attachToSession(session.name, knownIds, session.attached);
      await closeMainWindow();
    } catch (err) {
      await showToast({ style: Toast.Style.Failure, title: "Failed", message: String(err) });
    }
  }

  async function handleKill() {
    const confirmed = await confirmAlert({
      title: `Kill "${session.name}"?`,
      message: "All windows in this session will be closed.",
      primaryAction: { title: "Kill", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await killSession(session.name);
      onMutate();
    } catch (err) {
      await showToast({ style: Toast.Style.Failure, title: "Kill failed", message: String(err) });
    }
  }

  const accessories: List.Item.Accessory[] = [
    session.attached
      ? { icon: { source: Icon.Dot, tintColor: Color.Green }, tooltip: "Attached" }
      : { icon: { source: Icon.Dot, tintColor: Color.SecondaryText }, tooltip: "Detached" },
    { text: `${session.windows}w`, tooltip: `${session.windows} window${session.windows !== 1 ? "s" : ""}` },
    ...(session.lastAttached ? [{ date: session.lastAttached, tooltip: "Last attached" }] : []),
  ];

  return (
    <List.Item
      icon={Icon.Terminal}
      title={session.name}
      subtitle={session.activeWindow}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action title="Switch To" icon={Icon.ArrowRight} onAction={handleSwitch} />
          <Action
            title="Rename"
            icon={Icon.Pencil}
            shortcut={{ modifiers: ["cmd"], key: "r" }}
            onAction={() => push(<RenameForm session={session.name} onDone={onMutate} />)}
          />
          <Action
            title="Kill Session"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={{ modifiers: ["ctrl"], key: "x" }}
            onAction={handleKill}
          />
        </ActionPanel>
      }
    />
  );
}

// ── Main command ──────────────────────────────────────────────────────────────

export default function Command() {
  const [query, setQuery] = useState("");
  const { data: sessions = [], isLoading, revalidate } = usePromise(listTmuxSessionsDetailed, []);

  const resurrect = getResurrectInfo();
  const filtered = sessions.filter((s) => !query || s.name.toLowerCase().includes(query.toLowerCase()));
  const exactMatch = sessions.some((s) => s.name === query.trim());
  const newName = query.trim();

  async function handleCreate() {
    if (!newName) return;
    try {
      const knownIds = await listWeztermWindowIds();
      createAndAttachSession(newName, knownIds);
      await closeMainWindow();
    } catch (err) {
      await showToast({ style: Toast.Style.Failure, title: "Failed", message: String(err) });
    }
  }

  async function handleSave() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Saving sessions…" });
    try {
      await resurrectSave();
      toast.style = Toast.Style.Success;
      toast.title = "Sessions saved";
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Save failed";
      toast.message = String(err);
    }
  }

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Switch to, or type a name to create…"
      filtering={false}
    >
      {sessions.length === 0 && !isLoading ? (
        <EmptyView query={query} resurrect={resurrect} onCreated={revalidate} />
      ) : (
        <>
          {newName && !exactMatch && (
            <List.Item
              icon={Icon.Plus}
              title={`Create "${newName}"`}
              subtitle="New tmux session"
              actions={
                <ActionPanel>
                  <Action title={`Create "${newName}"`} icon={Icon.Plus} onAction={handleCreate} />
                </ActionPanel>
              }
            />
          )}
          {filtered.map((s) => (
            <SessionItem key={s.name} session={s} onMutate={revalidate} />
          ))}
          {/* Global save action available from any item via ⌘S */}
          {filtered.length > 0 && (
            <List.Item
              icon={Icon.SaveDocument}
              title="Save sessions"
              subtitle="tmux-resurrect"
              actions={
                <ActionPanel>
                  <Action
                    title="Save Sessions"
                    icon={Icon.SaveDocument}
                    shortcut={{ modifiers: ["cmd"], key: "s" }}
                    onAction={handleSave}
                  />
                </ActionPanel>
              }
            />
          )}
        </>
      )}
    </List>
  );
}
