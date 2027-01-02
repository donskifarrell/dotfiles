import { defineFacet } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { Search, switches } from "./contract.js";
import { fffPlugin } from "./plugin.js";
const flags = fffPlugin.thingValue(Search, "switches", switchesValue(switches));
export default defineFacet((host) =>
  serveToolSwitches(host, Search, switches, flags),
);
