import {
  admin,
  viewer,
  Session,
  SessionId,
  ThingId,
  arr,
  method,
  nullable,
  num,
  obj,
  Server,
  str,
  type Static,
  WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { app } from "./plugin.js";
const ReportRow = obj({
  host: str(),
  time: nullable(num()),
  warnings: arr(str()),
  findings: arr(
    obj({ pname: str(), version: str(), cve: str(), score: nullable(num()) }),
  ),
});
export type Report = Static<typeof ReportRow>;
export const Dashboard = app.remote("dashboard", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  admission: obj({}),
  methods: {
    refresh: method(obj({}), arr(ReportRow)),
    start: method(obj({}), WorkspaceId),
  },
});
export const labels = app.messages({
  en: { title: "Vulnix", read: "Apply the assessment tool restriction" },
});
export const Guard = app.thing("guard", {
  version: 1,
  make: { atLeast: admin },
  input: obj({}),
  state: {},
  ticks: {
    read: { label: labels.message("read"), gives: [], atLeast: viewer },
  },
});
export const Ready = app.remote("ready", {
  version: 1,
  params: { session: SessionId },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  methods: { check: method(obj({ thing: ThingId })) },
});
