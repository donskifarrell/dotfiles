# Host security tools

Owner: parent. Status: blocked before implementation; this Pi has no herdr CLI and HERDR_ENV is unset. Resume in herdr for required independent security review.

Scope: abhaile and eachtrach only, not scoite tiers. No live switch/deploy or staging. Host composition: modules/den/hosts/{abhaile,eachtrach}.nix. No tracked files named for any of the three tools at intake. No Nix changes or checks yet; leave unrelated junk.md alone.

Proposed: scan both active system closures with vulnix; protect eachtrach's public SSH with Fail2ban; evaluate local-only CrowdSec detection there without a second blocker. Check pinned modules, upstream scan/feed behavior, privacy defaults, resources and port collisions before implementation. Preserve tailnet SSH/deploy/backup and exit-node forwarding. No external log sharing or enrollment by default.

Next: inspect pinned modules, implement minimal aspects, document findings/operations, evaluate both hosts and scope exclusions, verify effective jail/acquisition, independent review. Explicitly distinguish offline tests from live acceptance.
