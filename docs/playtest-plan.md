# First player journey: browser playtest plan

One round as Nia on the four-room ground floor: start, lockout, the "A Heal for Your Word" offer, The Missing File, then HR or a defeat and a restart.

Run it with `pnpm test:browser`. `ci.yml` runs the same command once for each push to `main`, not on pull requests.

## Rules for these tests

- Press the real keys and click the real buttons. The test hook only reads the state, steps time and picks a start.
- A start never sets a result. If a test needs that to pass, the game has a bug.
- Measure waits on the round clock. No test sleeps.
- An error in the page or its console fails the test.
- Add a scenario when the part it needs is on `main`. Do not skip one to get a green run.

## Scenarios

| ID | Scenario | Passes when | Status |
| --- | --- | --- | --- |
| J1 | Start a shift | The buttons start the round, four interns and two places show, and a held key moves Nia in real time. | Automated |
| J2 | Read a warning | The screen names the closing room, the countdown and the next room, and they match the rules. | Automated |
| J3 | Escape while severely injured | From the lobby's far corner, after six seconds of hesitation, walking to the room on screen leaves more than five seconds. | Automated |
| J4 | Stay behind | The room seals at the cutoff, the doorway stops Nia and the gas hurts her. | Automated |
| J5 | Move during a warning | The warned rooms, routes and cutoff stay the same. | Automated |
| J6 | Hear the offer | The rival making the offer holds the heal, and the choices show on screen. | Waits for the story |
| J7 | Play the memory | It plays once, the round clock stops, and Nia's place, health and items are unchanged after it. | Waits for the story |
| J8 | Ignore the mission | The same offer plays the memory when the mission was never accepted. | Waits for the story |
| J9 | Refuse to accuse | Nia gives only what she saw, or walks away, and the round goes on. | Waits for the story |
| J10 | Reach HR | When everyone left has a place, HR appears with the return offer. | Waits for a round that can end in a release |
| J11 | Lose and restart | The defeat gives its cause, and the keyboard alone restarts the same fresh round. | Automated |
| J12 | Replay a seed | The same seed and keys give exactly the same round. | Automated |
| J13 | Ordinary visit | Without `?test=1`, the hook does not exist. | Automated |

## Edge cases to play by hand

- Hold a movement key while the memory starts, and let go during it.
- Hear the offer just before a cutoff. The memory should wait for a safe break.
- Cross a doorway just before, exactly at and just after the seal.
- Switch tabs, resize to a phone and restart several times in a row.
- Mute the sound and check that the warning is still clear.
- Walk the menus with only a keyboard, then with only a gamepad.

## Bug reports

Give the commit, the seed or start, the steps, and the expected and actual result. Send it to the owner in [modules.md](modules.md).

These tests use a software renderer. They cannot show frame rate on a real device, or that a first-time player understands the warning or Nia's dilemma. Both stay unverified until a person plays it.
