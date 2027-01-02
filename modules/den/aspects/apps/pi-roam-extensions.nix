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
      # Trusted additions to the pinned nixpkgs set.
      jailTools = {
        devenv = inputs.devenv.packages.${pkgs.stdenv.hostPlatform.system}.devenv;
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
          "df.messages" = ./_pi-roam/_roam-messages/plugin;
          "df.vulnix" = ./_pi-roam/_roam-vulnix/plugin;
          "df.fff" = import ./_pi-roam/_roam-fff {
            inherit pkgs;
            runtime = fff;
          };
          "df.llama-discovery" = import ./_pi-roam/_roam-llama-discovery { inherit pkgs; };
          "df.jails" = import ./_pi-roam/_roam-jails/plugin.nix {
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
