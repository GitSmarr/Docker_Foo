# Turtle Tide — Gameplay Design

**Demo:** `game/index.html` is the self-contained v1 demo (three.js r128 from
cdnjs, no build step). Serve the folder or open the file in any browser;
portrait phone is the target layout. Debug hooks live on `window.__debug`.

A three.js browser game for iPhone. You stand on the beach looking out over a calm
lake with gentle, realistic waves. Turtles surface out near the horizon and rush
the shore in waves. Behind you sits your sandcastle. Stop them before they reach
it and chomp it to rubble.

Style: Plants-vs-Zombies-lite lane defense, tuned for one-thumb portrait play.

---

## 1. Scene & camera

- **Portrait orientation**, fixed camera at beach height looking out across the water.
- The water is a single large plane with Gerstner/vertex-displaced waves — the
  "looking out from the beach on a lake" view is the visual centerpiece.
- **5 invisible lanes** fan out from the shoreline toward the horizon. Because the
  camera looks down-lane, approaching turtles grow larger as they close in —
  free tension from perspective alone.
- The **sandcastle** sits at the bottom of the screen at the top of the beach,
  always visible, with clear damage states.

## 2. Core loop (second-to-second)

1. **Spawn** — A turtle head pops up near the horizon in one of the 5 lanes,
   with a ripple so the eye catches it, and starts swimming toward shore.
2. **Advance rhythm** — Turtles alternate between *surfaced* (visible, tappable)
   and *submerged* (invisible, untappable). They keep moving while under, so the
   player must re-acquire them each time they pop up — closer than before.
3. **Tap attack (free)** — Tapping a surfaced head deals 1 damage. This is the
   player's always-available weapon; no cost, no cooldown.
4. **Economy** — Shells are the currency:
   - a slow passive drip while a wave is active, plus
   - a bounty per turtle killed, plus
   - occasional bonus shells that wash up on the beach and must be tapped
     before the tide pulls them back (keeps eyes moving, rewards attention).
5. **Place defenders** — Shells buy defenders placed into per-lane slots
   (one tap on a card, one tap on a slot):
   - **Net buoy** — cheap; floats in a lane's shallows and *slows* every turtle
     passing through it. Doesn't kill; buys time.
   - **Crab** — pricier; sits at a lane's waterline and pinches any turtle in
     its lane's shallows for steady damage. The workhorse killer.
6. **Breach** — A turtle that crosses the waterline crawls up the sand and
   chomps the sandcastle repeatedly until killed (still tappable on land).
   Each chomp knocks off castle HP and visibly crumbles a tower/wall.
7. **Defeat** — Castle HP hits 0 → the castle collapses → game over → score
   screen (waves survived, turtles stopped, best run) → instant restart.

The intended dance: taps handle stragglers and emergencies *right now*, shells
spent well handle the future. Every wave the player is asking "do I tap my way
out of this, or bank shells for another crab?"

## 3. Wave loop (PvZ-style session structure)

- **Wave banner** ("Wave 3") → turtles spawn on a schedule → last turtle dies →
  short calm (collect shells, place defenders, breathe) → next wave.
- Escalation levers, in the order they unlock: spawn count → spawn rate →
  turtle speed → new turtle types → multi-lane simultaneous pushes.
- Every 5th wave is a **surge wave** ("A huge wave of turtles is approaching!"):
  double spawns, all lanes at once, capped by a mini-boss.
- Endless with escalating waves in the demo; score = waves survived + kills.
  Discrete levels/worlds can come later.

## 4. Turtle roster

| Type | HP (taps) | Speed | Behavior | Introduced |
|---|---|---|---|---|
| **Slider** (basic) | 2 | 1.0× | Steady surface/dive rhythm | Wave 1 |
| **Juvenile** (fast) | 1 | 1.8× | Small, quick, short surface windows | Wave 3 |
| **Softshell** | 2 | 1.4× swim | Rushes the beach line and digs into the sand — buried, it's an untouchable mound (taps and crabs both useless). Pops its head out ~1.2 s at a time; that's the only hit window, and a non-lethal bonk knocks it straight back under. After 4 peeks it erupts and dashes for the castle at ~2.8× crawl speed | Wave 4 |
| **Snapper** (armored) | 4 | 0.7× | Shell soaks hits — first 2 taps bounce off with a *clonk*. Bites net buoys on the way past: 3 durability per pass instead of 1 | Wave 5 |
| **Boss snapper** | 12 | 0.5× | Surge waves only; shoves through/destroys one defender on contact, huge castle damage | Wave 10 |

The armored snapper is the PvZ "bucket zombie" — the unit that forces spending
on crabs instead of pure tapping.

## 5. Starting balance numbers (tune in playtest)

| Knob | Value |
|---|---|
| Castle HP | 10 (chomp = 1 dmg every 2 s) |
| Lanes | 5 |
| Surface window | 2.0 s up / 1.5 s under (shrinks with waves) |
| Time horizon→shore (Slider) | ~12 s |
| Shell drip | 1 per 2 s during waves |
| Kill bounty | Slider 3 · Juvenile 2 · Snapper 6 · Boss 25 |
| Washed-up bonus shell | 5, ~every 15 s, 4 s to grab |
| Net buoy | 10 shells, slows lane 50%, 8 turtle-passes durability |
| Crab | 25 shells, 1 dmg/s to turtles in its shallows, permanent until boss-shoved |
| Defender slots | 1 per lane in demo (2 rows later) |

## 6. Feedback & juice (non-negotiable for feel)

- Catch/kill: splash burst, shell fountain toward the counter, pitch-rising pop
  for kill streaks.
- Armor bounce: distinct *clonk* + spark so "not working" reads instantly.
- Breach: alarm sting + castle crunch + screen-edge red pulse in that lane.
- Ripples for every surface/dive event — the water itself is the radar.
- Haptics via short `navigator.vibrate` where supported; silent-fail elsewhere.

## 7. iPhone browser constraints (bake in from day 1)

- **Hit targets**: raycast against an enlarged invisible sphere around each head
  (≥44 pt effective), never the visual mesh alone.
- **Touch handling**: `touch-action: none`, prevent double-tap zoom and
  pull-to-refresh, respect safe-area insets for HUD.
- **Performance**: cap `devicePixelRatio` at 2, one water material, instanced /
  low-poly turtles, no realtime shadows in v1 (blob shadows), target 60 fps on
  an iPhone 12-class GPU.
- **Audio**: unlock the WebAudio context on first tap (iOS requirement).

## 8. v1.1 — depth placement, upgrades, and the dock

- **Free-depth buoys.** Buoys are no longer pinned near shore: in placement
  mode the whole lane lights up and the buoy drops wherever you tap (down to
  z = -18). Deep buoys slow turtles early, before they're a threat; shallow
  buoys guard the final stretch. One buoy per lane.
- **Upgrades.** Tap any placed item to pop an upgrade chip above it; tap the
  chip to buy. Buoy → 15 shells: 65% slow and +12 durability. Crab → 30
  shells: pinches almost twice as fast. One upgrade tier for now.
- **The dock.** Clearing a wave earns one free dock piece (badge on the Dock
  card; they bank). The first piece picks the pier's lane; each later piece
  extends it ~2.6 units deeper, up to 7 pieces. Every piece is an over-water
  build slot: a crab placed on the dock covers its own lane *and both
  neighbors* around its depth, so the dock trades lane coverage for reach —
  and choosing its lane is the run's biggest decision.
- **The dock dog** (40 shells, one per dock). A little dog that runs the
  pier end to end, barking as it goes. Each bark briefly slows swimming
  turtles near it (dock lane ± 1) and **marks** them for ~6 s: a marked
  turtle carries an orange marker buoy even while submerged, so you never
  lose track of it in the dog's stretch of water. Because the patrol spans
  the whole pier, every dock piece you add extends how early turtles get
  tagged and slowed — dock length is the dog's range. Upgrade (25): faster
  runs, wider bark, stronger slow, longer marks.

## 9. Demo scope

**v1 demo builds exactly:**
- Water scene with waves, 5 lanes, sandcastle with 4 damage states
- Slider + Juvenile + Snapper turtles, surface/dive rhythm, tap attack
- Shell economy (drip + bounty + washed-up bonus), net buoy + crab defenders
- Wave loop with escalation and surge wave every 5th, HUD (shells, wave, castle
  HP), game over + best score (localStorage)

**Deferred (v2+):** boss snapper, more defenders (sandcastle wall, seagull
airstrike), turtle species collection log, streaks/multipliers, daily challenge,
discrete levels, sound settings.
