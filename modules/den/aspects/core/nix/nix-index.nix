{ inputs, ... }:
{
  den.aspects.core.nix.nix-index = {
    os = _: {
      home-manager.sharedModules = [ inputs.nix-index-database.homeModules.default ];
    };

    homeManager =
      { config, pkgs, ... }:
      {
        programs.nix-index-database.comma.enable = true;
        programs.command-not-found.enable = false;
        programs.nix-index = {
          enable = true;
          enableBashIntegration = true;
          # HM's fish hook execs a store-path wrapper unguarded: if that path is missing,
          # fish reports the wrapper itself as not found and recurses until the stack limit.
          enableFishIntegration = false;
        };
        programs.fish.interactiveShellInit = ''
          function __fish_command_not_found_handler --on-event fish_command_not_found
              set -l cnf ${config.programs.nix-index.package}/etc/profile.d/command-not-found.sh
              if test -r $cnf -a -x ${pkgs.bash}/bin/bash
                  ${pkgs.bash}/bin/bash -c 'source "$0"; command_not_found_handle "$@"' $cnf $argv
              else
                  printf 'fish: Unknown command: %s\n' $argv[1] >&2
              end
          end
        '';
      };
  };
}
