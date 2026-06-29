import { ActionPanel, Action, List, showToast, Toast, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { searchFiles, openInWezterm } from "./utils";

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
                    const toast = await showToast({ style: Toast.Style.Animated, title: "Opening…" });
                    try {
                      await openInWezterm(file.path);
                      toast.style = Toast.Style.Success;
                      toast.title = file.name;
                      toast.message = file.subtitle;
                    } catch (err) {
                      toast.style = Toast.Style.Failure;
                      toast.title = "Failed to open";
                      toast.message = String(err);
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
