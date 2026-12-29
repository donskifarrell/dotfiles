import { useState } from "react";
import { defaults, knobs, levels } from "./tuning.ts";
import type { Settings as Profile } from "./contract.ts";
import css from "./settings.module.css";
import { Stack } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
  AddIcon,
  ErrorLine,
  RowList,
  thingPage,
  type ThingSettingsProps,
  useAction,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import {
  ModelsRow,
  ModelsRefreshedRow,
} from "@earendil-works/pi-roam/v1/web/providers";
import { Local, name, messages } from "./contract.ts";
const read = ["models", "modelsRefreshedAt", "offline", "profiles"] as const;
function Settings({
  held,
  readOnly,
}: ThingSettingsProps<typeof Local, typeof read>) {
  const action = useAction(held.can.manage),
    refresh = readOnly ? undefined : held.can.manage?.refreshModels;
  const [notice, setNotice] = useState("");
  const save = readOnly ? undefined : held.can.tune?.saveProfile;
  const editing = useAction(held.can.tune);
  const { t } = useMessages(messages);
  return (
    <Stack gap="small" align="stretch">
      <RowList>
        <ModelsRow models={held.data.models.rows} providerName={name} />
        <ModelsRefreshedRow
          refreshedAt={held.data.modelsRefreshedAt}
          refresh={
            refresh && {
              pending: action.pending,
              run: () => void action.run((ctx) => refresh({}, ctx)),
            }
          }
        />
      </RowList>
      <ErrorLine text={held.data.offline ? t("offline") : action.error} />
      <ErrorLine text={editing.error} />
      <span role="status">{notice}</span>
      {held.data.models.rows.map((model) => {
        const id = model.model,
          stored = held.data.profiles.find((s) => s.id === id);
        const settings = stored ?? defaults(id, model.contextWindow);
        return (
          <details key={id} className={css.card}>
            <summary>
              {id} <small>{stored ? "Custom" : "Default"}</small>
            </summary>
            <Editor
              key={JSON.stringify(settings) + String(!!stored)}
              profile={settings}
              context={model.contextWindow}
              disabled={!save || editing.pending}
              save={(settings) => {
                setNotice("");
                if (save)
                  void editing
                    .run((ctx) => save({ id, settings }, ctx))
                    .then((result) => {
                      if (result.kind === "done")
                        setNotice(
                          `${id}: ${settings ? "Settings saved" : "Defaults restored"}`,
                        );
                    });
              }}
            />
          </details>
        );
      })}
    </Stack>
  );
}
export default defineFacet((_host, self) => {
  self.contribute(Translations, messages.translations);
  thingPage(self, Local, {
    title: messages.message("title"),
    icon: AddIcon,
    configuration: true,
    views: [],
    settings: { component: Settings, read },
  });
});
function Editor({
  profile: p,
  context,
  save,
  disabled,
}: {
  profile: Profile;
  context: number;
  save: (s: Profile | null) => void;
  disabled: boolean;
}) {
  const [mode, setMode] = useState(p.mode);
  const [limit, setLimit] = useState(String(p.maxTokens));
  const choices =
    mode === "toggle"
      ? ["medium"]
      : mode === "effort"
        ? levels.slice(0, -1)
        : mode === "budget"
          ? levels
          : [];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const sampling: Profile["sampling"] = {};
        for (const key of Object.keys(knobs) as (keyof typeof knobs)[])
          if (data.get(key) !== "") sampling[key] = Number(data.get(key));
        const budgets = { ...p.budgets };
        if (mode === "budget")
          for (const level of levels) budgets[level] = Number(data.get(level));
        save({
          ...p,
          mode,
          level: (data.get("level") ?? "session") as Profile["level"],
          maxTokens: Number(limit),
          sampling,
          budgets,
        });
      }}
    >
      <fieldset disabled={disabled}>
        <label>
          Thinking method
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as Profile["mode"])}
          >
            <option value="server">Server default</option>
            <option value="off">Force off</option>
            <option value="effort">Reasoning effort</option>
            <option value="toggle">Thinking toggle</option>
            <option value="budget">Token budget</option>
          </select>
        </label>
        {choices.length > 0 && (
          <label>
            Thinking level
            <select
              name="level"
              key={mode}
              defaultValue={mode === p.mode ? p.level : "session"}
            >
              <option value="session">Session selector</option>
              {choices.map((l) => (
                <option key={l} value={l}>
                  Pin: {mode === "toggle" ? "on" : l}
                </option>
              ))}
            </select>
          </label>
        )}
        {mode === "toggle" && (
          <p>The session selector uses Off or Medium (on).</p>
        )}
        <label>
          Max output tokens
          <input
            value={limit}
            type="number"
            required
            min={1}
            max={context}
            onChange={(e) => setLimit(e.target.value)}
          />
        </label>
        {mode === "budget" && (
          <>
            <p>
              Thinking tokens per level. Leave room for the answer in the output
              limit.
            </p>
            <div className={css.grid}>
              {levels.map((l) => (
                <label key={l}>
                  {l}
                  <input
                    name={l}
                    type="number"
                    required
                    min={1}
                    max={Number(limit) - 1}
                    defaultValue={p.budgets[l]}
                  />
                </label>
              ))}
            </div>
          </>
        )}
        <p>Sampling · leave blank to use server defaults.</p>
        <div className={css.grid}>
          {(Object.keys(knobs) as (keyof typeof knobs)[]).map((k) => (
            <label key={k}>
              {knobs[k][0]}
              <input
                name={k}
                type="number"
                min={knobs[k][1]}
                max={knobs[k][2]}
                step={k === "top_k" ? 1 : "any"}
                placeholder="Default"
                defaultValue={p.sampling[k]}
              />
            </label>
          ))}
        </div>
        <div className={css.actions}>
          <button type="submit">Save settings</button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.form?.reset();
              setLimit(String(defaults(p.id, context).maxTokens));
              setMode(defaults(p.id, context).mode);
              save(null);
            }}
          >
            Restore defaults
          </button>
        </div>
      </fieldset>
    </form>
  );
}
