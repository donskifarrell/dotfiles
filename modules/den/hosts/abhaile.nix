# Host `abhaile` — df's AMD desktop workstation, on Den + sops-nix.
#
# Phase 3: Den is the SOLE builder of `nixosConfigurations.abhaile` (intoAttr
# defaults to [ "nixosConfigurations" "abhaile" ]). The machine dir was removed
# from `machines/` (so clan no longer discovers/builds abhaile); its disk layout
# and hardware report now live in `hosts/abhaile/{disko.nix,facter.json}` and are
# imported here via the den hardware.storage.disko / hardware.facter aspects.
{ den, inputs, ... }:
let
  authorizedKey = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIA6h5RafG9hYqgT3nviJO9P9eEUEAHJlIEqFWfoxFOP6";

  # Emergency console access hash (was clan's public emergency-access "value";
  # boot.initrd.systemd.emergencyAccess takes the hash as a literal baked into
  # the initrd — it cannot be a sops file path).
  emergencyHash = "$6$uF.QGfonH/uvh6j.$LJW8DxXZHVx9uTmzrK5U9ZNfv5gd2ld2Lb.PpWPSXgDBfRFmAuWvCXx.x6ZGYgyXTM9N4cFbJMtwccglgdPkb0";
in
{
  den.hosts.x86_64-linux.abhaile = {
    # intoAttr defaults to [ "nixosConfigurations" "abhaile" ] -> Den emits it.
    users.df = { };
  };

  den.aspects.abhaile = {
    includes = with den.aspects; [
      # Real hardware (AMD desktop).
      hardware.bluetooth
      hardware.cpu.amd
      hardware.cpu.auto-cpufreq
      hardware.firmware
      hardware.gpu.amd
      hardware.gpu.rocm # GPU-compute diagnostics (rocminfo/vulkaninfo/…)
      hardware.keyboard
      hardware.printing
      hardware.storage.ssd
      hardware.touchpad
      hardware.tweaks
      hardware.utils

      hardware.ledger

      # Now Den-owned (was clan's machine-dir auto-import).
      hardware.facter
      hardware.storage.disko

      virtualization.libvirt
      virtualization.microvm-host

      roles.default
      roles.workstation
      roles.dev
      roles.desktop
      services.gnome # the DE is per host (roles.desktop has none)

      apps.gaming.steam
      apps.gaming.alvr
      dev.tools.android-emulator # scoite guests deploy via adb connect 10.0.2.2:5555
      services.quest-video # manual-start video folder for Wolvic on Quest

      # sops-nix secrets + consumers.
      secrets.sops # base decryption wiring (host ssh key -> age)
      secrets.abhaile # df/root password-hash secrets
      secrets.home # df's ~/.ssh + ~/.config/git files from shared.yaml

      services.tailscale
      services.tailscale.ingress
      services.tailscale.authkey # its aon-tailnet key from shared.yaml
      # After the Porkbun and ACME steps in docs/pi-roam.md, uncomment this line.
      services.pi-roam-tailnet
      # (a sub-aspect is not implied by its parent — both are listed)
      services.llm # llama.cpp vulkan+rocm on the RX 9070 (benchmarked on-box)
      services.syncthing # Obsidian vault <-> Android phone (docs/obsidian.md)
      services.bbm.backup.pull # nightly rsync of eachtrach's bbm state (docs/bbm.md)
      services.bbm-monitoring-host
    ];

    nixos =
      {
        config,
        lib,
        pkgs,
        ...
      }:
      {
        imports = [
          # disko.devices layout + the 172K facter hardware report.
          (inputs.self + "/hosts/abhaile/disko.nix")
        ];

        # GNOME enables a second CPU power policy daemon by default.
        services.power-profiles-daemon.enable = false;

        # Keep normal daemon access for wheel. Only root can change trust policy.
        nix.settings.trusted-users = lib.mkForce [ "root" ];
        security.sudo-rs = {
          wheelNeedsPassword = lib.mkForce true;
          extraConfig = "Defaults timestamp_timeout=15";
        };

        # Loopback and the two trusted VM bridges retain local SSH access.
        services.openssh.openFirewall = lib.mkForce false;
        programs.alvr.openFirewall = lib.mkForce false;
        services.avahi = {
          openFirewall = lib.mkForce false;
          settings.server.allow-interfaces = [
            "wlp8s0"
            "scoitebr0"
          ];
        };
        networking.firewall.interfaces = {
          tailscale0 = {
            # SSH, Pi HTTPS, BBM log and trace ingestion, Syncthing.
            allowedTCPPorts = [
              22
              443
              3101
              4318
              22000
            ];
            allowedUDPPorts = [
              443
              22000
            ];
          };
          wlp8s0 = {
            # ALVR, Syncthing and local discovery. Quest adds its own rules.
            allowedTCPPorts = [
              9943
              9944
              22000
            ];
            allowedUDPPorts = [
              5353
              9943
              9944
              21027
              22000
            ];
          };
        };

        environment.systemPackages = [ pkgs.vulnix ];

        systemd.user.services.vulnix-scan = {
          description = "Scan both deployed NixOS closures on abhaile";
          unitConfig.ConditionUser = "df";
          onFailure = [ "vulnix-scan-failed.service" ];
          path = [
            config.nix.package
            pkgs.libnotify
            pkgs.openssh
            pkgs.vulnix
          ];
          serviceConfig = {
            Type = "oneshot";
            ExecStart = "${pkgs.python3}/bin/python3 ${../../../tools/vulnix-scan.py}";
            TimeoutStartSec = "3h15min";
            StateDirectory = "vulnix-scan";
            StateDirectoryMode = "0700";
            UMask = "0077";
            Nice = 10;
          };
        };
        systemd.user.services.vulnix-scan-failed = {
          description = "Notify df of an incomplete Vulnix run";
          unitConfig.ConditionUser = "df";
          serviceConfig = {
            Type = "oneshot";
            ExecStart = ''${pkgs.libnotify}/bin/notify-send "Vulnix scan failed" "Check journalctl --user -u vulnix-scan and the per-host reports."'';
          };
        };
        systemd.user.timers.vulnix-scan = {
          description = "Check both hosts for vulnerabilities daily";
          wantedBy = [ "timers.target" ];
          unitConfig.ConditionUser = "df";
          timerConfig = {
            OnCalendar = "daily";
            Persistent = true;
            RandomizedDelaySec = "1h";
          };
        };

        facter.reportPath = inputs.self + "/hosts/abhaile/facter.json";
        nixpkgs.hostPlatform = lib.mkDefault "x86_64-linux";

        # A recent kernel over the default LTS: newer amdgpu/KFD for the RDNA4
        # dGPU. Staged with `nixos-rebuild boot` 2026-07-03; re-bench the LLM
        # backends after the reboot (TODO.md item 1) and revert this line alone
        # if anything regresses.
        #
        # Was pinned to the 7.1 series (2026-09-08) to avoid following
        # `linuxPackages_latest` onto 7.2.x. Forced onto 7.2 on 2026-09-24:
        # 7.1 reached EOL upstream and nixpkgs REMOVED it ("linux 7.1 was
        # removed because it has reached its end of life upstream"), so the
        # pin no longer evaluates. 7.0 and 7.1 are both gone; 7.2.5 is the
        # only remaining series above the 6.18 LTS, and currently equals
        # `linuxPackages_latest` — the named pin still matters, so that the
        # box does not silently follow `latest` onto 7.3 later.
        #
        # This box boots 7.1.12 today, so this is a real kernel jump across a
        # series: the amdgpu/KFD re-bench above applies again after reboot.
        #
        # This must be a *packages set* (`linuxPackages_<maj>_<min>`, i.e.
        # `linuxKernel.packages.linux_7_2`); `linuxKernel.kernels.linux_7_2`
        # is the bare kernel derivation and fails to evaluate here.
        boot.kernelPackages = pkgs.linuxPackages_7_3;

        users.users.root.openssh.authorizedKeys.keys = [ authorizedKey ];

        # Passwords from sops-nix (replaces clan's users module). Den is now the
        # sole builder, so there is no clan definition to collide with.
        users.users.df.hashedPasswordFile = config.sops.secrets."abhaile-df-password-hash".path;
        users.users.root.hashedPasswordFile = config.sops.secrets."abhaile-root-password-hash".path;

        # Emergency console access (replaces clan emergency-access). abhaile uses
        # systemd-initrd, so this is the supported one-liner.
        boot.initrd.systemd.emergencyAccess = emergencyHash;
      };
  };
}
