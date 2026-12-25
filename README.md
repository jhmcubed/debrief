# debrief ✼

**A recorded Old School RuneScape boss fight, read tick by tick: where the time went.**

**[▶ Open it live: debrief.outside.wiki](https://debrief.outside.wiki)** · React 19 · TypeScript (strict) · Web Workers · canvas · an MCP server for Claude · an LLM recap on Cloudflare Workers AI · 114 tests (Vitest, Testing Library, the MCP SDK's client) · Docker · CI deploys to Cloudflare Pages only when the typecheck, tests and build pass

![Debrief on a slow Nex kill, with outside.wiki's 3D replay above the timeline following the playhead all the way: the playhead dragged through the first minute, the wheel zooming in on the blood phase, n stepping to the next stretch of lost ticks, a few seconds played at 1×, and 0 for the whole fight again](docs/debrief.webp)

[outside.wiki](https://outside.wiki)'s replays are for *watching* a fight. Debrief is for *studying* one. It names every
attack from the weapon and its animation, finds the ticks when your weapon was ready and nothing happened, and lays the
damage both ways, your prayers and the boss's moves out on one timeline. You can scrub it, zoom it and share it as a
link, with outside.wiki's own 3D replay beside it, following the playhead. Hold two kills of one boss against each
other and it lines them up phase by phase, to show where one was quicker. Or read every kill of a boss together:
everyone's times, your trend, where you stood and how long each phase took, kill by kill.

Try it on
[a quick Nex kill](https://debrief.outside.wiki/?f=sburb/m1jV6hHBoE1b-RtMsZt66g),
[a slow one](https://debrief.outside.wiki/?f=sburb/uBiIMn2U-balKiow4qAnmw&t=101&z=60-180),
[a 28-minute, three-player raid](https://debrief.outside.wiki/?f=sburb/UV0R_qgP1joM_F9P72cpAw),
[every Nex kill of sburb's](https://debrief.outside.wiki/?b=nex&p=sburb),
[Mad Angel](https://debrief.outside.wiki/?f=sburb/uHlUXPpYLOT_ekdjGyGP2A&t=45) or
[the slow Nex against the quick one](https://debrief.outside.wiki/?f=sburb/uBiIMn2U-balKiow4qAnmw&vs=sburb/m1jV6hHBoE1b-RtMsZt66g&t=95).

## What it shows

- **The fight in numbers:**
  - the kill time and personal best, read from the game's own chat lines;
  - attacks by name;
  - lost ticks;
  - damage dealt and taken;
  - a raid's rooms as splits.
- **The timeline,** one lane each for:
  - each foe's life and health;
  - the boss's animations, coloured by id;
  - your attacks (specials in amber, guesses faded);
  - each tick's state (attacking, cooling down, lost, nothing to hit);
  - damage dealt, damage taken;
  - hitpoints, prayer and overheads;
  - your clicks.
- **At the playhead:** hitpoints, prayer, special energy, what you wielded and prayed, and your target's health.
- **The tick log:** every line worth reading, filtered by kind. Click a line to jump to its tick.
- **The fight in 3D:** outside.wiki's replay in a pane above the timeline, open from the start, on the playhead. Drag the
  two lines at its foot to make it taller or shorter (or ↑ ↓ on them); this browser keeps the height, one for a phone and
  one for a wider window, and a double-click gives back the first one.
- **A trip whole** (`?f=<page>/<fight>&trip=1`, what outside.wiki's study buttons open for a trip): its kills one by one
  (the game's kill time, your own damage dealt and taken, how the trip ended), their times across the trip, and every
  recording read together, where you stood and what the boss did in each stretch. Each kill is studied on its own from
  there, and a kill of a trip says so over its study, with the kills either side a click away. A run of short visits
  (the Corporeal Beast's) is a trip too, as the profile groups it.
  Scrub, step or play in Debrief and it follows; drag its own trace or press its play and Debrief follows it. Close it
  (or press `3`) and the address keeps it closed. On a phone it starts closed: open, it would push the timeline a
  screen down and fetch the game's files over a phone's data. It needs the fight to be on outside.wiki for everyone:
  a private fight, or one the relay has let go, opens without it, and "3D here" says why.
- **Two kills, side by side:** pick another kill of the same boss (the page's best in one click, any of the page's
  kills, or any fight's address) and Debrief lines the two up wherever both reached the same point: the game's timer
  starting, each phase the boss calls (Nex's nine, read from what she shouts), each of a raid's rooms, the kill. Then:
  - B's lanes are drawn on A's clock, stretched or squeezed between those points, so the same moment of the fight is
    in the same place: A's attacks over B's, A's lost ticks over B's, and so on;
  - a split table says how long each stretch took in each kill, the difference, and the difference so far;
  - a map shows where each player stood, both around where their boss was first seen;
  - two panels show what was true for each at that moment.
- **One boss, every kill:**
  - **Every recorded time:** the game's own kill times from every page's history, fastest first. A time outlives its
    recording, so each row says whether the fight is still up. Pick two that are, and they open in a compare.
  - **One page's trend:** their times in the order they happened, the quickest so far as a step line, and the PB the
    game itself named, dashed (it counts kills that were never recorded).
  - **Their kills read together,** one recording after another:
    - where they stood over all of them, as a heatmap around where the boss was first seen;
    - how long each phase took in every kill (a dot a kill, the median a bar);
    - for one phase, what the boss did from the moment it began, kill by kill. Each phase's own commonest moves are in
      colour, and an animation keeps its colour in every phase it leads.
- **Everything is in the address:** `?f=<page>/<fight>&t=<tick>&z=<from>-<to>` (and `&3d=0` with the 3D view
  closed), with `&vs=<page>/<fight>` for a compare, and `?b=<boss>&p=<page>` for a boss (`?b=` alone lists every one), so any view is a link. Another link
  opens the same tick on outside.wiki itself, and outside.wiki's fight pages link back: a fight others can open has
  **study this fight** over it, which opens it here at the tick it's on.
- **Keys:**

  | key | does |
  |---|---|
  | space | play |
  | ← → | one tick (shift: ten) |
  | `[` `]` | speed |
  | `+` `−` | zoom |
  | `n` / `p` | next / last stretch of lost ticks |
  | `d` | the 20 ticks before you died |
  | `0` | the whole fight |
  | `3` | the 3D view (Escape inside it gives the keys back) |
  | `c` | compare with another kill |
  | `s` | swap A and B (in a compare) |

![A slow Nex kill in Debrief as its link opens it, a minute in: the summary; the coach; outside.wiki's 3D replay of the same tick, the team among the Blood Reavers; the timeline's lanes zoomed to a minute of the fight; what was true at the playhead; and the tick log, where a Blood Reaver has just died](docs/study.jpg)

![The slow Nex kill (A) against the quick one (B), 57 seconds in: A's lanes over B's, B's stretched onto A's clock; the split table, with blood the stretch that cost 27 seconds; the map of where each stood; and what each was doing at that moment, A shooting a Blood Reaver while B shoots Nex](docs/compare.png)

![sburb's Nex kills read together. At the top, their 18 recorded times in order, the quickest so far stepping down to 1:06.60 above the game's own PB of 0:48.60. Below it, 20 recordings read: a heatmap of where they stood around Nex, each phase's length in every kill with blood the most spread out, and what Nex did in blood kill by kill, its attacks coming every few seconds](docs/boss.png)

## The coach, and Claude

Debrief's numbers are also a **coach**, and the coach is also an **[MCP](https://modelcontextprotocol.io) server**, so
Claude (or any MCP client) can study a fight with you.

**The coach** ([`src/coach/coach.ts`](src/coach/coach.ts)) turns one study into what's worth working on, every item
counted from the ticks, none guessed:
- the longest stretches of lost ticks, each with its tick, its phase and the weapon in hand;
- weapon swaps, and the lost ticks right after one (a swap that cost an attack);
- every hit taken, how much landed with no protection prayer up, and the biggest;
- the ticks the boss was up with no protection prayer at all;
- each phase's length, and against another kill, where the time went stretch by stretch;
- the moment worth practising: nine seconds before a death, else the longest stretch of lost ticks, else the
  biggest hit. outside.wiki's replay opens there, and its **play from here** hands the fight to
  [OpenScim](https://openscim.dev), a fight simulator, from that tick.

On a fight's study page it's a panel over the timeline, every tick in it a link that moves the playhead:

![The coach on sburb's slow Nex kill: 9 lost ticks, the longest 3 at 0:40.80 in Umbra; 48 damage taken, all through a protection prayer; the moment worth practising at 0:39.00, and a "recap it" button](docs/coach.png)

**The MCP server** ([`mcp/`](mcp), eleven tools) runs on your own computer. It reads the same public relay answers outside.wiki
does, and reads recordings with Debrief's own reader, in Node, so studying a fight costs the relay one request:

| tool | what it answers |
|---|---|
| `find_player` | pages on outside.wiki by any spelling of a name |
| `list_encounters` | a player's recorded fights: kill times, deaths, kill counts, links |
| `personal_bests` | the quickest game time for each boss (and team size), and how many kills were timed |
| `kill_history` | every time on record for one boss, oldest first, with the quickest so far |
| `hiscores` | each page's fastest game time for a boss, ranked by team size (the relay's SQL copy) |
| `boss_activity` | the busiest bosses across every open page, and every boss with an encounter still up |
| `recent_events` | the newest kills, levels, pets and log slots across Outside |
| `coach_encounter` | the coach on one fight, read tick by tick |
| `compare_encounters` | one kill against another (by default the page's quickest), phase by phase |
| `practice_link` | the moment worth practising, on the replay and in Debrief |
| `recap_encounter` | a short recap written by a small model from the coach's numbers (below) |

What Claude got back, asked "why was sburb's Nex kill at 1:07.80 slower than his best one still up?" (abridged; the
real answer, 12/05/2026):

```json
{ "this":    { "kill_time": "1:07.80" },
  "against": { "kill_time": "0:56.40" },
  "lined_up_by": "phases",
  "stretches": [ { "stretch": "shadow", "this": "0:07.20", "against": "0:04.80", "slower_by": "2.4 s" },
                 { "stretch": "blood",  "this": "0:18.00", "against": "0:06.60", "slower_by": "11.4 s" },
                 { "stretch": "Cruor",  "this": "0:05.40", "against": "0:09.00", "slower_by": "-3.6 s" } ],
  "lost_ticks": { "this": 0, "against": 0 } }
```

No lost ticks in either, so it wasn't the clicking: the blood phase alone took 11.4 s longer.

To use it, build it once and add it to your MCP client's settings (Node 20 or newer):

```sh
npm ci && npm run mcp:build      # mcp/dist/outside-mcp.mjs, one file
```

```json
{ "mcpServers": { "outside": { "command": "node", "args": ["/path/to/debrief/mcp/dist/outside-mcp.mjs"] } } }
```

or in Claude Code: `claude mcp add outside -- node /path/to/debrief/mcp/dist/outside-mcp.mjs`.

**The recap** is two or three sentences about a fight, written by Llama 3.1 8B on Cloudflare's Workers AI behind
Outside's relay ([`relay/src/recap.ts`](https://github.com/jhmcubed/outstation/blob/main/relay/src/recap.ts)), on
the free daily allowance. The interesting part is what the model is allowed to see:
- **Grounded:** it gets the coach's numbers and the relay's own record of the fight (boss, kill time, kill count,
  the page's earlier kills), and is told to use nothing else.
- **Numbers only from the reader:** the recording is read in the browser (or by the MCP server), because a free
  Worker has 10 ms of CPU and a recording can be 8 MB. So the relay takes only numbers from whoever asks, each one
  checked and bounded by the fight's own length and cross-checked with the relay's record (its length, a death, the
  game's kill time). No words from a browser ever reach the model: nothing to inject.
- **Content-addressed, so it can't be poisoned:** a recap is kept under the SHA-256 of the facts it was written
  from. The coach is deterministic, so every honest reader of a fight sends the same facts and is shown the one
  recap written for them; a made-up set of numbers gets a recap only its sender sees.
- **Free, and it stays free:** each fight is written once and kept; a fight keeps 3 sets at most and the relay writes
  200 a day at most, about 1,400 Neurons of the free 10,000, so a script can't spend it.

The recap the same kill got, as the relay sent it (12/05/2026; the first live one, kept since):

> the player managed to defeat nex in 1 minute and 7.8 seconds, their 37th quickest time out of 171 earlier kills.
> they were able to avoid taking any damage without protection. the most notable numbers in this encounter are the 8
> hits taken and the 101 damage taken overall.

Every number in it is in the facts it was given (rank 37, 171 earlier kills, 8 hits, 101 taken, none unprotected).

## What the numbers mean (and don't)

- **An attack** is the start of an attack animation. It comes either from an `anim` line written by the recorder, or
  from the per-tick snapshots:
  - A weapon fast enough to attack again while its animation still plays (a blowpipe, darts) writes no new line. Only
    the animation's frames start over, and that counts as an attack once the weapon could attack again.
  - Sooner than that, it's the animation looping.

  Each attack is named from [Blert](https://blert.io)'s attack table by the worn weapon *and* the animation. When only
  one of the two matches, the attack is marked `(?)`. When only the animation is known, it takes Blert's own "unknown"
  entry, which has no cooldown, so no tick is counted lost on a guess.
- **A lost tick** is one where all of these hold:
  - your weapon was ready (its cooldown had passed);
  - you were alive;
  - your target was an NPC in sight with health left;
  - no attack began.

  Counting stops at a split's edge or a death. A ready tick with nothing to hit is told apart and not counted.

  The recorder sees an attack when the game client does, now and then a tick late or early. A 5-tick staff's casts
  can be stamped 6 and then 4 ticks apart. So when an attack comes exactly one tick sooner than the last one's cooldown
  allows, one lost tick beside it isn't counted. Some bosses let an attack skip its cooldown altogether (the Maggot
  King's punishes); Debrief takes the game at its word there.
- **A compare's stretches** run from one point both kills reached to the next. A point counts only if it's in both
  and in the same order in both, so a phase one kill skipped or reached out of turn is left out rather than folding
  time back. Before the first point and after the last, a tick is a tick. With nothing shared (no kill line, no
  phases, no rooms), the two are simply side by side from their first ticks. The verdict is the game's own two times;
  the stretches add up to it.
- **Damage** is what the hitsplats say, and only the kinds that take hitpoints count as damage. Drains don't count.
  A shield's cyan hitsplats (most of the Nightmare's fight) are counted on their own, as damage to a shield: their
  numbers aren't health, and a cyan max hit can read 7610. In a crowd the game shows only a few hitsplats at once, so
  damage is a floor, not a total.

## How it's built

React 19 and TypeScript (strict), built with Vite. There are no runtime dependencies besides React. The cursor and the
right-click menu are the field kit that ghillie.wiki and outside.wiki share: [`public/field-kit.js`](public/field-kit.js)
is a copy of [jhmcubed/ghillie](https://github.com/jhmcubed/ghillie)'s `public/field-kit.js` (copy it again when that
one changes), and `data-outside-wiki` on the page gives it outside.wiki's menu.

```
relay ──gzip JSONL──▶ Worker: DecompressionStream → TextDecoderStream → line splitter → FightBuilder
                                                                              │ typed-array columns,
                                                                              ▼ transferred, not copied
                      analysis (pure functions): kill times · attacks · lost ticks · damage · the log
                                                                              │
                      timeline store (useSyncExternalStore) ◀── keys, pointer, wheel, the address
                        ├─ canvas lanes, redrawn imperatively when the view moves
                        ├─ one overlay canvas for the playhead, the pointer and the selection
                        └─ React for the panels that show the playhead's tick; a virtualized log
```

- **Recordings stream through a Web Worker.** A recording is gzipped JSON Lines, a line per event, and a long raid
  runs to tens of megabytes unzipped. The worker unzips and reads it as it downloads. It skips the event kinds Debrief
  doesn't read before paying for `JSON.parse`, builds columns (`Int16Array`, `Uint32Array` prayer bitmasks and so on)
  and hands their buffers back to the page without copying them. [How fast that is](#how-fast) is below.
- **The timeline knows nothing about RuneScape.** It's a package of its own,
  [`jhmcubed/timeline`](https://github.com/jhmcubed/timeline), so that [Open transmission](https://github.com/jhmcubed/open-transmission)
  (an FL Studio project played in the browser, in time with its song) shares it: a store of the
  playhead, view, rate, hover and selection, plus a set of canvas lane kinds: spans, marks, bars, curves, per-tick
  states and rows. Moving the playhead or the pointer redraws one overlay canvas, with no React render and no lane
  redrawn. A test holds it to that.
- **It wears the outstation's look,** as outside.wiki's fight page does: the outstation app's taupe plates, small
  buttons and pixel-star title bar, after outside.wiki's own translation of the app into CSS
  ([`src/outstation.css`](src/outstation.css)). Everything read off a fight sits in the app's dark windows, because the
  colours that mean something (the lanes, pink for what went wrong, the charts' animation colours) pass a contrast
  check there and not on the taupe. `?look=classic` keeps the black look from before.
- **Kill times are the game's own:** a TypeScript port of outside.wiki's reader, itself after RuneLite's
  ChatCommandsPlugin. It is tested on the game's real lines, including a raid with two attempts.
- **The 3D view is outside.wiki's own replay, in a frame, kept in step by messages.** [`src/replay/bridge.ts`](src/replay/bridge.ts)
  speaks the protocol outside.wiki's profile uses for its replays (`play`, `pause`, `seek` and `speed` in; `ready`
  and `tick` out), with outside.wiki's origin only, both ways. Debrief's timeline leads:
  - The replay plays on its own clock, told Debrief's speed, which is smoother than being pushed. It's put right when
    it drifts more than a tick's worth (a tick at 1×, four at 4×) from where the playhead is *by the clock* (a page
    busy for a moment draws a late frame; that's not a jump), then given a moment to settle.
  - A replay that can't be told a speed (outside.wiki's before revision 69 says none) plays on its own only at 1×. At
    another speed it's paused and moved by seeks, ten a second at most, which steps: at 4×, its clock stood still in
    165 of 179 frames and jumped two-thirds of a tick at a time. Told the speed, it moved in every frame.
  - What a person does inside it comes back: its trace, its play, its pause and a speed set with its keys. The
    replay's answers to Debrief's own commands are told apart from those, so nothing echoes.

  The frame is made only while the pane is open, as it is from the start unless the address says `3d=0`. The first
  time, the 3D view fetches the game's files; outside.wiki keeps them after.
- **A compare is one timeline with two clocks.** [`src/analysis/align.ts`](src/analysis/align.ts) finds the points
  both kills reached and keeps the longest run that goes forward in both; between them, time maps in straight lines,
  both ways. [The timeline's `warp.ts`](https://github.com/jhmcubed/timeline/blob/main/src/warp.ts) then draws any
  lane on another clock: it hands the lane a view whose `x()` is A's place for each of B's ticks, so every lane kind
  works stretched without knowing it.
- **A boss's page reads lists first and recordings only when asked.** Every page's fights and times come from the
  relay's lists, about one request a page. The recordings are read only when someone asks, one after another, through
  the same worker, and studied with the same code as a single fight. [`src/analysis/many.ts`](src/analysis/many.ts)
  then folds them together: the paths around where each kill's boss was first seen (so instances line up), and each
  phase's length and the boss's animations, counted from the moment the phase began.
- **It reads public fights straight from outside.wiki's relay.** That needs no backend of its own. The demo fights
  also ship with the site, so they still open when the relay doesn't have them for everyone (it keeps a fight 30 days
  unless it's kept, and a private one only for its own player).

```
src/
  recording/   the format's lines, the Fight model and its builder, the streaming parse, the worker
  analysis/    times (kill lines, splits), attacks (Blert's table), combat (lost ticks, damage), phases (a boss's
               lines), align (two kills lined up), many (one boss across many kills), study (all of it, once)
  replay/      the bridge to outside.wiki's 3D replay, and its pane
  views/       the front page, the study, the compare (its picker and map), a boss (its board and charts), the lanes
  data/        Blert's attack definitions, trimmed
```

## How fast

The goals were: the longest public fight (9,775 ticks) read in under 2 seconds, panning and zooming at 60 frames a
second with ten lanes, and the first fight on screen within a second of its download. Measured with
[`scripts/perf.mjs`](scripts/perf.mjs) in headless Edge on an Intel i9-14900K, against the production build (the read
alone runs the dev server's modules), with each recording coming from the relay over a home connection. The ranges
span two or three runs of each; the last runs had the 3D view open, as it is by default.

| | sburb's quick Nex | sburb's raid | the longest public fight |
|---|---|---|---|
| ticks | 103 | 7,882 | 9,775 |
| recording, gzipped | 0.27 MB | 3.4 MB | 5.8 MB |
| read in the worker, from memory (median of 5) | 25–37 ms | 235–313 ms | 264–435 ms |
| studied: every number on the page | under 1 ms | 4–5 ms | 1–2 ms |
| downloaded | 0.22–0.56 s | 0.29–0.73 s | 0.39–0.75 s |
| the timeline drawn, after the download's last byte | 11–35 ms | 57–327 ms | 38–251 ms |
| the timeline drawn, from opening the address | 0.29–0.61 s | 0.62–0.89 s | 0.53–1.03 s |

- **Reading** the longest fight takes under half a second, a quarter of the goal.
- **After the last byte** there is less left to do than a whole read: the worker reads the fight as it downloads, so
  by then most of it has been read. The 3D view's frame is made once the fight is read and doesn't hold the timeline
  up.
- **Panning and zooming:** a wheel step every frame for 600 frames, on the raid (12 lanes) and the longest fight (11).
  Frames came 6.1 ms apart, the rate headless Edge draws at here. With the 3D view closed none was slower than
  60 fps; with it opening its scene beside the timeline, one in 1,200 was. A step is the wheel handler, the store and
  every lane redrawn: at the median 0.3–0.4 ms panning and 0.5–1.1 ms zooming, and 6.7 ms at the slowest.
- **In Node,** `npm run bench` reads and studies four of sburb's fights from the tests' copies in 8–36 ms each.

## Tests

`npm test` runs 114 tests in jsdom with Vitest and Testing Library (the timeline's own 11 are in
[its repository](https://github.com/jhmcubed/timeline)):

- **The rules:** small recordings written by hand pin down every rule above. Examples:
  - darts' animation starting over every 2 ticks counts as an attack each time; a bow's animation wrapping round
    doesn't;
  - a special found from the special bar dropping;
  - a one-tick timing slip excused, and a punish's skipped cooldown not;
  - a shield hit counted apart from hitpoints.
- **Real fights:** sburb's own recorded fights check the numbers, such as Nex in 0:58.80 with 12 twisted bow shots,
  and Mad Angel with an elder maul special and then 24 soulreaper axe hits without a tick lost. They also check that
  the lanes, the totals and the log agree.
- **Kill times:** checked against the game's own lines, including the Fractured Archive's two attempts.
- **Comparing:**
  - Nex's nine phases read from both kills, and none guessed for a boss whose lines aren't known;
  - the quick kill lined up on the slow one: its anchors, each phase's ticks in each kill, the stretches adding up to
    the 141 ticks between 0:58.80 and 2:23.40, and a tick mapped there and back being itself;
  - an anchor out of order dropped rather than folding time;
  - a lane drawn on another clock;
  - the compare view's verdict, split table and B's tick following the playhead; the picker; and the app opening a
    compare from its address and swapping A and B without reading either fight again.
- **One boss, many kills,** against made-up pages (other players' fights never go into this repository):
  - the board's merging of every page's times, which fights are still up, and each page's quickest;
  - the trend's quickest so far and the game's PB;
  - each stretch's own commonest animations coloured, each keeping its colour, and the key naming only what's drawn;
  - sburb's two Nex kills read together: each phase's length matching its kill, the boss's animations inside their
    phase, and the heatmap's ticks adding up;
  - the boss view's board, picking two into a compare, reading a page's kills, and the list of every boss.
- **The timeline:** the store's zoom, pan, clamp and playback, and the address round trip. It also proves that 300
  moves of the playhead and pointer cause no React render and no lane redraw, and that when the view moves under a
  still pointer (`n`, or playback keeping the playhead in view), the readout names the tick now under it.
- **The 3D view's bridge,** against a stand-in frame on a fake clock:
  - it hears only outside.wiki's origin and its own frame;
  - a dragged playhead sends ten seeks a second at most and lands where it stopped;
  - at 1× drift is put right, but a late frame isn't taken for a jump;
  - at 2× and 4× a replay that can take a speed is told it and left to play, with drift judged by the speed, while
    one that can't is paused and moved by seeks; a speed set inside it becomes Debrief's;
  - a pause pressed inside it is heard even straight after a correction;
  - its answer to an earlier seek isn't taken for a person's doing.
- **The coach and the MCP server:**
  - sburb's slow Nex: its 9 lost ticks as three stretches (68 to 70 in Umbra the longest), each made only of lost
    ticks; Duke's 24 through protect from melee and 10 with nothing up; the moment to practise;
  - the slow Nex against the quick one, phase by phase: 45 of its 143 extra ticks in blood;
  - the recap's facts numbers only, and the same every time (so the relay's cache holds);
  - the whole MCP server through the MCP SDK's own client over an in-memory transport, against a stand-in relay: its
    eleven tools and their read-only marks, a page found by any spelling, one list read shared by three tools, the coach,
    the compare picking the page's quickest kill, and the recap sent numbers and no names;
  - the coach panel moving the playhead, and asking for a recap only when pressed.
- **The views:**
  - the front page against a fake relay, and its first screen playing the quick Nex kill from the site's own copy;
  - the study's keys (Home and End without scrolling the page), filters, 3D link and 3D pane (open from the start on
    the playhead, following a message from the frame, and no frame at all once it's closed or the address says
    `3d=0`);
  - the app falling back to the site's own copy of a fight the relay doesn't have;
  - the 3D pane starting closed for such a fight, and saying why when it's asked for, and on a phone.

CI runs the typecheck, the tests and the build on every push. On `main`, once they pass, the same build is deployed
to Cloudflare Pages, so a red build never ships. A second job builds the Docker image (which runs the typecheck and
the tests again inside it) and smoke-tests the running container.

The rules were also checked by hand against all 246 public fights on the relay, kept out of this repository: 22 kinds
of fight across 16 pages, Nex to the Chambers of Xeric. Every one reads, and every kill time the relay had worked out
matches. What looked wrong became one of the rules above, with a test:
- a shield's 7610 counted as a hit;
- a staff's animation looping, counted as an attack;
- the recorder's one-tick slips;
- the Nightmare never named as the fight's foe.

## Running it

```sh
npm ci
npm run dev        # http://localhost:5173
npm test
npm run build      # dist/, a static site
npm run bench      # read-and-study timings in Node
npm run mcp:build  # the MCP server, mcp/dist/outside-mcp.mjs (The coach, and Claude)
```

And in a browser (Chrome or Edge, headless), with `npm run dev` or `npm run preview` running:

```sh
node scripts/perf.mjs read     # the worker's read and the study, from memory (the dev server)
node scripts/perf.mjs pan      # a wheel step every frame (the preview)
node scripts/perf.mjs open     # opening a fight's address, cold (the preview)
```

Each takes fights as `page/fight` (sburb's quick Nex and raid by default).

### In a container

```sh
docker compose up --build    # http://localhost:8080
```

The [Dockerfile](Dockerfile) builds in stages: `npm ci` from the lockfile, then the typecheck, all the tests and the
build (an image can't be made from code that fails them), then only `dist/` in an unprivileged nginx
([docker/nginx.conf](docker/nginx.conf)) on port 8080, with a health check at `/healthz`. It answers as Cloudflare Pages
does for the live site: hashed bundles cached for a year, `index.html` checked every time, and an unknown path a real
404, never the app. [compose.yaml](compose.yaml) runs it with a read-only filesystem and no Linux capabilities. The demo
fights are bundled, so they open with no network.

`bash scripts/container-smoke.sh` starts the image that way and checks those answers; CI runs it on every push.

## Licence

The code is [MIT](LICENSE). Not covered by it:
- the game's fonts in `public/fonts` (Jagex's);
- Blert's attack table (MIT, Blert's own: see [THIRD_PARTY.md](THIRD_PARTY.md));
- the recordings in `public/demo` and `tests/fixtures` (sburb's own fights, here as demos and test data).

## Credits

Fights are recorded by the [Outside plugin](https://github.com/jhmcubed/outside-plugin) for RuneLite and served by
outside.wiki. Attack definitions come from [Blert](https://github.com/blert-io/protos) (MIT). The kill-time reader
follows RuneLite's ChatCommandsPlugin (BSD-2). See [THIRD_PARTY.md](THIRD_PARTY.md).

Created using intellectual property belonging to Jagex Limited under the terms of Jagex's Fan Content Policy. Not
endorsed by or affiliated with Jagex.
