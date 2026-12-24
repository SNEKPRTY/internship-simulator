# Modules

`src/simulation/types.ts` is the contract. The rules change a `GameState` 60 times a second, and the view, sound and screens only read it. The rules never read the real clock or `Math.random`, so a seed and a list of inputs always replay the same round.

Coordinates are metres. Y is up. Facing and yaw are radians: 0 looks along +Z and a quarter turn looks along +X.

## Owners

| Piece | Owns | Stand-in today |
| --- | --- | --- |
| Foundation | `src/simulation/`, `src/office/`, `src/round/`, `src/interns/`, `src/player/`, `src/view/view.ts`, `src/view/camera.ts`, `src/interface/session.svelte.ts`, `src/interface/test-hook.ts`, `package.json`, the lockfile, `.github/`, `scripts/`, `docs/` | Walking, warnings, gas, places, release |
| Characters | `src/view/figures/`, `public/figures/` | Mannequins, when the private interns are not served |
| Rooms | `src/view/office/`, `plans/`, `public/office/` | None |
| Sound | `src/audio/`, `tools/audio/`, `public/audio/` | Placeholder recordings made from code |
| Browser suite | `e2e/`, `playwright.config.ts`, `docs/playtest-plan.md` | One short test |
| Rivals | `src/rivals/` | None |
| Combat | `src/combat/` | None |
| Lockout and hidden exits | `src/lockout/`, `src/exits/` | Working. The rooms have no art for the exits yet |
| Items, doors and Nia's edge | `src/traces/`, `src/items/`, `src/doors/`, `src/vault/` | None |
| Interface | `src/interface/App.svelte`, new components beside it, `controls.ts`, `hud.ts`, `menus.ts`, `settings.ts`, `style.css` | None |
| Story | `src/story/`, new screens in `src/interface/story/` | None |

Change a file that another piece owns only for a one-line connection, and say so in the pull request. Ask the foundation for a change to the contract or a dependency. New fields should be optional, so other branches keep building.

## Rules

`src/simulation/simulation.ts` runs the systems in a fixed order: player, items, exits, rivals, combat, traces, story, vaults, doors, Nia's own surrender, the deals she offers, lockout. She is offered a surrender only when nothing else wants the action button, and a deal only after that. Each one is a `System`, `(world, input, seconds) => void`, from `src/simulation/world.ts`.

- Use `world.random` for every choice.
- Move interns with `walk` in `src/interns/walk.ts`. It handles stamina, injury, collision and footsteps for everyone.
- Find routes with `findPath`. Test sight and hearing with `canSee` and `canHear` in `perception.ts`.
- End somebody's round only with `endFor` in `src/round/contest.ts`. It settles places and releases once.
- Gas reaches an intern when `isInGas` in `src/lockout/pocket.ts` says so: in a sealed room, or outside the last safe pocket.
- Call `notify` for anything the player must be able to read. Emit an event for anything only sound or animation needs. The list is `GameEvents`.

### Items

`src/items/` holds one shared pool of slots, shelves to search and the radio. Gain or lose an item only with `takeItem`, `loseItem`, `dropItem` or `giveItem`, so the slot limit and the hand stay right. `Pickup` can hold any item, so check `item`. For something on the action button, call `offerAction` in `src/player/action.ts`. It needs a new press of what the screen already showed.

`src/doors/` holds the doors that people open and shut. `state.shutDoors` lists those that are shut but not sealed. Sight and hearing take the whole state, so shut doors count. Pass it to `barriersFor` too: a bare `state.open` still works there, for routes, and ignores shut doors. Routes use `state.open`, because a rival opens the doors on its way.

`src/vault/` carries anybody over the obstacles listed in `vaultables`. Start one with `beginVault`. The landing always finishes and is loud.

### Signs of use

Crossing a doorway or running the copier emits `used` and leaves a trace. Call `leaveTrace` in `src/traces/traces.ts` for any new thing. Beside one, Nia reads how long ago somebody else used it, never who, in `state.reading`. `inspect` fires once for each check.

### Rivals

Each rival runs through the same steps every tick: `senses.ts` updates what they saw and heard, `stance.ts` decides what somebody means to them, and `rivals.ts` acts on the most urgent thing. `temperaments.ts` holds every number and line that makes the seven rivals different, so tune them there. Two traits live with the shared rules instead: Yara recovers from a light attack sooner (`combatRules.light.yarasRecovery`) and June's steps carry less far (`senseRules.junesQuietShare`).

A rival's memory lives in `mind.ts`, outside `GameState`. It holds only what that rival perceived. Do not read another intern's position in a decision unless a contact, a sound or a blow gave it to them.

`dealings.ts` is what they say to each other and to Nia: truces until the next room shuts, a warning about a closing room, blame for whoever stands over a body, and a witness, or the victim once awake, who puts it right. It writes `regards` through `setRegard`, which never lets a passing opinion replace one that the story marked as lasting.

`surrenders.ts` decides when a rival yields, how they answer somebody who yields, and what everybody who saw it remembers. The rules of a surrender are in `src/combat/surrender.ts`.

`demands.ts` is the threat in the middle of the round. In the long shift Celeste also comes looking for Nia with one demand from minute three, before any room has shut. Ignoring that one costs a single light blow, and then Celeste leaves her alone for five minutes. After a room seals, Celeste walks up to a Nia she has been following and asks for what she holds, or for the room. Nia has a few seconds to put it down, to leave the room she was told to leave, or to stand her ground. Opening the offer, a truce or an accepted surrender ends the demand. Whoever accepts a surrender keeps `peace` in their mind, which only a new blow or the last stand ends early. If she ignores it, Celeste hurts her once or twice, stops there and does not ask again. A contact in `mind.ts` keeps how somebody looked when last seen, so `stance.ts` never reads a stranger's live health.

Celeste's own ability is in `sellWayOut` in `dealings.ts`: she pays for a truce with a room she has been in lately. Rivals who need one ask for it, and she offers it to Nia once, after the first lockout.

`nias-deals.ts` is Nia's side. From the first warning on, she can ask a calm rival within four metres, who has seen her, for a truce until the next room shuts. The answer follows their attitude, what they hold against her and whether she kept her word before. Somebody who said no may still take the item in her hand for it, if they want it and do not blame her. She asks each person once before a room shuts and has one deal of her own at a time. The truce itself is the one in `dealings.ts`, so a blow from her breaks it and the other blames her.

Before the first blow of a new fight with Nia, a rival says why and waits a moment. Nobody strikes right after a scene.

`reports.ts` is what two of them work out about the office. Nolan sees from a stair landing in a closing room whether the stairs still lead to a room that stays open, says so and goes at once. Ellis tells somebody beside him when a heal or a way out that they remember is gone, if he found that out himself.

`arms.ts` is how they choose weapons and use the pistol. They find weapons as the player does, by seeing them. A rival takes aim in plain sight for more than a second before every shot, some shots go wide, and nobody shoots somebody dead whom they have not beaten before, until the final stand.

These limits are our own choices, not the design's:

- Nobody hunts until the first room has sealed, so a new player gets a minute and a half to find their feet. Hitting a rival still starts a fight at any time. Whoever attacks first loses that peace: everybody who saw it or heard of it needs less of an advantage to attack them.
- A rival gives up a chase after a few seconds, and leaves the first person they knock out time to wake and go.
- Before the final stand nobody attacks an equal without a reason, so hiding and stepping aside stays worth it. In the final stand, somebody they saw swing comes before somebody who kept their hands down.
- They hesitate over somebody who is down before a finisher starts. Before the final pocket shrinks, Celeste and Nolan use one once two rooms are left. Everybody except Aaron and June also uses one on somebody who attacked them for no reason, was knocked out and forgiven, and came back.
- A rival in a fight answers a hit within about half a second. From the third light attack in a quick row, each takes longer to recover from, and light hits cannot stagger the same person twice within a second, so tapping is a poor plan.

## View

`openView` adds two parts to one scene. Each is a `ViewPart`: a `group`, `update(state, seconds, look)` once a frame, and `dispose`.

- `openOffice()` in `src/view/office/office-view.ts` draws rooms, doors and gas.
- `openFigures()` in `src/view/figures/figures.ts` draws the eight interns by `InternId`.

`src/view/look.ts` is how the finished picture reaches the screen and how a finished intern is drawn. A private build can put its own file there: `PRIVATE_LOOK=private/look/index.ts pnpm build`. `private/` is ignored, so nothing in it is ever committed. Mark a `Stage` that shows something to read with `isPage`.

Load files with a relative address such as `office/rooms.bin`, because a preview may not sit at the root.

## Cutscenes

A scene waits in `state.scenes` until the story starts it, and only a playing scene stops the round clock. `src/interface/story/StoryScene.svelte` picks the screen for each name.

- `src/view/story/film.ts` plays beats: a shot, where the camera ends up, and at most one line. `placeCamera` widens or moves a shot so that a phone still shows what it needs.
- Scenes in the real rooms are in `live-scenes.ts`. `session.film` draws them, and `Look.shot`, `poses` and `healHeldBy` stage them without touching the round.
- Memories have a set of their own in `night-set.ts` and `night-stage.ts`. `session.filmStage` draws it.
- `Cutscene.svelte` holds the bars, the subtitle, Next and Skip. Buttons over things in the picture are its children.

## Sound

`src/audio/sound.ts` turns `GameEvents` and the state into sound, so a piece that emits an event is heard without more code. `manifest.ts` lists every sound with its loudness and reach. To replace a placeholder, save a new MP3 under the same name in `public/audio/`. A loop must hold its `seconds` plus half a second that repeats its start.

`bun tools/audio/build.ts` makes all the placeholders again and needs `ffmpeg`. Add a folder and part of a name to make only some of them. It overwrites files with the same names.

The PA's lines are in `src/audio/announcements.ts`, by the exact words of each notice. Change a PA notice there too and record it again with the steps in `tools/audio/voice.ts`, or a test fails. The full office closes several rooms at once, so its lines are joined from the short recordings listed as `parts` there. Listen to each new take, because the voice sometimes slurs a word and reads a line differently each time. It is Piper's `ljspeech` voice, which learned only from public-domain recordings and is in the public domain itself. Piper is under the GPL, which covers the program and not the sound files it makes.

## Floor plan

`plans/building.json` is the one source for the rooms. `src/simulation/geometry.ts` reads it for walls, doors and solid pieces, so a new piece in the plan blocks people without more code. The copier and the hidden exit places are named there too. Starting places and pickups are in `starts.ts`.

The building has three floors: the ground floor, the open office with its gallery upstairs, and the basement. The rules lay them side by side in x (upstairs 60 m along, the basement 120 m), so people above each other are never near each other. A stair joins two of those maps halfway up, and `crossSeam` carries people over. The picture stacks the floors: put things in it with `standAt` from `src/view/place.ts`, which turns a place in the rules into one in the building. `GameState.roundRooms` holds the rooms a round uses. Compare `open` with that, never with the whole building.

`plans/ground.ts`, `plans/upper.ts`, `plans/basement.ts` and `plans/stairs.ts` furnish every piece in the plan and place the lamps. `plans/shell.ts` turns the plan into real heights and cuts the openings for the stairs and over the lobby. `public/office/` holds the result: `rooms.bin` for the ground floor and the gallery, and `upper.bin` and `basement.bin`, which load only for a round that uses those floors. They are compiled by EnvironmentBuilder V2 at `7e8f6ac7d4a5f191cad51f255653a3da3266f333` and lit in advance. After a change in `plans/`, make all three again (about three minutes) and commit them:

```sh
node plans/bake.ts <EnvironmentBuilder V2 folder>
```

A test fails when a file is older than the plan or its furniture, and another when something solid is drawn where people can walk: give it a piece in the plan. Each room is its own mesh, so a sealed room that nobody can see into is not drawn. Every portal in the plan is a door. Clear glass goes in `windows`: it stops bodies and arms, and only the sill hides somebody who keeps quiet. `plans/beyond.ts` is the corridor that cannot exist, behind a meeting-suite window whose shutter rises after the first lockout. The boardroom upstairs has another such window, onto the same boardroom again. The rules treat both windows as walls.

## Look of the screens

Shared colours and classes are in `src/interface/style.css`. Amber (`--lamp`) is reserved for closing rooms.

## One file to play

`bun tools/package.ts <build folder> <new file.html> [folder=address ...]` puts a finished build in one HTML file that opens without a server. A file that includes the private interns must never be uploaded or committed.

## Page address

- `?seed=7` fixes the seed.
- `?start=before-warning` opens a developer start. The names are `startKinds` in `types.ts`.
- `?start=whole-office` plays all three floors: twelve rooms, five lockouts and about 36 minutes. The title screen starts the same round with "Start a long shift", and the ground floor with "Start your shift".
- `?test=1` adds `window.__internshipTest` with `starts`, `snapshot()`, `advance(milliseconds)` and `loadFixture(name)`. Without it, the hook does not exist.
