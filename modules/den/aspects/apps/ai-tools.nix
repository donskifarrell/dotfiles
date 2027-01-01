# Ported from modules/home/claude.nix. The legacy module received `claude-code`
# as a home-manager specialArg; here the aspect closes over the flake `inputs`
# directly, so no specialArg wiring is needed. Requires the `nix-ai-tools` input
# (numtide/nix-ai-tools, formerly llm-agents.nix), which provides `claude-code`,
# `pi` and `herdr`. (omp and paseo-desktop were dropped 2026-09-08 — df moved to
# pi + herdr.)
{ inputs, ... }:
let
  # The stock release profile (thin LTO, line tables) gets rustc SIGKILLed (OOM) on the app crate.
  # Drop LTO and debug info and cap jobs to 4: slower binary, but it builds.
  solidcraftFor =
    system:
    inputs.solidcraft.packages.${system}.solidcraft.overrideAttrs (old: {
      env = (old.env or { }) // {
        CARGO_PROFILE_RELEASE_LTO = "off";
        CARGO_PROFILE_RELEASE_DEBUG = "false";
      };
      # The cargo hook passes -j $NIX_BUILD_CORES itself, so cap it here (a second --jobs is an error).
      preBuild = (old.preBuild or "") + ''
        export NIX_BUILD_CORES=4
      '';
    });
in
{
  # Intentionally NOT following nixpkgs-unstable: numtide builds + pushes to
  # cache.numtide.com against nix-ai-tools' own locked nixpkgs. Overriding the
  # follows changes derivation hashes and turns claude-code/pi into local
  # rebuilds. Keeping the pin costs a second nixpkgs in the lock but gets cache
  # hits. (Cache configured in aspects/core/nix/nix.nix.)
  flake-file.inputs.nix-ai-tools.url = "github:numtide/nix-ai-tools";

  # SolidCraft: Rust CAD, desktop app + `solidcraft-cli mcp`. Own pinned nixpkgs/Rust toolchain (its flake
  # asserts the Rust floor), so no `follows`. Built from source: no binary cache.
  flake-file.inputs.solidcraft.url = "github:tangency-labs/solidcraft";

  flake-file.inputs.jailed-agents = {
    url = "github:andersonjoseph/jailed-agents";
    inputs.nixpkgs.follows = "nixpkgs";
    inputs.llm-agents.follows = "nix-ai-tools";
  };

  perSystem =
    {
      config,
      pkgs,
      system,
      androidToolchain,
      ...
    }:
    let
      inherit (pkgs) lib;
      inherit (inputs.jailed-agents.lib.${system}) makeJailedPi internals;
      # Consume packages/env from the locked BBM module, not live project shell hooks.
      # Unfree allowed: the Android SDK (also used by BBM's devenv) is unfree.
      unfreePkgs = import inputs.nixpkgs {
        inherit system;
        config.allowUnfree = true;
      };
      bbm = import (inputs.bbm + "/devenv.nix") {
        inherit lib;
        pkgs = unfreePkgs;
        # devenv.root: where the launcher mounts the checkout (see pi-jailed below).
        config.devenv.root = "/home/df/dev/bbm";
        inputs = { };
      };
      perms = internals.jail.combinators;
      hooks = config.pre-commit.settings;
      android = androidToolchain unfreePkgs;
      ai = inputs.nix-ai-tools.packages.${system};
      # Provides solidcraft-cli for the "solidcraft" MCP server in _pi/mcp.json (all jails).
      solidcraft = solidcraftFor system;
      # Headless browser for agent checks (Playwright + Chrome DevTools MCP, see _pi/mcp.json). Its
      # profile lives in the jail's tmpfs home, so no host browser data (vivaldi/firefox) is reachable.
      playwrightBrowsers = pkgs.playwright-driver.browsers.override {
        withFirefox = false;
        withWebkit = false;
      };
      # No /etc/fonts in the jail: without fonts every screenshot is tofu.
      fontsConf = pkgs.makeFontsConf {
        fontDirectories = [
          pkgs.dejavu_fonts
          pkgs.liberation_ttf
          pkgs.noto-fonts-color-emoji
        ];
      };
      # The jail mounts only the closure of its packages, not of env values: every store path
      # named in browserEnv must also be listed here.
      browserPkgs = [
        pkgs.chromium
        pkgs.playwright-test
        pkgs.playwright-mcp
        config.packages.chrome-devtools-mcp
        playwrightBrowsers
        fontsConf
      ];
      browserEnv = {
        PLAYWRIGHT_BROWSERS_PATH = "${playwrightBrowsers}";
        PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
        PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "true";
        PUPPETEER_SKIP_DOWNLOAD = "1";
        PUPPETEER_EXECUTABLE_PATH = lib.getExe pkgs.chromium;
        CHROME_PATH = lib.getExe pkgs.chromium;
        CHROME_BIN = lib.getExe pkgs.chromium;
        FONTCONFIG_FILE = "${fontsConf}";
      };
      jail =
        name: packages: env:
        makeJailedPi {
          inherit name;
          # Project env wins over the browser defaults.
          env = browserEnv // env;
          pkg = ai.pi;
          enableNix = false;
          # herdr-core terminal identity, cleanup scope and Pi's resume token.
          fwdEnv = [
            "HC_TERMINAL_ID"
            "HC_TERMINAL_SOCKET"
            "HC_SESSION"
            "HC_SCOPE"
            "HC_RUNTIME"
            "OSC7577_TOKEN"
            # pi-fff database slot chosen by the launcher.
            "FFF_FRECENCY_DB"
            "FFF_HISTORY_DB"
          ];
          baseJailOptions = [
            perms.network
            perms.time-zone
          ]; # Keep bwrap's separate terminal session.
          extraPkgs = [
            pkgs.nodejs
            pkgs.file
            pkgs.fd
            ai.herdr-core
            solidcraft
            # No desktop in the jail. A missing xdg-open makes spawn() throw ENOENT (crashed /stats);
            # exit 1 instead. Jail shares host network: open printed loopback URLs on the host.
            (pkgs.writeShellScriptBin "xdg-open" ''echo "xdg-open: no desktop in the jail; open $* on the host" >&2; exit 1'')
          ]
          ++ browserPkgs
          ++ packages;
          extraJailOptions = [
            (perms.ro-bind "${pkgs.coreutils}/bin/env" "/usr/bin/env")
            # Deliberate escape hatch (df's choice): the core socket lets `hc run`
            # start any command on the host, unjailed. Bound only if a core runs.
            (perms.add-runtime ''
              hc_run="''${XDG_RUNTIME_DIR:-/run/user/$UID}"
              if [ -d "$hc_run/herdr-core" ]; then
                RUNTIME_ARGS+=(--bind "$hc_run/herdr-core" "$hc_run/herdr-core" --setenv XDG_RUNTIME_DIR "$hc_run")
              fi
            '')
          ];
        };
      basic = jail "pi-basic" [ ] { };
      dotfiles =
        jail "pi-dotfiles"
          [
            config.treefmt.build.wrapper
            hooks.package
            hooks.configFile
            pkgs.nix # Parser/evaluator only; the daemon socket is not mounted.
            pkgs.nixfmt
            pkgs.statix
            pkgs.nil
          ]
          {
            # `nix fmt` works without a daemon (formatter is in the jail closure).
            # Flake eval and builds still fail: no daemon, read-only store.
            NIX_CONFIG = "experimental-features = nix-command flakes";
          };
      # build123d/OCP come as PyPI manylinux wheels (not in nixpkgs); no nix-ld here, so the
      # wheels find their system libs via LD_LIBRARY_PATH. Scoped to uv and its children:
      # a jail-wide value would override libstdc++ for pi's node (another nixpkgs pin).
      # glibc is left out: its loader must match the one each binary was linked with.
      uvManylinux = pkgs.writeShellScriptBin "uv" ''
        export LD_LIBRARY_PATH=${lib.makeLibraryPath (lib.remove (lib.getLib pkgs.glibc) pkgs.pythonManylinuxPackages.manylinux2014)}''${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}
        exec ${lib.getExe pkgs.uv} "$@"
      '';
      cad =
        jail "pi-cad"
          (with pkgs; [
            python3
            uvManylinux
            config.packages.openscad-nocheck
            prusa-slicer # CLI slicing = printability check
            gnumake
            glibcLocales
          ])
          {
            # The host LANG is passed in; without locale data prusa-slicer stops at start.
            LOCALE_ARCHIVE = "${pkgs.glibcLocales}/lib/locale/locale-archive";
            UV_PYTHON = lib.getExe pkgs.python3;
            # uv's own Python builds are generic-Linux binaries: they fail without nix-ld.
            UV_PYTHON_DOWNLOADS = "never";
            # Cache is on the jail tmpfs, the venv on the project disk: no hardlinks across them.
            UV_LINK_MODE = "copy";
          };
      app =
        if inputs.bbm.recoveryOnly or false then
          pkgs.writeShellScriptBin "pi-bbm" ''
            echo "The BBM profile requires a normal desktop build." >&2
            exit 1
          ''
        else
          bbmJail;
      bbmJail =
        jail "pi-bbm"
          (
            bbm.packages
            ++ android.packages
            ++ [ android.jdk ]
            ++ (with pkgs; [
              go
              pnpm
              gcc
              gnumake
              pkg-config
              shellcheck
              protobuf
              protoc-gen-go
            ])
          )
          (
            bbm.env
            // android.env
            // {
              JAVA_HOME = android.jdk.home;
              npm_config_manage_package_manager_versions = "false";
            }
          );
    in
    {
      packages = lib.optionalAttrs pkgs.stdenv.hostPlatform.isLinux {
        pi-jailed = pkgs.writeShellApplication {
          name = "pi";
          runtimeInputs = [ pkgs.util-linux ];
          text = ''
            cd -P -- .
            # pi-fff's LMDB locks reader slots by PID. Each jail's pi is PID 2 in its own PID namespace,
            # so two jails on one database collide (EAGAIN, frecency off). One slot per running jail,
            # held by fd 9 for the jail's lifetime. Slots avoid pi-fff's default path (fff/{frecency,history}):
            # a pi without a slot (all taken, or started outside this launcher) uses that path.
            fff="$HOME/.pi/agent/fff"
            for n in 0 1 2 3 4 5 6 7; do
              dir="$fff/slot-$n"
              mkdir -p "$dir"
              exec 9>"$dir/.jail-lock"
              if flock -n 9; then
                export FFF_FRECENCY_DB="$dir/frecency" FFF_HISTORY_DB="$dir/history"
                break
              fi
              exec 9>&-
            done
            case "$PWD/" in
              "$HOME/.dotfiles/"*) cd -- "$HOME/.dotfiles"; exec ${dotfiles}/bin/pi-dotfiles "$@" ;;
              "$HOME/dev/bbm/"*) cd -- "$HOME/dev/bbm"; exec ${app}/bin/pi-bbm "$@" ;;
              "$HOME/dev/glasses-case/"*) cd -- "$HOME/dev/glasses-case"; exec ${cad}/bin/pi-cad "$@" ;;
              # Cwd is mounted writable: refuse home, /tmp and secret stores (+ their parents).
              "$HOME/"|/tmp/|"$HOME/.ssh/"*|"$HOME/.gnupg/"*|"$HOME/.config/"|"$HOME/.config/sops/"*|"$HOME/.local/"|"$HOME/.local/share/"|"$HOME/.local/share/keyrings/"*) ;;
              "$HOME/"*|/tmp/*) exec ${basic}/bin/pi-basic "$@" ;;
            esac
            echo 'pi: choose a directory under home or /tmp, not home itself or a secret store (~/.ssh, ~/.gnupg, ~/.config/sops, keyrings)' >&2
            exit 2
          '';
        };
      };
    };

  den.aspects.apps.ai-tools.homeManager =
    {
      pkgs,
      lib,
      osConfig,
      ...
    }:
    let
      pi = inputs.nix-ai-tools.packages.${pkgs.stdenv.hostPlatform.system}.pi;
      # Copies, not HM symlinks: the jailed pi only sees its own closure of /nix/store.
      # Owns AGENTS.md, the listed agents/extensions/skills and settings.json's keys in
      # _pi/settings.json; everything else in ~/.pi/agent (auth, sessions, other prefs) is Pi's.
      piConfig = pkgs.writeShellScript "pi-config" ''
        set -eu
        d="$HOME/.pi/agent"
        # The jail can write ~/.pi: refuse symlinked dirs, or mkdir/rm/cp would act on their targets.
        for p in "$HOME/.pi" "$d" "$d/agents" "$d/extensions" "$d/extensions/subagent" "$d/skills" "$d/packages"; do
          [ ! -L "$p" ] || { echo "pi-config: $p is a symlink; refusing" >&2; exit 1; }
        done
        mkdir -p "$d/agents" "$d/extensions/subagent" "$d/skills" "$d/packages"
        install -m 0644 ${./_pi/AGENTS.md} "$d/AGENTS.md"
        install -m 0644 ${./_pi/mcp.json} "$d/mcp.json"
        install -m 0644 ${./_pi/models.json} "$d/models.json"
        install -m 0644 -t "$d/agents" ${./_pi/agents}/*.md
        install -m 0644 ${./_pi/extensions/timestamps.ts} "$d/extensions/timestamps.ts"
        install -m 0644 -t "$d/extensions/subagent" ${pi}/libexec/pi/examples/extensions/subagent/{index,agents}.ts
        for skill in ${./_pi/skills}/*; do
          rm -rf "$d/skills/''${skill##*/}"
          cp -rT --no-preserve=mode "$skill" "$d/skills/''${skill##*/}"
        done
        rm -rf "$d/packages/providers"
        cp -rT --no-preserve=mode ${./_pi/packages/providers} "$d/packages/providers"
        s="$d/settings.json"
        [ -s "$s" ] || echo '{}' > "$s"
        t=$(mktemp "$d/.settings.XXXXXX") # not a fixed name: ~/.pi is writable from the jail
        ${pkgs.jq}/bin/jq -s '.[0] * .[1]' "$s" ${./_pi/settings.json} > "$t"
        mv "$t" "$s"
      '';
    in
    {
      home.activation.piConfig = lib.hm.dag.entryAfter [ "writeBoundary" ] "run ${piConfig}";

      home.packages = [
        (solidcraftFor pkgs.stdenv.hostPlatform.system)
        inputs.nix-ai-tools.packages.${pkgs.stdenv.hostPlatform.system}.claude-code
        (
          if osConfig.networking.hostName == "abhaile" then
            inputs.self.packages.${pkgs.stdenv.hostPlatform.system}.pi-jailed
          else
            inputs.nix-ai-tools.packages.${pkgs.stdenv.hostPlatform.system}.pi
        )
      ];
    };
}
