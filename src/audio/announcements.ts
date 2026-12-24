import { contractions, warningRules } from '../lockout/schedule.ts'
import { pocketRules } from '../lockout/pocket.ts'
import { roomNames, type RoomId } from '../office/office.ts'

const groundRooms = ['G1', 'G2', 'G3', 'G4'] as const satisfies readonly RoomId[]

/** What the PA says while Nia wakes up. The screen shows the same words. */
export const opening = 'opening'

/**
 * Every line the PA has a recording for, by the exact words of its notice. A notice with other words keeps its
 * chime and caption, and a test fails so that somebody records it.
 */
export const announcements: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    groundRooms.flatMap(room => [
      [`Great work, team! ${roomNames[room]} will close in ${contractions[0].lead} seconds. Please move along.`, `warning-${room}`],
      [`Final call! ${roomNames[room]} will close in ${warningRules.finalCall} seconds.`, `final-${room}`],
      [`Now closed: ${roomNames[room]}. Thank you for being a team player.`, `closed-${room}`],
      [
        `Too many interns are still here. In ${pocketRules.waitSeconds} seconds, the safe area in ${roomNames[room]} will shrink. Please follow the clean air.`,
        `pocket-${room}`,
      ],
    ]),
  ),
  'Congratulations! A return offer has been accepted. One place is left.': 'accepted-one-left',
  'Congratulations! A return offer has been accepted. No places are left.': 'accepted-none-left',
}

/** Recordings by file name, with the words to read. */
export const recordings: Readonly<Record<string, string>> = {
  [opening]:
    'Good morning, interns! Thank you for completing your onboarding. Two of you will receive return offers today. Have a productive shift!',
  ...Object.fromEntries(Object.entries(announcements).map(([words, name]) => [name, words])),
}
