# llama.cpp discovery for Pi Roam

Install this directory with Home Manager. The plugin needs Pi Roam 1.12 and its `pi.providers` plugin.

```nix
xdg.configFile."pi/plugins/df.llama-discovery".source =
  import ./_roam-llama-discovery { inherit pkgs; };
```

Remove any manual source for the same plugin before you activate Home Manager. Pi can refuse both copies.
The family directory applies to all named Pis for this user. Each Pi must trust the unauthenticated
llama.cpp router on its loopback interface. Do not put credentials in the Nix store.

See [the provider settings](plugin/README.md). Edit `plugin/catalog.ts` in the source tree to change
the endpoint. Rebuild and activate the package before you restart Pi. Keep the plugin ID and settings
keys stable so Pi can use saved model settings. Run the tests from this directory:

```bash
(cd plugin && bun test)
pi-roam plugin check plugin
```
