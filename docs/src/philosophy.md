# Philosophy

<div class="giant vitrail" role="img" aria-label="Stippled engraving set in a red stained glass window under a gothic arch: an angel in heavy drapery, wings raised, in front of a pale halo"></div>

<p class="tagline">An AI that watches the pentester, instead of a pentester who watches an AI.</p>

Why Paraclet exists, what it changes in the way you work, and why it bets
on the human rather than against them.

## The question everyone is asking

AI is about to change computing as a whole, and offensive security with it.
In every team, the same question comes back, sometimes as a joke and
sometimes not: **does a human pentester still have a future, or will
autonomous agents do the job alone?**

The question is fair. Autonomous pentest agents such as
[Strix](https://github.com/usestrix/strix) or ARTEX already run whole tests
on their own: they plan, enumerate, exploit, write the report. They have
proven themselves, and they will keep getting better.

Paraclet is an optimistic attempt at an answer. It doesn't compete with
these agents, and it doesn't claim they are useless. It asks something
else: **where does a human still add value, and how do we make that value
bigger?**

## What supervising an agent feels like

Most of us have now tried it. You give an autonomous agent a target, and
your job becomes making sure it doesn't do anything stupid:

- it stops to ask a question, and you click "approve" so it can move on
  with its plan;
- it reports what it did, at length, and you read all of it, because one of
  those lines may be the clue it missed, or the action it is about to take
  on production without your consent;
- meanwhile you wait.

The technical work you love, the part where you understand a system and
find the crack in it, has moved to the machine. What is left for you is a
supervisor's job: reading machine-written prose and pressing a button.

## Turn the roles around

Autonomous agents still have a place, and we keep supervising them. But
they also miss things, just like we do. So what if, next to them, the
**human pentester** were the one being supervised, by an AI?

That is Paraclet. Instead of a human reviewing what an agent does, an AI
reviews what the human does.

<figure class="gravure wide">
  <img src="assets/roles.svg" alt="Two diagrams side by side. Left, 'the agent acts': an autonomous agent acts on a target, sends pages of output down to you, and you send back an approval. Right, 'you act': you act on the target, Paraclet reads your tmux read-only and sends ideas, missed clues and warnings back to you and to a web UI; it never touches the target.">
  <figcaption>Left, the way we work with autonomous agents. Right, the way Paraclet works.</figcaption>
</figure>

Developers know this idea as pair programming: one person drives, the
other watches, thinks ahead and points at what the driver didn't see. Here
it is **pair pentesting**, or, to say it another way, the **augmented
pentester**.

## How it fits into an audit

You start Paraclet at the beginning of the audit, in a tmux window you then
forget about. From there:

- **You do the audit.** Paraclet never runs a command, never types in your
  terminal, never touches the target. It only reads, and that is checked in
  the code.
- **It follows along in real time.** It tries to guess what you are trying
  to do, steps back from the problem in front of you, and writes down what
  it notices: a hypothesis, a lead you didn't follow, a version number in a
  banner you scrolled past.
- **When you are stuck, you ask.** One key in the web UI, and the model
  answers with the whole story of what you already tried, not a blank page.
- **Near the end, you look back.** When you run out of ideas, every lead
  and every hypothesis it raised is still waiting in the web UI.

<figure class="gravure wide">
  <img src="assets/timeline.svg" alt="A timeline. On top, your audit: recon, enumeration, a stuck moment, exploitation, report. Below, Paraclet's pulse line, with a beat at each analysis: a hypothesis about anonymous FTP, a missed clue in a banner, a fresh look when you ask for one while stuck, a warning about a host out of scope, and leads still open in the web UI at the end.">
  <figcaption>Paraclet keeps time with you, and speaks up when it has something to say.</figcaption>
</figure>

Humans get tired, distracted, absorbed in one rabbit hole while the real
way in is two screens up. Paraclet is a second chance to see what you
missed, without taking the work away from you.

## Alongside autonomous agents

Paraclet isn't the opposite of an autonomous agent. The two cover
different ground. An agent is wide and tireless: it sweeps the surface and
walks the known paths, fast. A human brings judgment, context, a feel for
business logic, and the odd idea that comes from experience. With Paraclet
next to them, the human misses less.

<figure class="gravure wide">
  <img src="assets/together.svg" alt="Two overlapping circles. Left, the autonomous agent: breadth, speed, never tired, the known paths. Right, the augmented pentester: judgment, business logic, intuition, a second pair of eyes. In the overlap: more found, less missed.">
  <figcaption>Neither replaces the other.</figcaption>
</figure>

An autonomous agent combined with an augmented pentester may well be the
service of tomorrow. It is also a way to show that the human still brings
something no agent does on its own.

## What Paraclet promises

These rules come from the idea above, and the code holds to them:

- **It never acts.** Only read-only tmux commands are allowed, and the code
  checks the list before running anything. See
  [Security and privacy](security.md).
- **You stay the pentester.** It suggests; you decide, you type, you own
  the result.
- **It stays quiet until it has something to say.** No wall of text: short
  advice, labeled (context, hypothesis, next steps, warning), and "nothing
  new" when there is nothing new.
- **It respects your scope.** The engagement file tells it what is in and
  out, and it warns you when you step out.
- **It keeps your secrets.** Passwords, keys and tokens are masked before
  anything reaches the model.

Paraclet comes from the Greek *paraklêtos*: the one you call to your side.
Not a replacement. Someone at your side.
