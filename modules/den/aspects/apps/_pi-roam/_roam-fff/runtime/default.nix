{ pkgs }:
assert pkgs.stdenv.hostPlatform.system == "x86_64-linux";
let
  # Only the Linux glibc dependency graph. No npm, postinstall or network at runtime.
  npm =
    name: version: hash:
    pkgs.fetchurl {
      url = "https://registry.npmjs.org/${name}/-/${baseNameOf name}-${version}.tgz";
      inherit hash;
    };
  packages = {
    "@ff-labs/fff-node" =
      npm "@ff-labs/fff-node" "0.11.0"
        "sha512-/7fX4kgy28pFZghxuXCAcIPQKb2+VqVirpFcDqMKgrFLTz56tVzHjOkFSdKGq7fa6wRb6eS5Dg9SaX1qyCcKxQ==";
    "@ff-labs/fff-bin-linux-x64-gnu" =
      npm "@ff-labs/fff-bin-linux-x64-gnu" "0.11.0"
        "sha512-MJ1AJz9c5kxdTiIhmlEwA+hw57vBDoa+VQSr4F+1inaEiFDtem7EnXE1P8Bdhf4okGM557mCXgRrvCt4kM5pSg==";
    ffi-rs =
      npm "ffi-rs" "1.3.7"
        "sha512-5MMZQS2t/6f/ec3sx0f51gBcKGZPGfolPAW04lvLOSYnr7gmOKs8YzH1Rh+34WGO+VtcgcTuxaUUoJLcR4Tirg==";
    "@yuuang/ffi-rs-linux-x64-gnu" =
      npm "@yuuang/ffi-rs-linux-x64-gnu" "1.3.7"
        "sha512-upEz1Q98T51x2In872fsjgHCJbE3e8r9JxhJD+5NvSMk6BpieYWRodTbsMxV6oKWmfl12loKwF2j4OBSWKl0lA==";
  };
in
pkgs.runCommand "roam-fff-0.11.0"
  {
    nativeBuildInputs = [ pkgs.autoPatchelfHook ];
    buildInputs = [ pkgs.stdenv.cc.cc.lib ];
    dontPatchShebangs = true;
    dontStrip = true;
    meta.mainProgram = "roam-fff";
  }
  ''
    mkdir -p "$out/bin"
    ${pkgs.lib.concatStringsSep "\n" (
      pkgs.lib.mapAttrsToList (name: src: ''
        mkdir -p "$out/node_modules/${name}"
        tar -xf ${src} --strip-components=1 -C "$out/node_modules/${name}"
      '') packages
    )}
    # Pin the target instead of spawning a shell to probe ldd.
    substituteInPlace "$out/node_modules/@ff-labs/fff-node/dist/index.js" \
      --replace-fail 'osName = detectLinuxLibc();' 'osName = "unknown-linux-gnu";'
    echo '{"type":"module"}' > "$out/package.json"
    echo '#!${pkgs.coreutils}/bin/env -S -i HOME=''${HOME} ${pkgs.nodejs}/bin/node --no-global-search-paths' > "$out/bin/roam-fff"
    cat ${./runtime.mjs} >> "$out/bin/roam-fff"
    chmod +x "$out/bin/roam-fff"
  ''
