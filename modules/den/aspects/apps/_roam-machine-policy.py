"""Downstream policy for Roam's shipped JS and built-in plugin sources.

Stop the package build on upstream drift. This belongs to the host, not df.jails.
"""
from pathlib import Path


def replace(file, anchor, replacement):
    p = Path(file)
    source = p.read_text()
    if source.count(anchor) != 1:
        raise SystemExit(f'Review the machine policy: {file}: expected one {anchor!r}')
    p.write_text(source.replace(anchor, replacement))


# Shared decision for the live view and transaction checks. Keep Global's picker
# intact. Even machines added after workspace creation need a positive switch.
rules = 'dist/src/things/rules.js'
replace(rules, '    if (own.showsThings && own.things.size === 0', '''    const restricted = own.kind === "pi.coding.project" || own.kind === "pi.sessions.session";
    if (!restricted && own.showsThings && own.things.size === 0''')
replace(rules, '        const shownByDefault =', '''        if (restricted && kinds.interfaceOf(given.kind) === "pi.environments.machine") {
            if (own.switches.get(thingItemKey(thing)) === true) here.set(thing, given);
            continue;
        }
        const shownByDefault =''')

# Use the fixed starter resolved by the built-in kind, not untrusted make input.
# Seed in the same commit, conditional on the normal parent permission check.
anchor = '            // A workspace kind\'s `made` gets no input: the make stores none.'
grant = '''            if (target.kind === "workspace" && (request.kind === "pi.coding.project" || request.kind === "pi.sessions.session")) {
                const project = request.kind === "pi.coding.project";
                const starter = answer.things.find(t => t.fixed && t.kind.name === (project ? "pi.sessions.defaults" : "pi.sessions.agent"));
                const start = project ? starter.input.defaults.location : starter.input.location;
                const machine = start?.location?.machine;
                if (machine && answer.requires.some(r => r.kind === "answer" && r.workspace === request.workspace &&
                    r.thing === machine && (r.tick === "use" || r.tick === "work"))) {
                    await store.tree.setSwitch(tx, { workspace: thing, item: { kind: "thing", thing: machine }, shown: true });
                }
            }
'''
replace('dist/src/things/make.js', anchor, grant + anchor)

# The CLI runs the bundled server. The unbundled files also serve API consumers.
bundle = 'dist/main.js'
replace(bundle, 'if(own.showsThings&&own.things.size===0', '''const restricted = own.kind === "pi.coding.project" || own.kind === "pi.sessions.session";
if(!restricted&&own.showsThings&&own.things.size===0''')
replace(bundle, 'for(let[thing,given]of above.things){let shownByDefault=', '''for(let[thing,given]of above.things){
if (restricted && kinds2.interfaceOf(given.kind) === "pi.environments.machine") {
    if (own.switches.get(thingItemKey(thing)) === true) here.set(thing, given);
    continue;
}
let shownByDefault=''' )
anchor = 'let id2=await write2.commit(tx,made2,target);if(id2!==thing)return id2;'
replace(bundle, anchor, anchor + grant.replace('request.', 'request2.').replace('answer.', 'answer4.'))

# A missing or unavailable preset must never fall back to host scratch.
replace('plugins/sessions/start-location.ts', '''\t// The one thing of This device's kind (`""`: none now), so a machine.
\tconst device = (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value as IdOf<typeof ThisDevice>;
\tif (device !== "" && (await usable(device))) {
\t\tconst started = await scratchOn(parent, device, session, requirementsOn(parent, device, caller), ctx);
\t\tif (started !== undefined) return started;
\t}
''', '')
replace('plugins/coding/project.ts', 'const machine = input.machine ?? (await thisDevice(ctx));', '''const machine = input.machine;
            if (!machine) throw forbidden("Select a machine for this project", { message: messages.message("noMachine") });''')
