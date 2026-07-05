/// <reference types="@raycast/api">

/* 🚧 🚧 🚧
 * This file is auto-generated from the extension's manifest.
 * Do not modify manually. Instead, update the `package.json` file.
 * 🚧 🚧 🚧 */

/* eslint-disable @typescript-eslint/ban-types */

type ExtensionPreferences = {
  /** Search Root - Root directory for file search (default: ~) */
  "searchRoot": string
}

/** Preferences accessible in all the extension's commands */
declare type Preferences = ExtensionPreferences

declare namespace Preferences {
  /** Preferences accessible in the `open-in-neovim` command */
  export type OpenInNeovim = ExtensionPreferences & {}
  /** Preferences accessible in the `open-in-neovim-tmux` command */
  export type OpenInNeovimTmux = ExtensionPreferences & {}
  /** Preferences accessible in the `tmux-sessions` command */
  export type TmuxSessions = ExtensionPreferences & {}
  /** Preferences accessible in the `git-repos` command */
  export type GitRepos = ExtensionPreferences & {}
}

declare namespace Arguments {
  /** Arguments passed to the `open-in-neovim` command */
  export type OpenInNeovim = {}
  /** Arguments passed to the `open-in-neovim-tmux` command */
  export type OpenInNeovimTmux = {}
  /** Arguments passed to the `tmux-sessions` command */
  export type TmuxSessions = {}
  /** Arguments passed to the `git-repos` command */
  export type GitRepos = {}
}

