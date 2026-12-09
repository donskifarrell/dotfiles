---
name: technical-writing
description: Technical writing standard (Diataxis structure, developer style sentences, ASD-STE100 instruction rules, Global English, UK spelling). Use when writing or reviewing docs, AGENTS.md, skills, READMEs, comments, PR descriptions or commit notes.
---

# Technical writing

<!-- Vendored from [cursor/plugins](https://github.com/cursor/plugins) `pstack/skills/technical-writing` at `faa9c56d0f8034ef75948c7f0dc411ff2d950251` (MIT, Lauren Tan, see `LICENSE`). Local: model-invocable; UK spelling; Cursor-repo specifics removed. -->

Write so a tired engineer understands on the first read.

- Cut every word that does no work.
- Use the short, everyday word: "use", not "utilise".
- Use UK English spelling (behaviour, colour, organise). Keep identifiers, APIs and quoted text as they are.
- When a rule makes a sentence worse, fix the sentence another way or leave it alone.
- Write the real symbol, file, flag, or command name, not a synonym or a description of it.
- Don't invent jargon. Use the words a developer would say out loud. Say what a named pattern means the first time.

## Vary the rhythm

- Mix sentence lengths. Split the sentence that carries two thoughts. Keep the long sentence that carries one.
- Have a view in explanation. Keep reference dry.
- Be specific. Not "schema changes can cause issues" but "a column rename fails the build".

## Pick the mode first (Diataxis)

One document, one mode. Don't mix modes. Split and link instead.

- **Tutorial: learning by doing.** Say what the learner will build. Every step produces a visible result, and you say what they should see.
- **How-to: steps to a goal.** Solve the reader's problem. Assume competence. Action only. Name the guide by the task.
- **Reference: facts for lookup.** Only describe. Be dry, complete, and sure. Mirror the structure of the thing described.
- **Explanation: understanding and why.** One bounded topic. Give context: design decisions, constraints, alternatives. Opinion is allowed here and nowhere else.

## Write sentences to the reader

- Talk to the reader as "you", in the present tense.
- Say who does what. Passive is fine only when the actor is unknown or beside the point.
- Write instructions as commands. Put the condition before the instruction and the common case first.
- No buzzwords, no figurative language, no "please", and never "simply", "easy", or "quickly" in a procedure.
- Don't pre-announce, and don't start consecutive sentences with the same phrase.
- Headings carry the point, in sentence case. One h1 per page, no skipped levels.
- Numbered lists for sequences, bullets for everything else. Introduce a list with a complete sentence. Keep items parallel.
- Code goes in code font. Use serial commas. Drop "etc.".

## Make statements load one at a time (ASD-STE100)

- One instruction per sentence. One thought per sentence everywhere else.
- Split instructions longer than about 20 words and other sentences longer than about 25.
- Put the warning or condition before the step it guards.
- Keep "the" and "a".
- Give each word one meaning, and pick one word per action.
- Write procedures as direct commands, never as narration and never in the passive.
- Avoid "-ing" words where you can.

## Leave no sentence open to two readings (Global English)

- Keep words like "only" and "not" next to the word they change.
- Break up long noun strings.
- Make every "it", "they", and "this" point at one obvious thing.
- Don't drop verbs, or the small words that show structure, such as "that".
- Use periods, not semicolons or em dashes. No slashes, and no "(s)".
- Call each thing by one name, everywhere.
- Skip idioms, colloquialisms, Latin abbreviations, and metaphors.

## Also

- Apply the **unslop** skill to every text this skill touches.
- Commit notes and PR descriptions are writing too. Every layer except Diataxis applies. A PR body is a briefing a reviewer reads in under a minute.
- Make every count or path claim true at the commit that lands it.
