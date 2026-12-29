# Shared Pi family folder. A plugin value is a directory containing plugin.json.
# Only trusted, pinned Roam sources belong here: these run on the server.
{ inputs, ... }: {
  den.aspects.apps.pi-roam-extensions.homeManager =
    {
      config,
      lib,
      pkgs,
      ...
    }:
    let
      cfg = config.programs.pi-roam;
      fff = import ./_roam-fff/runtime { inherit pkgs; };
      prompts = if builtins.pathExists ./_pi/prompts then ./_pi/prompts else "/dev/null";
      profile = pkgs.runCommand "pi-roam-profile" { } ''
        ${pkgs.python3}/bin/python3 ${./_roam-profile.py} \
          ${./_pi/AGENTS.md} ${./_pi/agents} ${./_pi/skills} ${prompts} "$out"
      '';
      files = lib.mapAttrs' (
        name: source: lib.nameValuePair "pi/plugins/${name}" { inherit source; }
      ) cfg.plugins;
      # Jail tools: default.nix catalogue plus herdr-core (nix-ai-tools)
      # and chrome-devtools-mcp (this flake), which plain pkgs lacks.
      jailTools = {
        inherit (pkgs)
          git
          python3
          nodejs
          ripgrep
          jq
          fd
          go
          gnutar
          gzip
          file
          nix
          nixfmt
          statix
          nil
          prek
          treefmt
          chromium
          playwright-test
          playwright-mcp
          ;
        herdr-core = inputs.nix-ai-tools.packages.${pkgs.stdenv.hostPlatform.system}.herdr-core;
        chrome-devtools-mcp = inputs.self.packages.${pkgs.stdenv.hostPlatform.system}.chrome-devtools-mcp;
      };
    in
    {
      options.programs.pi-roam.plugins = lib.mkOption {
        type = lib.types.attrsOf lib.types.path;
        default = { };
        description = "Pi Roam plugin directories by manifest name. Merge entries from multiple aspects.";
      };
      config = {
        programs.pi-roam.plugins = {
          "df.fff" = import ./_roam-fff {
            inherit pkgs;
            runtime = fff;
          };
          "df.llama-discovery" = import ./_roam-llama-discovery { inherit pkgs; };
          "df.jails" = import ./_roam-jails/plugin.nix {
            inherit pkgs profile;
            tools = jailTools;
            helpers = [ fff ];
            piRoam = cfg.package;
          };
        };
        xdg.configFile = files // {
          "pi/AGENTS.md".source = "${profile}/AGENTS.md";
          # Link whole directories: Roam scans their children as regular files.
          "pi/prompts".source = "${profile}/prompts";
          "pi/skills".source = "${profile}/skills";
        };
      };
    };
}
