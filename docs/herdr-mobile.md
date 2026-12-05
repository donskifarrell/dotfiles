# Herdr phone app via herdr-core

`dev.tools.herdr` installs `herdr-core` (`hc`) next to the herdr TUI on abhaile and in every `dev` guest.

## Model

- **Two separate runtimes.** The herdr TUI (`herdr`, `herdr --remote scoite-<name>`) runs its own server. The phone app
  talks only to herdr-core. Agents started in a TUI pane never show on the phone; start them with
  `hc run --bg --name <n> <cmd>` (or attach later with `hc attach <n>`, Ctrl+\ detaches). Both coexist; nothing in
  the TUI workflow changes.
- **Transport is plain SSH.** The phone runs `herdr-core connect` over ssh (found on PATH, else `~/.local/bin`). The core
  auto-starts as a systemd user unit on first use. No listening port. No Herdr account or relay.
- **abhaile is the hub.** The phone reaches abhaile over the tailnet (Tailscale SSH is on there, so no key setup).
  Guests are not on the tailnet, so add them to abhaile's core; their terminals are relayed in the same list/stream:

```sh
hc machine add scoite-bbm    # uses the ssh alias scoite generated; runtime state in ~/.local/state/herdr-core
hc run --on scoite-bbm --cwd /workspace --bg --name agent pi
hc ls                        # abhaile + scoite-bbm together
```

## Limits / gotchas

- A stopped guest shows as disconnected; core retries. `scoite rm` → `hc machine rm <name>`.
- Guests have `linger = true`, so their core survives ssh logout. abhaile does not (GNOME login keeps the user manager
  alive); hc tries to enable linger itself and `hc server status` warns if it cannot.
- Core has no auth beyond ssh: anyone who can ssh in as df/iosta controls every terminal.
- Running guests pick up the new package only after `scoite stop` + `scoite start`.
- Not verified: the phone app actually listing relayed guest terminals (the API relays them; app behaviour unobserved).
