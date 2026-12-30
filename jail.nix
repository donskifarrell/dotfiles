{
  name = ".dotfiles";
  packages = [
    "python3"
    "ripgrep"
    "git"
    "treefmt"
    "prek"
    "nixfmt"
    "statix"
    "nil"
    "nodejs"
    "file"
    "fd"
    "herdr-core"
    "chromium"
    "playwright-test"
    "playwright-mcp"
    "chrome-devtools-mcp"
  ];
  readOnly = false;
  nix.enable = true;
  network.internet = "host";
}
