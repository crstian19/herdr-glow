# Changelog

## v0.3.1 (2026-11-28)

### New
- Cries can be turned off. The picker's Cries row has a third choice, Off: no cries, chirps or
  Poke Ball sounds. Herdr's usual blocked and done sounds play in their place (copies of Herdr's
  own, `herdr-blocked.mp3` and `herdr-done.mp3`), so you still hear when an agent needs you, unless
  sounds are off in Herdr's Settings > Alerts. Picking Let's Go or Showdown turns cries back on.

## v0.3.0 (2026-11-11)

### New
- Scenery. A band of a real route sits behind the strip, from one of the games Red/Blue to Emerald:
  Red/Blue Route 3, Yellow Route 3, Gold/Silver Route 38, Crystal Route 29, Ruby/Sapphire Routes
  103 and 116, FireRed/LeafGreen Routes 3 and 22, Emerald Routes 117 and 118. It's drawn at the
  games' pixel scale and dimmed under the theme's chrome, so the Pokemon stay easy to see; a small
  label in the corner names it. By default it shuffles to a new scene every 20 minutes; the
  picker's new Scene row picks one game, or turns it off. Name tags sit on a pill over a scene.
- Poke Ball entrance. An agent's Pokemon arrives in a Poke Ball: it drops in, wobbles until the
  sprite is ready, then pops open with a flash and the Pokemon grows out of it. For an agent started
  while Herdr runs, with the games' throw, shake and open sounds, then its cry; agents already
  running when Herdr starts arrive quietly.
- Cry sets. The picker's Cries row switches every Pokemon between Let's Go's cries (the default,
  from PokeAPI's cries) and Pokemon Showdown's, and plays a preview.
- Name tags show an agent terminal's `support` or `fix` label when it has one
  (`hc label t3 support=1234`).

### Changed
- Cries are softened: a touch higher, rumble and harsh highs cut, all at the same quiet loudness,
  since the games' cries are loud and some are startling. The done chirp is a little louder (70 %).
- The picker is 620 px tall, for the Scene row.

## v0.2.0 (2026-11-06): Pokemon agents plus, by SaifHarding on mathieucroset's original

### New
- Faces in the sidebar. A new mod, `pokemon-agents-list`, is Herdr's agents list with each agent's
  PMDCollab portrait in place of its program icon. The face follows the agent: Determined while it
  works, Worried while it waits on you, Happy when it's done, Normal otherwise. A Pokemon without
  that face shows Normal; one without portraits shows its menu icon.
- Cries. When an agent starts waiting on you, its Pokemon cries (an MP3 from Pokemon Showdown). When
  it finishes while you weren't looking, it chirps: the same cry, higher and at half volume. At most
  one sound every 1.5 s. Pikachu and Eevee use their voiced Let's Go cries rather than the 1996 ones.
- `mods/pokemon-agents/silent.mp3`, to point Herdr's own blocked and done sounds at.

### Changed
- The strip fetches the menu icons, each agent's portraits and its cry as soon as the agent turns
  up, so they're ready before they're needed. It needs ffmpeg for the chirp.

## v0.1.2 (2026-11-05)

### Fixed
- Idle agents fall asleep again when nothing has happened in their tab since
  Herdr started. Herdr reports no change time for those tabs, and the strip
  read that as "awake", so long-idle Pokémon never slept.

## v0.1.1 (2026-11-04)

### Fixed
- With Herdr's zoom set to anything other than 1, Pokémon no longer walk out of
  the window, and the name tags show again. The strip now converts its reported
  size by the zoom ([#1](https://github.com/mathieucroset/herdr-pokemon-agents/issues/1)).
- If the window gets narrower while a Pokémon is walking, it stops inside the
  strip instead of walking past the new edge ([#1](https://github.com/mathieucroset/herdr-pokemon-agents/issues/1)).

Thanks to [@Blasg2](https://github.com/Blasg2) for the report and the fixes.

## v0.1.0 (2026-11-04)

First release. Every agent is a pixel-art Pokémon (from the first 151) roaming a
strip at the bottom of the window: working agents walk, idle ones stroll and
nap, blocked ones stop and call for you. Click a Pokémon to jump to its agent;
right-click it (or press `alt-shift-p`) to choose which Pokémon it is.
