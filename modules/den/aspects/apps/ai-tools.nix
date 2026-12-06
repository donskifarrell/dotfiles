# Ported from modules/home/claude.nix. The legacy module received `claude-code`
# as a home-manager specialArg; here the aspect closes over the flake `inputs`
# directly, so no specialArg wiring is needed. Requires the `nix-ai-tools` input
# (numtide/nix-ai-tools, formerly llm-agents.nix), which provides `claude-code`,
# `pi` and `herdr`. (omp and paseo-desktop were dropped 2026-09-08 — df moved to
# pi + herdr.)
{ inputs, ... }:
{
  # Intentionally NOT following nixpkgs-unstable: numtide builds + pushes to
  # cache.numtide.com against nix-ai-tools' own locked nixpkgs. Overriding the
  # follows changes derivation hashes and turns claude-code/pi into local
  # rebuilds. Keeping the pin costs a second nixpkgs in the lock but gets cache
  # hits. (Cache configured in aspects/core/nix/nix.nix.)
  flake-file.inputs.nix-ai-tools.url = "github:numtide/nix-ai-tools";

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
      bbm = import (inputs.bbm + "/devenv.nix") {
        inherit pkgs lib;
        config = { };
        inputs = { };
      };
      perms = internals.jail.combinators;
      hooks = config.pre-commit.settings;
      android = androidToolchain (
        import inputs.nixpkgs {
          inherit system;
          config.allowUnfree = true;
        }
      );
      jail =
        name: packages: env:
        makeJailedPi {
          inherit name env;
          pkg = inputs.nix-ai-tools.packages.${system}.pi;
          enableNix = false;
          baseJailOptions = [
            perms.network
            perms.time-zone
          ]; # Keep bwrap's separate terminal session.
          extraPkgs = [
            pkgs.nodejs
            pkgs.file
            pkgs.fd
          ]
          ++ packages;
          extraJailOptions = [
            (perms.ro-bind "${pkgs.coreutils}/bin/env" "/usr/bin/env")
          ];
        };
      basic = jail "pi-basic" [ ] { };
      dotfiles = jail "pi-dotfiles" [
        config.treefmt.build.wrapper
        hooks.package
        hooks.configFile
        pkgs.nix # Parser/evaluator only; the daemon socket is not mounted.
        pkgs.nixfmt
        pkgs.statix
        pkgs.nil
      ] { };
      app =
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
          text = ''
            cd -P -- .
            case "$PWD/" in
              "$HOME/.dotfiles/"*) cd -- "$HOME/.dotfiles"; exec ${dotfiles}/bin/pi-dotfiles "$@" ;;
              "$HOME/dev/bbm/"*) cd -- "$HOME/dev/bbm"; exec ${app}/bin/pi-bbm "$@" ;;
              "$HOME/"|"$HOME/".*|/tmp/) ;;
              "$HOME/"*|/tmp/*) exec ${basic}/bin/pi-basic "$@" ;;
            esac
            echo 'pi: choose a project directory under home or /tmp, not home or a private config directory' >&2
            exit 2
          '';
        };
      };
    };

  den.aspects.apps.ai-tools.homeManager =
    { pkgs, osConfig, ... }:
    {
      home.packages = [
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
