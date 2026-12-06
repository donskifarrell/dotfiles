# NixOS build env for reims-vgpu's scripts/install-ctl.sh (which only knows apt/dnf/pacman).
# Uses the dotfiles' locked nixpkgs so mesa/vulkan match the running system. Symlinked as
# ~/dev/reims-vgpu/shell.nix; build/update steps in docs/rex-macos.md.
{
  # the dotfiles' locked nixpkgs, from flake.lock by absolute path (this file is symlinked from
  # ~/dev/reims-vgpu); not builtins.getFlake, which nixf-diagnose rejects
  pkgs ?
    let
      lock = builtins.fromJSON (builtins.readFile ~/.dotfiles/flake.lock);
      n = lock.nodes.${lock.nodes.root.inputs.nixpkgs}.locked;
    in
    import (fetchTarball {
      inherit (n) url;
      sha256 = n.narHash;
    }) { },
}:
let
  # runtime dlopen()ed libs (vulkan loader, SDL3's wayland/x11/decor, VA-API, audio)
  runtimeLibs = with pkgs; [
    vulkan-loader
    wayland
    libxkbcommon
    libdecor
    libx11
    libxext
    libxrandr
    libxcursor
    libxi
    libxfixes
    libxscrnsaver
    libxtst
    libGL
    libdrm
    libgbm
    dbus
    systemd
    libva
    pipewire
    libpulseaudio
    alsa-lib
  ];
in
pkgs.mkShell {
  nativeBuildInputs = with pkgs; [
    rustup
    git
    curl
    python3
    ninja
    meson
    pkg-config
    flex
    bison
    bzip2
    cmake
    gnumake
    perl
    llvmPackages.clang-unwrapped # reims-ctl build.rs: freestanding ELF, linked by rust-lld
    vulkan-tools
    which
  ];
  buildInputs =
    with pkgs;
    [
      glib
      pixman
      libslirp
      zlib
      dtc
      libusb1
      spice
      spice-protocol
      gnutls
      gtk3
      vulkan-headers
      wayland-scanner
      wayland-protocols
      libcap_ng
      libseccomp
    ]
    ++ runtimeLibs;
  LD_LIBRARY_PATH = pkgs.lib.makeLibraryPath runtimeLibs;
  RUNTIME_LIBS = pkgs.lib.makeLibraryPath runtimeLibs;
}
