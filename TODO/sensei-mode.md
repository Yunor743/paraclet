# Sensei mode: learning with a writeup

`paraclet -w <file or URL>` (`--writeup`): Paraclet has the full solution
of a challenge, a retired Hack The Box machine for instance, and keeps it
to itself. Its goal is no longer to say what it would do but to train the
human: get them unstuck before frustration sets in, with hints that grow
only as needed, so they build a sound methodology, good reflexes and
critical thinking.

## The real problem: leaks

Paraclet is built to say what it thinks. Here it knows everything and must
hold it back. A prompt that holds the writeup and says "don't reveal it"
will not hold, least of all with a small local model. And the surfaces are
many:

- the advice: NEXT STEPS alone is a spoiler;
- findings;
- the brain's notes, shown in the Brain tab;
- introspection;
- the Engagement tab's map (services not found yet);
- the catch-up.

The only real guarantee is **containment**: a model cannot reveal what it
never saw.

### A preparation pass at the start

It reads the writeup once and turns it into a path, saved in the
engagement folder. Per stage (recon, foothold, user, privesc, root):

- **the goal**: "a shell as the web user";
- **the signs that it is reached**: a port found, a credential, a file
  read, a command run, a prompt that changed;
- **a ladder of hints**, from vague to precise (below);
- **the known rabbit holes**, when the writeup names them;
- **the sensitive items** of the stage: passwords, paths, vhosts, CVE ids,
  for the spoiler filter.

### At run time

- **The coach sees only the current stage** and the hints already
  unlocked. The rest of the writeup never enters an advice prompt.
- **The brain, introspection and the catch-up never see the writeup**:
  they stay true to what the human actually found, so notes, findings and
  the map spoil nothing by construction.
- **A spoiler filter on the way out**, as a safety net: the sensitive items
  of later stages are known locally; an answer that holds one is cut or
  asked again. Simple, local, testable.
- **Progress seen without the model**: Paraclet keeps local fingerprints of
  the writeup's items (a hash of the user's password, say); when one shows
  up in the terminal, before redaction, the stage is reached. Reliable and
  free.

## Which kind of stuck

"Stuck" is several situations, each with its own answer:

| Situation | Signal | Answer |
|---|---|---|
| Idle | nothing for N minutes | a question of method |
| Looping | the same command, the same errors | "what changes between your tries?" |
| Rabbit hole | time spent far from the expected stage | a gentle reframe, without saying where to go |
| Almost there | the right area, no click yet | a higher hint |
| Moving on | a stage reached | silence, or a short confirmation |

The focus timeline, commands with their exit codes and the triggers
already give these signals.

## The hint ladder

Per stage:

0. **Silence**: it watches. A good coach is quiet by default.
1. **A question of method**: "what haven't you enumerated yet?" Good on
   any machine: the reflex to build.
2. **A direction**: "the service on 8080 deserves a closer look".
3. **A concept**: "that version has a known kind of flaw around templates".
4. **A technique or a tool**: "look at SSTI, try `{{7*7}}`".
5. **The step itself**, as a last resort, always explained: why it works,
   how it could have been found.

Hints are **pulled rather than pushed**: an "I'm stuck" button in the web
UI (or a key) climbs one rung; on its own, Paraclet only offers rung 1
after real stuckness, with a configurable patience (`[sensei] patience`).
Asking for a hint is an act of learning; getting one unasked much less.

The answer format changes too: CONTEXT, HYPOTHESIS and NEXT STEPS give the
answer away. In sensei mode it is an observation, a question, and the
unlocked hint if any.

## The writeup is one path, not the only one

Many machines have several paths, and unintended ones. If the human takes
another sound way, Paraclet does not drag them back: the coach tells "off
the writeup but plausible" from "rabbit hole", and asks rather than
corrects when unsure. Writeups can also be wrong or dated, or the
machine's address differs (the change of scope handles it).

## Levelling up beyond one machine

- **A debrief** after each stage or at the end: what was well done, what
  was skipped (no full port scan, no UDP, no vhost enumeration), time in
  rabbit holes, hints used, then the writeup at last shown in full, with
  the other possible paths.
- **A learner profile across engagements**: the recurring weak spots
  ("always forgets vhosts", "never reads the JavaScript"), so the coach
  insists on them earlier on the next machine. The lessons vault exists;
  the memory across engagements is missing. Local, probably outside the
  engagement folder.

## Reading the writeup

- Markdown, text, HTML (turned into text): directly.
- PDF: `pdftotext` (poppler) as a subprocess, one more dependency in the
  flake. Scanned PDFs without text are out of scope (no OCR).
- A URL: one GET through curl, refused with `--offline`. The URL is not a
  target, so the invariants hold.
- The writeup's screenshots (often commands) are lost: to document.
- Redaction would mask the machine's passwords before the preparation
  pass, which needs them to build the signs and the fingerprints. For that
  pass only, they are a solution, not a client's secret: a clear rule is
  needed, and a local model is the natural fit.

## Not to forget

- Hack The Box forbids writeups of **active** machines: the mode is for
  retired machines, one's own labs and finished CTFs. Say it in the docs,
  maybe at start.
- The mode stays explicit (`-w`), never turned on by itself.
- Cost: one preparation pass and a few coach passes, less than the normal
  mode since the coach is mostly silent.

## First steps

1. The preparation pass: stages, signs, hint ladder, sensitive items.
2. A coach that only sees the current stage, a brain that never sees the
   writeup.
3. Hints on demand, plus a rung-1 nudge on real stuckness.
4. Progress detected locally, and the spoiler filter.
5. The debrief.

Then the learner profile.

## Open questions

- Hints pulled or pushed by default? Leaning to pulled, with only a nudge
  of method when stuck.
- The learner profile: per engagement or global to the person?
- May the learner see the prepared path without its hints ("stage 2/4:
  foothold")? Motivating, but already a light spoiler: it tells how many
  stages are left.
