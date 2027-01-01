# nix eval --json .#nixosConfigurations.eachtrach.config --apply "$(< tools/test-host-security.nix)"
c:
let
  f = c.services.fail2ban;
  s = c.services.crowdsec;
  cfg = s.settings.config;
in
assert c.networking.firewall.enable && c.networking.firewall.allowedTCPPorts == [ 22 ];
assert !(builtins.elem "tailscale0" c.networking.firewall.trustedInterfaces);
assert builtins.all
  (port: builtins.elem port c.networking.firewall.interfaces.tailscale0.allowedTCPPorts)
  [
    80
    9100
    9464
  ];
assert c.boot.initrd.systemd.emergencyAccess == false;
assert c.services.openssh.settings.DisableForwarding;
assert !c.services.openssh.settings.PasswordAuthentication;
assert !c.services.openssh.settings.KbdInteractiveAuthentication;
assert c.services.openssh.settings.PermitRootLogin == "prohibit-password";
assert f.bantime-increment.enable && f.bantime-increment.maxtime == "24h";
assert f.jails.sshd.settings.maxretry == 3 && f.jails.sshd.settings.findtime == 600;
assert f.enable && f.jails.sshd.enabled && f.jails.sshd.settings.port == "22";
assert f.jails.sshd.settings.mode == "aggressive";
assert builtins.all (ip: builtins.elem ip f.ignoreIP) [
  "100.64.0.0/10"
  "fd7a:115c:a1e0::/48"
];
assert s.enable && s.autoUpdateService && builtins.elem "crowdsecurity/linux" s.hub.collections;
assert
  cfg.api.server.listen_uri == "127.0.0.1:18084"
  && cfg.api.server.online_client.credentials_path == null;
assert s.settings.console.enrollKeyFile == null && !cfg.prometheus.enabled;
assert builtins.any (
  a: builtins.elem "_SYSTEMD_UNIT=sshd.service" (a.journalctl_filter or [ ])
) s.settings.acquisitions;
true
