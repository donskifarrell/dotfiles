"""Translate the shared, non-executable parts of the Pi CLI profile at build time."""
import re
import shutil
import sys
from pathlib import Path

rules, agents, skills, prompts, out = map(Path, sys.argv[1:])
shutil.copytree(skills, out / 'skills')
(out / 'prompts').mkdir()
if prompts.is_dir():
    for path in prompts.glob('*.md'):
        shutil.copyfile(path, out / 'prompts' / path.name)

# Keep CLI-specific routing, PATH assumptions, herdr and extension calls out of Roam.
text = rules.read_text()
shared = ['Safety and scope', 'How to work with me', 'Honesty over agreeableness',
          'Long-running work', 'Stack', 'Skills', 'Work from a goal', 'Delegation models', 'Review',
          'Verification, style and docs', 'Copy and paste formatting',
          'Text the user sends to other people']
parts = re.split(r'^## (.+)\n', text, flags=re.M)
sections = dict(zip(parts[1::2], parts[2::2]))
result = [parts[0].strip(), *(f'## {name}\n{sections[name].rstrip()}' for name in shared)]
result.append('''## Pi Roam roles

Use only available skills, tools and models. Skip missing CLI-only skills, including
ponytail and ponytail-review. Prefer ffgrep and fffind when offered as tools. Otherwise use rg for text and fd or find for paths. Use a matching tool for exact or exhaustive queries.
Check the available provider and model IDs before delegation. Set the model explicitly
on each spawn. Check the model before you reuse a subagent. Apply the delegation
model rules to named roles and ad hoc tasks. Never enable paid usage.
Never switch machines or enable extra tools to implement a role. A role is a brief,
not a permission grant. For a named delegation, pass its brief and the task to a
Roam subagent on the same machine. Give read-only roles only read tools where possible.
If delegation is unavailable, say so. Do not claim independent review by yourself.''')
for src in sorted(agents.glob('*.md')):
    header, sep, body = src.read_text().removeprefix('---\n').partition('\n---\n')
    fields = dict(line.split(': ', 1) for line in header.splitlines() if ': ' in line)
    name = fields['name']
    if not sep or not body.strip() or name != src.stem or not re.fullmatch('[a-z0-9-]+', name):
        raise ValueError(f'Invalid role: {src}')
    dest = out / 'prompts' / src.name
    if dest.exists() or name == 'compact':
        raise ValueError(f'Prompt name collision: {name}')
    result.append(f'### {name} (only when assigned this role)\n\n{body.strip()}')
    dest.write_text(f'''---
description: {fields['description']}
argument-hint: task and scope
---
Delegate the following task to a Pi Roam subagent with the {name} brief from the global instructions.
Select the model explicitly under the global delegation model rules.
Keep the current machine and access restrictions. Report its findings and verification.

$ARGUMENTS
''')
(out / 'AGENTS.md').write_text('\n\n'.join(result) + '\n')
