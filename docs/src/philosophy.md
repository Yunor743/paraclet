# Philosophy

<div class="giant vitrail" role="img" aria-label="Stippled engraving set in a red stained glass window under a gothic arch: an angel in heavy drapery, wings raised, in front of a pale halo"></div>

<p class="tagline">An AI that watches the pentester, instead of a pentester who watches an AI.</p>

Why Paraclet exists, what it changes in the way you work, and why it bets
on the human rather than against them.

## The question everyone is asking

AI is changing computing as a whole, and offensive security with it. In
every team the same question comes back, half joking: **does a human
pentester still have a future, or will autonomous agents do the job
alone?**

The question is fair. Autonomous pentest agents such as
[Strix](https://github.com/usestrix/strix) or ARTEX already run whole tests:
they plan, enumerate, exploit and write the report, and they keep getting
better.

Paraclet is an optimistic answer. It doesn't compete with these agents or
call them useless. It asks something else: **where does a human still add
value, and how do we make that value bigger?**

## What supervising an agent feels like

Give an autonomous agent a target, and your job becomes making sure it
doesn't do anything stupid:

- it stops to ask, and you click "approve" so it moves on;
- it reports at length, and you read all of it, because one line may be
  the clue it missed, or an action on production you never agreed to;
- meanwhile you wait.

The work you love, understanding a system and finding the crack in it, has
moved to the machine. What is left is reading machine-written prose and
pressing a button.

## Turn the roles around

Agents keep their place, and we keep supervising them. But they miss
things, like we do. So what if the **human pentester** were the one
supervised, by an AI? Instead of a human reviewing what an agent does, an AI
reviews what the human does.

<figure class="gravure wide">
  <img src="assets/roles.svg" alt="Two diagrams side by side. Left, 'the agent acts': an autonomous agent acts on a target, sends pages of output down to you, and you send back an approval. Right, 'you act': you act on the target, Paraclet reads your tmux read-only and sends ideas, missed clues and warnings back to you and to a web UI; it never touches the target.">
  <figcaption>Left, the way we work with autonomous agents. Right, the way Paraclet works.</figcaption>
</figure>

Developers call this pair programming: one drives, the other watches,
thinks ahead and points at what the driver missed. Here it is **pair
pentesting**: the **augmented pentester**.

## How it fits into an audit

Start Paraclet at the beginning of the audit, in a tmux window you then
forget about.

- **You do the audit.** Paraclet never runs a command, types in your
  terminal or touches the target. It only reads, and the code checks it.
- **It follows along.** It guesses what you are after, steps back, and notes
  what it sees: a hypothesis, a lead you didn't follow, a version in a
  banner you scrolled past.
- **When you are stuck, you ask.** One key, and the model answers with the
  whole story of what you tried, not a blank page.
- **When you step away, it thinks.** It rereads its notes, the findings and
  your comments, and proposes attack paths you can pick up when you come
  back ([Brain and introspection](brain.md)).
- **Your word is final.** You rule each finding a true or false positive and
  add notes; Paraclet never brings a false positive up again.

<figure class="gravure wide">
  <img src="assets/timeline.svg" alt="A timeline. On top, your audit: recon, enumeration, a stuck moment, exploitation, report. Below, Paraclet's pulse line, with a beat at each analysis: a hypothesis about anonymous FTP, a missed clue in a banner, a fresh look when you ask for one while stuck, a warning about a host out of scope, and leads still open in the web UI at the end.">
  <figcaption>Paraclet keeps time with you, and speaks up when it has something to say.</figcaption>
</figure>

People get tired and lost in a rabbit hole while the real way in is two
screens up. Paraclet is a second chance to see what you missed, without
taking the work away from you.

## Alongside autonomous agents

Paraclet isn't the opposite of an autonomous agent: they cover different
ground. An agent is wide and tireless, sweeping the surface and walking the
known paths. A human brings judgment, context, a feel for business logic
and ideas that come from experience. With Paraclet, the human misses less.

<figure class="gravure wide">
  <img src="assets/together.svg" alt="Two overlapping circles. Left, the autonomous agent: breadth, speed, never tired, the known paths. Right, the augmented pentester: judgment, business logic, intuition, a second pair of eyes. In the overlap: more found, less missed.">
  <figcaption>Neither replaces the other.</figcaption>
</figure>

An agent combined with an augmented pentester may well be the service of
tomorrow, and a way to show that the human still brings something no agent
does alone.

## What Paraclet promises

The code holds to these rules:

- **It never acts.** Only read-only tmux commands are allowed, checked
  before anything runs ([Security and privacy](security.md)).
- **You stay the pentester.** It suggests; you decide, you type, you own
  the result.
- **It stays quiet until it has something to say.** Short, labeled advice
  (context, hypothesis, next steps, warning), "nothing new" otherwise, and
  a known finding only comes back when it gets worse.
- **It respects your scope.** The engagement file says what is in and out,
  and it warns you when you step out.
- **It keeps your secrets.** Passwords, keys and tokens are masked before
  anything reaches the model or the disk.

Paraclet comes from the Greek *paraklêtos*: the one you call to your side.
Not a replacement. Someone at your side.
