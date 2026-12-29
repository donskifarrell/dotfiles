// The Nix package replaces this module with a store reference to its own backend.
import { homedir } from "node:os";
import { join } from "node:path";
export const backend = process.env.ROAM_JAIL_BACKEND ?? join(homedir(), ".local/lib/roam-jails/backend/roam-jail");
