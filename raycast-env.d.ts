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
}

declare namespace Arguments {
  /** Arguments passed to the `open-in-neovim` command */
  export type OpenInNeovim = {}
  /** Arguments passed to the `open-in-neovim-tmux` command */
  export type OpenInNeovimTmux = {}
}

