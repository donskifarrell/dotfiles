# Apply to nixosConfigurations.abhaile.config. See docs/host-security.md.
c:
let
  fw = c.networking.firewall;
  sudo = c.security.sudo-rs;
  sync = c.services.syncthing;
  ignores = sync.settings.folders."/home/df/vaults/main".ignorePatterns;
in
assert fw.enable && fw.allowedTCPPorts == [ ] && fw.allowedUDPPorts == [ 41641 ];
assert !(builtins.elem "tailscale0" fw.trustedInterfaces);
assert builtins.all (name: builtins.elem name fw.trustedInterfaces) [
  "virbr0"
  "scoitebr0"
];
assert builtins.elem 22 fw.interfaces.tailscale0.allowedTCPPorts;
assert !(builtins.elem 22 fw.interfaces.wlp8s0.allowedTCPPorts);
assert !c.services.openssh.openFirewall && !c.services.openssh.settings.PasswordAuthentication;
assert sudo.wheelNeedsPassword && builtins.match ".*timestamp_timeout=15.*" sudo.configFile != null;
assert
  c.nix.settings.trusted-users == [ "root" ] && builtins.elem "@wheel" c.nix.settings.allowed-users;
assert sync.guiAddress == "unix:///run/syncthing/gui.sock";
assert c.systemd.services.syncthing.serviceConfig.RuntimeDirectoryMode == "0700";
assert builtins.all (name: builtins.elem name ignores) [
  ".obsidian/plugins"
  ".obsidian/community-plugins.json"
];
assert c.sops.secrets.git-gitconfig_local.mode == "0600";
assert c.sops.secrets.ssh-aon_clan_pub.mode == "0644";
true
