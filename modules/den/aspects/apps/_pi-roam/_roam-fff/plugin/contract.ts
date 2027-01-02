import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { fffPlugin } from "./plugin.js";

// Both spellings share one file-search permission.
export const switches = ["ffgrep", "ffind"] as const;
export const Search = fffPlugin.thing(
  "tools",
  toolSwitches(switches, "FFF search"),
);
export const messages = fffPlugin.messages({
  en: {
    title: "FFF search",
    note: "Use a native index in the current folder on the selected machine. These search permissions are independent of Coding tools.",
    hidden: "No FFF search tools here.",
    grep: "Search file contents (ffgrep)",
    find: "Find files (ffind, fffind)",
  },
});
