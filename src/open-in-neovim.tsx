import { ActionPanel, Action, List, showToast, Toast, Icon, closeMainWindow } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { searchFiles, openInWezterm, listWeztermWindowIds } from "./utils";

export default function Command() {
  const [query, setQuery] = useState("");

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
                  title="Open in Neovim"
                  icon={Icon.Terminal}
                  onAction={async () => {
                    try {
                      const knownIds = await listWeztermWindowIds();
                      // Fire before closeMainWindow so WezTerm has a window when
                      // macOS returns focus to it (avoids triggering a second window).
                      openInWezterm(file.path, knownIds);
                      await closeMainWindow();
                    } catch (err) {
                      await showToast({ style: Toast.Style.Failure, title: "Failed to open", message: String(err) });
                    }
                  }}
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
