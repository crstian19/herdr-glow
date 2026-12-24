# Pokémon agents

Every agent is a pixel-art Pokémon in a strip at the bottom of the window, and your work trains
it. The strip comes from Mathieu Croset's mod and Saif Harding's Pokémon agents plus (see
[NOTICE.md](../../NOTICE.md)); the game and the PC are this repo's own.

![Agents as Pokémon on the strip](strip.png)

## The strip

- Working Pokémon walk, idle ones stroll and nap, and blocked ones call for you.
- The tag under each one reads like the tab bar: a `support` or `fix` label, a name you gave, else
  the agent's own title. Next to it, its level, and a ★ if it's shiny.
- Click one to go to its agent. Right-click to choose another species (search by name, number or
  `gen 4`), its cries (off by default) and the scenery behind the strip (off by default).
- With the strip in your layout, the agents list (`glow-agents`) shows each Pokémon's face:
  determined while it works, worried while it waits on you, happy when it's done.

## The game

**Levels.** Each turn an agent finishes is one point of experience, and a sub-agent's turns train
its parent's Pokémon. Levels come quickly at first: Lv 11 after 10 turns, 21 after 50, 62 after
500 and 100 after about 1,300. Turns finished while the app was closed count too.

**Evolution.** At the games' levels. Pokémon that evolve with stones, trades or friendship get a
level of their own.

**Personality.** After enough turns, how the agent works shows: Leader, Night owl, Marathoner,
Early bird, Sprinter or Steady. It changes how fast the Pokémon walks and what an Eevee becomes.

**The box.** A Pokémon belongs to its agent. A minute after the agent ends, it goes to the box with
its level, and a later agent can bring it out. A fully evolved one at Lv 60 or more rests there
until you ask for it. An agent on a machine that's out of reach isn't treated as closed.

**Eggs.** You get one for every 100 turns, 20 merged pull requests or 7-day streak (free weekends
don't break it), and you can hold six. The first in line hatches after 30 turns into a species you
haven't met, from the region you know least.

**Medals.** Every turn counts for the region its Pokémon comes from. A region's eight medals come
at 10, 25, 50, 100, 175, 275, 400 and 600 turns; with all eight, a legendary joins you. Alola has
no gyms, so its medals are Z-Crystals.

**Shinies.** One new Pokémon in 50; one in 25 with a week's streak, and one in 20 from an egg. They
come out in a burst of stars.

**Balls.** Each Pokémon has its own, always the same one, out of 27:

| Ball | Who comes in it |
|---|---|
| Master Ball | Legendaries, and about 3 in 100 others |
| Cherish Ball | Shinies |
| Dream Ball | Those hatched from an egg |
| Poké, Great, Ultra, Premier… | About half of the rest |
| Dive, Net, Heavy, Moon… | The others, by type; a Dusk Ball at night |

## The Pokémon PC

Open it with the PC button on the strip, or from the command palette.

![Every Pokémon and its data](pc.png)

| Tab | What it shows |
|---|---|
| PC | Every Pokémon with its data, ball and evolution line. Give one to another agent here |
| Pokédex | The species you've met, by region |
| Medals | The eight medals of each region |
| Achievements | Your eggs and 38 achievements |
| Stats | Turns by day, hour, type, region and program |
| Settings | Which generations you play with, and whether to count merged pull requests |

Turning a generation off stops its new arrivals, eggs and evolutions. Its Pokémon, levels and
medals are kept, and come back when you turn it on again.

![The Pokédex](pokedex.png)

![The medals of each region](medals.png)

![Your stats](stats.png)

## The same game on several computers

Turns, levels, medals, eggs and the Pokédex of all your computers add up, also what each did offline.
Each one keeps its own agents, and a Pokémon that is out on one isn't handed out on another. There are
two ways, and you can mix them: every computer's turns are counted apart, so nothing counts twice
whichever way it arrives.

### In a file

In the PC, under Settings, "Carry it in a file" asks for a folder: a USB stick, or one that Syncthing
or similar keeps the same everywhere. Your game is joined with the `pokemon-game.json` in it, and the
result is saved there and on your computer. Do the same on the other computer, as often as you like.

### Through a server

Off by default. It needs a [CouchDB](https://couchdb.apache.org) of yours, and then it's automatic.

1. On the server, as its administrator, make a database and a user that can only open that one:

   ```sh
   DB=https://couchdb.example.com
   curl -u admin -X PUT "$DB/pokemon"
   curl -u admin -X PUT "$DB/_users/org.couchdb.user:pokemon" -H 'Content-Type: application/json' \
     -d '{"name":"pokemon","password":"A-LONG-PASSWORD","roles":[],"type":"user"}'
   curl -u admin -X PUT "$DB/pokemon/_security" -H 'Content-Type: application/json' \
     -d '{"admins":{"names":[],"roles":["_admin"]},"members":{"names":["pokemon"],"roles":[]}}'
   ```

2. On each computer, write `~/.config/herdr-app/pokemon-sync.curl` and close it to other users with
   `chmod 600`:

   ```
   url = "https://couchdb.example.com/pokemon/game"
   user = "pokemon:A-LONG-PASSWORD"
   ```

   Only `url`, `user` and `cacert` (for a certificate of your own) may appear, one per line.

The PC's Settings tab says when it last synced, or what's wrong. It sends a minute after something
changes and looks for news every five. The first time, the games of both computers are joined and
nothing is lost. To stop, delete the file: the game goes on with all it has.
Update the mod on every computer: an older version refuses a game saved by a newer one.

What is sent, or saved in the file: the Pokémon with their levels and dates, the medals, achievements and eggs, the counts
behind Stats (with the names of the programs, like Claude Code) and a fingerprint of each merged pull
request, to count it once. Names of spaces, projects and repositories stay on each computer. The
address must be `https`, and only `curl` reads the password.

## What it does on your machine

- **Downloads.** The mod ships no art. The first time each thing is needed, `curl` downloads it into
  `~/.config/herdr-app/data/pokemon-agents/`: sprites and portraits from
  [PMDCollab's SpriteCollab](https://github.com/PMDCollab/SpriteCollab); icons, medals, balls, the
  egg and front sprites from [PokeAPI](https://github.com/PokeAPI/sprites); menu icons from Pokémon
  Showdown; route maps from [VGMaps](https://www.vgmaps.com); and the ball's sounds.
- **Programs.** ImageMagick (`magick`, or `convert` on version 6) cuts the sprites; without it you
  see names only. `ffmpeg` softens the "done" chirp, only with cries on.
- **GitHub.** If the GitHub CLI is installed and signed in, it runs
  `gh search prs --author=@me --merged` every 30 minutes to count the pull requests merged since
  the game started. Turn it off in the PC, under Settings.
- **Your save.** It stays on this machine, in Herdr's own shared state, unless you
  [share it](#the-same-game-on-several-computers) through a server of yours or in a file.
- **Cries.** They're downloaded only once you turn them on. Herdr's own alert sounds keep playing;
  to hear only the Pokémon, point `sounds.blocked` and `sounds.done` in `settings.json` at
  `mods/pokemon-agents/silent.mp3`.
