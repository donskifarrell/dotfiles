# Tailnet-only reverse proxy. This is a BASE aspect: it enables caddy and
# nothing else. Every site is declared by the service that owns it (see
# services/bbm.nix), so hosting one more thing never means editing this file.
#
# Allow HTTP only on the tailnet interface. Never open it globally.
{
  den.aspects.services.web.caddy = {
    nixos = {
      services.caddy.enable = true;
    };

    # Sub-aspect, NOT implied by the parent (same convention as
    # services.tailscale.*): let caddy ask tailscaled for a real Let's Encrypt
    # certificate for this machine's `<host>.<tailnet>.ts.net` name, which
    # caddy does automatically for a `.ts.net` site address.
    #
    # Not currently included anywhere — bbm ships on plain HTTP over the
    # tailnet (see services/bbm.nix, `useTLS`). Enabling it needs the tailnet
    # admin console's DNS -> HTTPS Certificates toggle ON first; without that,
    # cert issuance fails and caddy will not serve the site at all.
    tailscale-tls.nixos = {
      services.tailscale.permitCertUid = "caddy";
    };
  };
}
