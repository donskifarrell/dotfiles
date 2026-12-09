---
name: grilling
description: Interview the user about a plan, design or goal until every decision is settled, with a recommended answer for each question. Use at the start of complex, ambiguous or hard-to-redo goals, or when the user says "grill me".
---

# Grilling

<!-- Adapted from [mattpocock/skills](https://github.com/mattpocock/skills) `skills/productivity/grilling` at `9169c92c5e536f285f006f878095963b4afc675e` (MIT, Matt Pocock, see `LICENSE`). Local: Pi tools (ask_user_question, scout), validation scenarios, autonomous-mode limit. -->

Interview the user until you reach a shared understanding. Map the work as a **design tree**: every decision branches into the decisions that depend on it.

Work the tree in **rounds**. The **frontier** is every decision whose prerequisites are settled: the questions you can ask now without guessing answers you have not heard yet.

- Ask the frontier in one `ask_user_question` call per round: up to 4 questions, 2 to 4 options each, your recommended option first and labelled "(Recommended)". Give each option a one-line trade-off.
- If the frontier has more than 4 questions, ask the 4 that unblock the most other decisions first.
- Facts are your job, never the user's. If a question needs a fact from the code or the environment, run the `scout` subagent (or search yourself) before you ask. Decisions are the user's.
- Each answer reshapes the tree. Recompute the frontier and ask the next round. A question that depends on another open question in the same round belongs to a later round.

The session is done when the frontier is empty: every branch visited, nothing silently assumed. Then show, in one message:

1. the decisions, one line each;
2. the validation scenarios (see "Work from a goal" in AGENTS.md);
3. what you will do first.

Do not act on it until the user confirms.

**Autonomous work.** When the user asked for long-running or unattended work, ask one round at most. After that, take your recommended answers, record each one as a decision in the task file, and continue.
