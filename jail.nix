{
  name = ".dotfiles";
  readOnly = false;
  mounts = [ ];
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
  network = {
    host = false;
    lan = false;
    tailscale = false;
    internet = "host";
    exitNode = "";
  };
  nix = {
    enable = true;
  };
  devenv = {
    enable = false;
  };
}
