# role-workstation — the concerns shared by any interactive developer machine
# (desktop today; a dev guest later). Base system + shell/dev/cli home apps.
# It does NOT pull in a DE, GPU, or gaming — that is role-desktop's job.
{ den, ... }:
{
  den.aspects.roles.workstation.includes = with den.aspects; [
    # Desktop networking — moved here out of roles.default (2026-07-14) so
    # microVM guests / servers don't inherit a desktop network daemon (boot
    # time + RAM) or open-firewall mDNS.
    core.network.avahi
    core.network.manager

    core.network.ssh
    core.nix.nix-index

    apps.bundles.browsers
    apps.bundles.media
    apps.bundles.security
    apps.bundles.social

    apps.ai-tools
    apps.ghostty
    apps.obsidian
    apps.pi-roam
    apps.pi-roam-extensions

    shell
    shell.atuin
    shell.bat
    shell.delta
    shell.difftastic
    shell.eza
    shell.fish
    shell.neovim
    shell.starship
    shell.yazi
    shell.zellij
    shell.zoxide

    shell.bundles.archive
    shell.bundles.base
    shell.bundles.data
    shell.bundles.search
    shell.bundles.system
  ];
}
