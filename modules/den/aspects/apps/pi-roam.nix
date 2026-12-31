# Pi Roam (https://pi.dev/roam), packaged from pi.dev's install.sh pieces: Pi Roam build + Node (with esbuild) + pi-env.
# `pi-roam-manifest` is the stable channel's manifest.json as a flake input, so `nix flake update pi-roam-manifest`
# moves to the latest build; versions, URLs and sha256s all come from it. Layout copies the installer's build folder
# (bin/pi-roam launcher, `node` and `pi-env` links that Pi Roam follows to find esbuild and the daemons).
# Machine enrolment with Radius stays imperative (needs a code/browser login): run
# the installer's --machine flow by hand; not packaged here.
# shortcut: linux-x64 only (abhaile); add systems by indexing manifest pieces with the matching key.
{ inputs, ... }:
{
  flake-file.inputs.pi-roam-manifest = {
    url = "file+https://dl.earendil.com/pi-roam/stable/manifest.json";
    flake = false;
  };

  den.aspects.apps.pi-roam.homeManager =
    { pkgs, lib, ... }:
    let
      manifest = lib.importJSON inputs.pi-roam-manifest;
      pieces = manifest.pieces;
      sys = "linux-x64";
      fetchPiece =
        p:
        pkgs.fetchurl {
          url = "https://dl.earendil.com/pi-roam/stable/files/${p.file}";
          inherit (p) sha256;
        };

      # Official Node build (bundled esbuild): dynamic ELF, so patch it for NixOS.
      node = pkgs.stdenv.mkDerivation {
        pname = "pi-roam-node";
        version = manifest.node;
        src = fetchPiece pieces.node.${sys};
        sourceRoot = ".";
        nativeBuildInputs = [ pkgs.autoPatchelfHook ];
        buildInputs = [ pkgs.stdenv.cc.cc.lib ];
        dontStrip = true;
        installPhase = ''
          mkdir -p $out
          cp -r bin lib $out/
        '';
      };

      # Static binary: no patching needed.
      piEnv = pkgs.stdenv.mkDerivation {
        pname = "pi-env";
        version = manifest.piEnv;
        src = fetchPiece pieces.piEnv.${sys};
        sourceRoot = ".";
        dontFixup = true;
        installPhase = ''
          mkdir -p $out
          cp -r pi-env-${sys} $out/
        '';
      };

      pi-roam = pkgs.stdenv.mkDerivation {
        pname = "pi-roam";
        version = manifest.build;
        src = fetchPiece pieces.pi-roam;
        sourceRoot = ".";
        dontFixup = true; # 37k files, no ELF: skip shebang/strip scans
        installPhase = ''
          mkdir -p $out/lib/pi-roam $out/bin
          cp -r bin node_modules $out/lib/pi-roam/
          (cd "$out/lib/pi-roam/node_modules/@earendil-works/pi-roam" && \
            ${pkgs.python3}/bin/python3 ${./_roam-machine-policy.py})
          ln -s ${node} $out/lib/pi-roam/node
          ln -s ${piEnv} $out/lib/pi-roam/pi-env
          ln -s $out/lib/pi-roam/bin/pi-roam $out/bin/pi-roam
        '';
        meta.mainProgram = "pi-roam";
      };
    in
    {
      options.programs.pi-roam.package = lib.mkOption {
        type = lib.types.package;
        readOnly = true;
        default = pi-roam;
      };
      config.home.packages = [ pi-roam ];
    };

  den.aspects.services.pi-roam-tailnet.nixos =
    { config, lib, ... }:
    let
      host = "pi.farrells.dev";
      tailIP = "100.94.23.80";
    in
    {
      sops.secrets.pi-roam-porkbun = {
        sopsFile = inputs.self + "/secrets/abhaile.yaml";
        key = "abhaile/pi-roam-porkbun";
      };
      security.acme = {
        acceptTerms = true;
        certs.${host} = {
          dnsProvider = "porkbun";
          environmentFile = config.sops.secrets.pi-roam-porkbun.path;
        };
      };

      services.caddy = {
        enable = true;
        openFirewall = false;
        # The scoite guests can reach host loopback. Keep the admin API off TCP.
        globalConfig = ''
          admin unix//run/caddy/admin.sock
          auto_https disable_redirects
        '';
        virtualHosts.${host} = {
          listenAddresses = [ tailIP ];
          useACMEHost = host;
          logFormat = null;
          extraConfig = "reverse_proxy 127.0.0.1:8799";
        };
      };

      # Retry if the tailnet address is not ready at boot.
      systemd.services.caddy = {
        after = [ "tailscaled-autoconnect.service" ];
        startLimitIntervalSec = lib.mkForce 0;
        serviceConfig = {
          RuntimeDirectory = "caddy";
          RuntimeDirectoryMode = "0700";
          RestartPreventExitStatus = lib.mkForce "";
          RestartSec = lib.mkForce "30s";
        };
      };

      # Reject packets from other interfaces before the trusted VM bridges.
      networking.firewall.extraCommands = ''
        iptables -w -I nixos-fw ! -i tailscale0 -d ${tailIP} -p tcp --dport 443 -j DROP
        iptables -w -I nixos-fw ! -i tailscale0 -d ${tailIP} -p udp --dport 443 -j DROP
      '';
    };
}
