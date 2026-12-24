/** The Missing File as plain steps, so a test can play it without a screen. */
export type LogEntry = { id: string; time: string; who: string; note: string; finding: string }
export type Page = { id: string; date: string; title: string; hint: string }
export type Step = 'log' | 'cause' | 'accept' | 'rebuild' | 'ask' | 'done'
export type Memory = {
  step: Step
  read: readonly string[]
  /** Pages back in the file, in order. */
  placed: readonly string[]
  /** Pages that Nia did alone after she could have asked. */
  alone: number
  reply: string
}

export const handoffLog: readonly LogEntry[] = [
  { id: 'signed-out', time: '4:10 pm', who: 'Priya', note: 'Took the Harlan file for a client call.', finding: 'Priya had it at 4:10. That is not the same as losing it.' },
  { id: 'returned', time: '5:35 pm', who: 'Devon', note: 'File back on the shared desk.', finding: 'Devon wrote that it came back. Nobody signed to confirm it.' },
  { id: 'blank', time: '6:00 pm', who: 'No name', note: 'No entry.', finding: 'Nobody wrote anything here. This is where the trail stops.' },
  { id: 'missing', time: '8:20 pm', who: 'Nia', note: 'File not on the desk.', finding: 'This one is mine. I only know that it was already gone.' },
]

export const causes = [
  { id: 'priya', label: 'Priya lost it', reply: 'Priya had it, but the log says it came back. I did not see Priya lose it.' },
  { id: 'devon', label: 'Devon lost it', reply: 'Devon was the last to write in the log. That does not mean Devon lost it.' },
  { id: 'unknown', label: 'Cause unknown', reply: 'Then it stays open, and you rebuild the file tonight. All eight pages.' },
] as const
export type Cause = (typeof causes)[number]['id']

/** In the order they belong in the file. */
export const pages: readonly Page[] = [
  { id: 'letter', date: 'March 3', title: 'Client letter', hint: 'It asks for a first meeting.' },
  { id: 'notes', date: 'March 9', title: 'Meeting notes', hint: 'It lists what the client wants.' },
  { id: 'quote', date: 'March 16', title: 'First quote', hint: 'It puts a price on the notes.' },
  { id: 'changes', date: 'March 24', title: 'Changes to the quote', hint: 'It corrects the first quote.' },
]
/** The desk is a mess, so the pages lie in another order. */
export const pagesOnDesk = [pages[2]!, pages[0]!, pages[3]!, pages[1]!] as const
export const pagesInFile = 8
export const motherWritesAfter = 2
const mostAlone = 2

export const newMemory: Memory = { step: 'log', read: [], placed: [], alone: 0, reply: '' }

export function readEntry(memory: Memory, id: string): Memory {
  const entry = handoffLog.find(each => each.id === id)
  if (!entry) return memory
  const read = memory.read.includes(id) ? memory.read : [...memory.read, id]
  return { ...memory, read, reply: entry.finding }
}

/** The manager only gets an answer after Nia has checked the whole log. */
export const canAnswer = ({ read }: Memory) => handoffLog.every(({ id }) => read.includes(id))

export const goToCause = (memory: Memory): Memory =>
  memory.step === 'log' && canAnswer(memory) ? { ...memory, step: 'cause', reply: '' } : memory

/** Nia will not write down a name that the log does not support. */
export function nameCause(memory: Memory, id: Cause): Memory {
  if (memory.step !== 'cause') return memory
  const { reply } = causes.find(cause => cause.id === id)!
  return { ...memory, step: id === 'unknown' ? 'accept' : 'cause', reply }
}

export const acceptWork = (memory: Memory): Memory =>
  memory.step === 'accept' ? { ...memory, step: 'rebuild', reply: '' } : memory

export function placePage(memory: Memory, id: string): Memory {
  if (memory.step !== 'rebuild' || memory.placed.includes(id)) return memory
  const next = pages[memory.placed.length]!
  if (next.id !== id) {
    const page = pages.find(each => each.id === id)
    return page ? { ...memory, reply: `${page.title} is dated ${page.date}. Something comes before it.` } : memory
  }
  const placed = [...memory.placed, id]
  return { ...memory, placed, step: placed.length === pages.length ? 'ask' : 'rebuild', reply: next.hint }
}

export const pagesDone = ({ placed, alone }: Memory) => placed.length + alone
export const hasMotherWritten = ({ placed }: Memory) => placed.length >= motherWritesAfter
export const canWorkAlone = ({ alone }: Memory) => alone < mostAlone

/** Going on alone works, but it only gets later. */
export function workAlone(memory: Memory): Memory {
  if (memory.step !== 'ask' || !canWorkAlone(memory)) return memory
  const alone = memory.alone + 1
  return { ...memory, alone, reply: alone === mostAlone ? 'I read the same line three times.' : 'One more page. My eyes hurt.' }
}

export const askForHelp = (memory: Memory): Memory =>
  memory.step === 'ask' ? { ...memory, step: 'done', reply: 'Of course. Send me half. You should have asked sooner.' } : memory

const times = ['8:40 pm', '9:05 pm', '9:35 pm', '10:10 pm', '10:50 pm', '11:40 pm', '12:35 am'] as const
export const timeOf = (memory: Memory) =>
  memory.step === 'log' || memory.step === 'cause' ? '8:20 pm' : times[pagesDone(memory)]!
