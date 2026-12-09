# Chrome DevTools MCP server for agents: headless, throwaway profile, store Chromium, no Google usage stats.
# shortcut: npx fetches the pinned npm release on first run in each jail (cache is the jail's tmpfs home);
# package it from nixpkgs once NixOS/nixpkgs#586799 lands.
{
  writeShellApplication,
  nodejs,
  chromium,
}:
writeShellApplication {
  name = "chrome-devtools-mcp";
  meta.description = "chrome-devtools-mcp 1.15.0 (npx) wired to headless store Chromium";
  runtimeInputs = [ nodejs ];
  text = ''
    export PUPPETEER_SKIP_DOWNLOAD=1 CHROME_DEVTOOLS_MCP_NO_USAGE_STATISTICS=1
    exec npx -y chrome-devtools-mcp@1.15.0 \
      --headless --isolated --performance-crux=false \
      --executable-path ${chromium}/bin/chromium \
      --chrome-arg=--disable-dev-shm-usage \
      "$@"
  '';
}
