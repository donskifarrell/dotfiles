# Local jails

Owner only: Settings → Things → New → Machines → Local jail. Browse or paste a canonical absolute project directory, inspect it, and approve the displayed profile. When no `jail.nix` exists, choose **Add basic jail.nix** to write a basic one, review the re-inspected plan, then approve again. The server needs the matching `roam-jail` backend. Creation builds a pinned launcher. In this machine’s own settings choose Refresh jail, review the proposal, then Approve and refresh. Finish running work first. Connections reset and temporary files may be lost.

Select `/workspace` as the folder. Restrict other machines, especially This device, before granting access to a session. A jail does not revoke other machine or plugin permissions. Separate connections share the project but not ephemeral home or temporary files.
