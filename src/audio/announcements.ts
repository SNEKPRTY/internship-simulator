import { oneFloor, threeFloors } from '../lockout/pacing.ts'
import { warningRules } from '../lockout/schedule.ts'
import { roomIds, roomNames, type RoomId } from '../office/office.ts'

const groundRooms = ['G1', 'G2', 'G3', 'G4'] as const satisfies readonly RoomId[]

/** What the PA says while Nia wakes up. The screen shows the same words. */
export const opening = 'opening'

/** Lines read in one go, by the exact words of their notice. They cover every notice of a round on one floor. */
export const announcements: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    groundRooms.flatMap(room => [
      [`Great work, team! ${roomNames[room]} will close in ${oneFloor.contractions[0].lead} seconds. Please move along.`, `warning-${room}`],
      [`Final call! ${roomNames[room]} will close in ${warningRules.finalCall} seconds.`, `final-${room}`],
      [`Now closed: ${roomNames[room]}. Thank you for being a team player.`, `closed-${room}`],
      [
        `Too many interns are still here. In ${oneFloor.pocket.waitSeconds} seconds, the safe area in ${roomNames[room]} will shrink. Please follow the clean air.`,
        `pocket-${room}`,
      ],
    ]),
  ),
  'Congratulations! A return offer has been accepted. One place is left.': 'accepted-one-left',
  'Congratulations! A return offer has been accepted. No places are left.': 'accepted-none-left',
}

const leads = [...new Set(threeFloors.contractions.map(({ lead }) => lead))]

/**
 * Pieces for the full office. Several of its rooms close at once, in far too many mixes to record each one, so the PA
 * joins a line from these, as a railway station does. The list of rooms is always in the order of `roomIds`.
 */
export const parts: Readonly<Record<string, string>> = {
  'Great work, team!': 'part-great-work',
  'Final call!': 'part-final-call',
  'Now closed:': 'part-now-closed',
  [`Too many interns are still here. In ${threeFloors.pocket.waitSeconds} seconds, the safe area in`]: 'part-pocket',
  ...Object.fromEntries(roomIds.map(room => [roomNames[room], `part-room-${room}`])),
  ...Object.fromEntries(roomIds.slice(1).map(room => [`and ${roomNames[room]}`, `part-and-${room}`])),
  ...Object.fromEntries(leads.map(lead => [`will close in ${lead} seconds. Please move along.`, `part-close-in-${lead}`])),
  [`will close in ${warningRules.finalCall} seconds.`]: `part-close-in-${warningRules.finalCall}`,
  'Thank you for being a team player.': 'part-thank-you',
  'will shrink. Please follow the clean air.': 'part-will-shrink',
}

const wordsOfParts = Object.keys(parts)

/**
 * The recordings that read a notice aloud, in order. A notice with other words has none and keeps its chime and
 * caption, and a test fails so that somebody records it.
 */
export function recordingsFor(text: string): readonly string[] | undefined {
  const whole = announcements[text]
  if (whole) return [whole]
  const found: string[] = []
  let rest = text
  while (rest) {
    const words = wordsOfParts.find(each => rest.startsWith(each))
    if (!words) return undefined
    found.push(parts[words]!)
    // What is left between two parts is a space, or the comma or full stop after a room.
    rest = rest.slice(words.length).replace(/^[,.]? /, '')
  }
  return found
}

/** Recordings by file name, with the words to read. */
export const recordings: Readonly<Record<string, string>> = {
  [opening]:
    'Good morning, interns! Thank you for completing your onboarding. Two of you will receive return offers today. Have a productive shift!',
  ...Object.fromEntries(Object.entries({ ...announcements, ...parts }).map(([words, name]) => [name, words])),
}
