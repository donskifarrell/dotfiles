import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, SearchIcon } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { Search, switches, messages } from "./contract.js";
export default defineFacet((_host, self) => {
  self.contribute(Translations, messages.translations);
  switchesPage(self, Search, {
    makeRow: CheckRow,
    icon: SearchIcon,
    title: messages.message("title"),
    switches,
    note: messages.message("note"),
    hiddenLine: messages.message("hidden"),
    labels: {
      ffgrep: { label: messages.message("grep") },
      ffind: { label: messages.message("find") },
    },
  });
});
