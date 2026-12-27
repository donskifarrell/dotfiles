# nixpkgs overlay: pin llama.cpp to a newer upstream build than the locked nixpkgs.
#
# NOT auto-imported (leading `_`) — an overlay function, applied by services/llm.nix.
# `llama-cpp-vulkan` and `llama-cpp-rocm` are `llama-cpp.override { … }` in nixpkgs, so
# one override here moves both backends (checked: `.override` keeps overrideAttrs).
# Both backends MUST stay on the same build, or a ROCm-vs-Vulkan bench compares versions.
#
# Locked nixpkgs: v1.1.0 (2026-11-26). Pinned here: b13725 (2026-12-27, upstream HEAD
# when written). Upstream still tags every build `b<N>`; nixpkgs follows the `v1.x` tags.
#
# To bump (or DELETE this file once `nix eval .#nixosConfigurations.abhaile.pkgs.llama-cpp.version`
# is new enough — nixpkgs tag v1.x, compare dates, not numbers):
#   1. build = "<N>"; commit = "<7-char sha of tag b<N>>" (git ls-remote --tags).
#   2. srcHash: curl -L https://github.com/ggml-org/llama.cpp/archive/refs/tags/b<N>.tar.gz |
#        tar xz --strip-components=1 -C <dir>; nix hash path --sri <dir>
#      (same value fetchFromGitHub wants; verified on v1.1.0).
#   3. npmDepsHash: set lib.fakeHash, build, copy the "got:" value. Changes only when
#      ui/lib/ui/package-lock.json changes (it did between v1.1.0 and b13725).
final: prev:
let
  inherit (final) lib;
  build = "13725";
  commit = "3bc92c8";
  srcHash = "sha256-bI7xJjJtOWbiB0tUOJn+2/s15UXWd1hNma+meDVmSsI=";
  npmDepsHash = "sha256-WEW1oqS2R6Dol+UVia2JZGZgz0IkV1FaocIDqCr/cYs=";

  # Since ~b13xxx the Vulkan backend builds shaderc from source and FetchContent
  # downloads it: no network in the sandbox. Same fix as upstream's .devops/nix:
  # pre-fetch the four archives (ggml/src/ggml-vulkan/cmake/shaderc/sources.json —
  # re-copy url+sha256 on every bump) and point GGML_VULKAN_SHADERC_SOURCE_DIR at them.
  shadercArchives = lib.mapAttrs (_: final.fetchurl) {
    shaderc = {
      url = "https://codeload.github.com/google/shaderc/tar.gz/b64fd42c4a2a9d501c47aca5d3571f7673a5e9cc";
      sha256 = "b0f73c2f50df5f24e78fae6d04f1e95131c65ea3ea13fd8998a317a5d632a51f";
    };
    glslang = {
      url = "https://codeload.github.com/KhronosGroup/glslang/tar.gz/e1b562a8bed273a02f30b59b66a5d499793cede5";
      sha256 = "907174a24713c6202c146f164bf81783f1fbc79c8cb821a30f18f159eb980312";
    };
    spirv-tools = {
      url = "https://codeload.github.com/KhronosGroup/SPIRV-Tools/tar.gz/ef96ed763b43b59b33b31b362f09a02b729fa1c9";
      sha256 = "82c62146083fd558735a3171cf97cfc47903ca7d368482e87f94bd44883c0f00";
    };
    spirv-headers = {
      url = "https://codeload.github.com/KhronosGroup/SPIRV-Headers/tar.gz/04fd3caa1e8267e4d95c806cad901181728e1006";
      sha256 = "392f4801409aad9c4f1b77745f179952fd6264e4c8bd0fc1bc45dfa6807bf6d0";
    };
  };
  shadercSources = final.runCommand "ggml-vulkan-shaderc-sources" { } ''
    unpack() {
      mkdir -p "$2"
      tar -xzf "$1" --strip-components=1 -C "$2"
    }
    unpack ${shadercArchives.shaderc} "$out"
    unpack ${shadercArchives.glslang} "$out/third_party/glslang"
    unpack ${shadercArchives.spirv-tools} "$out/third_party/spirv-tools"
    unpack ${shadercArchives.spirv-headers} "$out/third_party/spirv-headers"
  '';
in
{
  llama-cpp =
    (prev.llama-cpp.override {
      # Only the RX 9070. nixpkgs' default builds every gfx target: hours, and the
      # iGPU is never used with ROCm (see docs/llm.md: always pin the dGPU).
      rocmGpuTargets = [ "gfx1201" ];
    }).overrideAttrs
      (
        _: old:
        let
          isVulkan = builtins.elem final.vulkan-headers old.buildInputs;
        in
        {
          version = build;
          __intentionallyOverridingVersion = true;
          src = final.fetchFromGitHub {
            owner = "ggml-org";
            repo = "llama.cpp";
            tag = "b${build}";
            hash = srcHash;
          };
          inherit npmDepsHash;
          # The tarball has no git metadata; the later -D wins over nixpkgs' pair, so
          # `--version` reports the real build (bench logs depend on it).
          cmakeFlags =
            old.cmakeFlags
            ++ [
              (lib.cmakeFeature "LLAMA_BUILD_NUMBER" build)
              (lib.cmakeFeature "LLAMA_BUILD_COMMIT" commit)
            ]
            ++ lib.optional isVulkan (lib.cmakeFeature "GGML_VULKAN_SHADERC_SOURCE_DIR" "${shadercSources}");
          # The shader build runs Python.
          nativeBuildInputs = old.nativeBuildInputs ++ lib.optional isVulkan final.python3;
          # Bench binaries only need the build; the tests cost time and a new release
          # can add network-only ones that fail in the sandbox.
          doCheck = false;
        }
      );
}
