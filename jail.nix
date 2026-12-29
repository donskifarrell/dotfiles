{
  name = ".dotfiles";
  packages = [
    "python3"
    "ripgrep"
    "git"
    "treefmt"
    "prek"
    "nix"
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
  enableNix = true;
}
