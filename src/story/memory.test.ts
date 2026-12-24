import { expect, test } from 'bun:test'
import {
  acceptWork, askForHelp, canAnswer, canWorkAlone, goToCause, handoffLog, hasMotherWritten, nameCause, newMemory, pages,
  pagesDone, pagesOnDesk, placePage, readEntry, workAlone, type Memory,
} from './memory.ts'

const readAll = () => handoffLog.reduce((memory, { id }) => readEntry(memory, id), newMemory)
const rebuilding = () => acceptWork(nameCause(goToCause(readAll()), 'unknown'))
const placeAll = (memory: Memory) => pages.reduce((now, { id }) => placePage(now, id), memory)

test('the manager gets no answer before the whole log is read', () => {
  const partly = readEntry(newMemory, 'signed-out')
  expect(canAnswer(partly)).toBe(false)
  expect(goToCause(partly).step).toBe('log')
  expect(goToCause(readAll()).step).toBe('cause')
})

test('Nia refuses to write a name and only leaves the cause unknown', () => {
  const asked = goToCause(readAll())
  for (const cause of ['priya', 'devon'] as const) {
    const refused = nameCause(asked, cause)
    expect(refused.step).toBe('cause')
    expect(refused.reply).not.toBe('')
  }
  expect(nameCause(asked, 'unknown').step).toBe('accept')
})

test('pages only go back in order, and her mother writes during the work', () => {
  let memory = placePage(rebuilding(), pagesOnDesk[0].id)
  expect(memory.placed).toEqual([])
  expect(hasMotherWritten(memory)).toBe(false)
  memory = placePage(placePage(memory, 'letter'), 'notes')
  expect(memory.step).toBe('rebuild')
  expect(hasMotherWritten(memory)).toBe(true)
})

test('working alone runs out, and asking for help ends the memory', () => {
  let memory = placeAll(rebuilding())
  expect(memory.step).toBe('ask')
  expect(askForHelp(memory).step).toBe('done')
  while (canWorkAlone(memory)) memory = workAlone(memory)
  expect(pagesDone(memory)).toBe(6)
  expect(workAlone(memory)).toBe(memory)
  expect(askForHelp(memory).step).toBe('done')
})
