# nix eval --json .#nixosConfigurations.eachtrach.config --apply "$(< tools/test-host-security.nix)"
c:
let
  f = c.services.fail2ban;
  s = c.services.crowdsec;
  cfg = s.settings.config;
in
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
