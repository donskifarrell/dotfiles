# Local jail backend

Run these commands from `backend/` as the Pi server user. Use a trusted `HOME` and `PATH`.
The packaged version pins the backend and its Python modules together. Use Python 3.12 or later,
Bubblewrap with `--bind-fd` and `--disable-userns`, unprivileged user namespaces and Linux OverlayFS.
Use NixOS with `ip` at `/run/current-system/sw/bin/ip` for routed proxy connections.

```sh
project=$(realpath example)
review=$(./roam-jail inspect "$project") || exit 1
jq '{name, config, sources, summary}' <<<"$review"
```

Only after owner approval:

```sh
./roam-jail build "$project" "$(jq -r .digest <<<"$review")"
```

Both commands accept two more arguments: a JSON draft and a `true` or `false` save flag.
An empty draft selects the file or defaults. Use identical arguments for both commands.
`inspect` never writes the project. `build` checks the digest and resolves packages before
it writes a requested file. To replace an existing file, append `--replace` to `build`. This discards comments and formatting.

Pass the absolute launcher path to `new Connection({command:[launcher]})`.
The client appends `serve --token HEX`. The daemon owns stdout.
Each connection gets private processes, loopback, `/tmp` and `/home/agent`.

## Approval boundary

`manifest.py` parses literal data, not Nix expressions. The maximum file size is 64 KiB for
`jail.nix` and 1 MiB for `devenv.nix`. The review covers the files, directory identities,
configuration, save flag, backend code and tool paths. It does not freeze checkout contents.
Project edits and changed devenv hooks can take effect in subsequent connections.
Only enable devenv on a project you trust with all granted access.

`runtime.py` reopens each directory without following symlinks. It checks the device, inode, creation time, permissions and
owner before it passes the descriptor to Bubblewrap. Keep credentials, host-control sockets,
submounts and host-executed hooks out of every selected directory. A read-only mount does not
prevent connections to Unix sockets. Do not mount another copy of the running backend or Pi state.
The host account, plugin code, launcher directory and host profiles must be trusted.
This shares the host kernel. There are no added resource limits.

## Network

`network.py` supplies an HTTP proxy with CONNECT support. All policies use a private network
namespace. Software that ignores the proxy variables cannot connect directly. No UDP forwarding.
The broker checks numeric destinations and binds each connection to its selected interface.
Only `internet = "host"` allows host DNS. Other modes require numeric addresses.

- `host` permits host loopback services. These can include privileged APIs.
- `lan` permits directly attached private IPv4 and unique local IPv6 addresses.
- `tailscale` permits peer addresses through `tailscale0`. It does not grant subnet routes.
- `internet = "host"` uses the host route to public addresses. It follows changes to the host exit node.
- `internet = "direct"` requires a single physical default uplink for the address family.
- `internet = "exit-node"` is rejected. Binding to `tailscale0` cannot pin a peer if the host changes exit.

These controls apply to the first TCP destination. An allowed service can relay traffic elsewhere.
With private Nix enabled, missing packages build inside the jail. Otherwise the host provisions approved pinned packages independently of jail networking.

## Nix state

`overlay.py` keeps one private mount namespace per project while connections use it.
The holder mounts the host store as the lower layer. New files go to a private upper layer.
`~/.roam-jails/` holds launchers and persistent project state. The project key includes its
absolute path, owner, device, inode and creation time. All Nix-enabled connections to the same project trust this state.
Do not share a project between different trust levels.

The host exports registration data with `nix-store --dump-db` on build. `init_store.py` imports it
inside the jail under a lock. Nix runs locally with its inner build sandbox disabled. The outer
Bubblewrap restrictions still apply. The host daemon socket and its writable database are absent.
The complete host store is readable. This can expose unrelated sources and generated configuration.

Do not collect host store paths while the overlay is in use. The jail does not register host GC roots.
An interrupted substitution or host GC can leave stale metadata or a partial upper layer.
Stop connections before recovery. Keep the affected project state for diagnosis. Use a fresh project
checkout for a new store. A refresh updates registrations but does not repair corrupt private paths.

Run `./test.sh` for parser, proxy and real daemon checks. It uses disposable state inside this directory.
