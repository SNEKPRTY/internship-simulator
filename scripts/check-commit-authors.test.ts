import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { describe, expect, spyOn, test } from 'bun:test'
import {
  check,
  type Commit,
  type Environment,
  findProblems,
  main,
  namesHidden,
  OWNER,
  type Person,
  readEnvironment,
  requireCompleteHistory,
  stripToolFooters,
} from './check-commit-authors.ts'

// A made-up private name, kept the way the real ones are.
const HASHES = [createHash('sha256').update('thequietheron').digest('hex')]

const id = (index: number): string => index.toString(16).padStart(40, '0')
const owner: Person = { ...OWNER }
const claude: Person = { name: 'Claude', email: 'noreply@anthropic.com', login: null }
const sam: Person = { name: 'Sam Rivers', email: 'sam@example.com', login: 'samr' }
const github: Person = { name: 'GitHub', email: 'noreply@github.com', login: 'web-flow' }

const MESSAGE = 'Add the lobby\n\nChecked: pnpm test'
const BODY = 'What it does.\n\nRequested by **McThayDT**'
const GENERATED = '🤖 Generated with [Claude Code](https://claude.com/claude-code)'
const SESSION = 'https://claude.ai/code/session_01AbCdEfGhIjKlMnOpQrStUv'

const commit = (index: number, extra: Partial<Commit> = {}): Commit => ({
  sha: id(index),
  parents: [id(index - 1)],
  author: owner,
  committer: owner,
  message: MESSAGE,
  ...extra,
})
/** A straight line of commits. Its first parent is on the base branch. */
const line = (count: number): Commit[] => Array.from({ length: count }, (_, index) => commit(index + 1001))

const inMessage = (message: string) =>
  findProblems({ title: 'A change', body: BODY, opener: OWNER.login }, [commit(9, { message })], HASHES)
const inBody = (body: string) => findProblems({ title: 'A change', body, opener: 'samr' }, [commit(9)], HASHES)
const by = (author: Person, committer = author, extra: Partial<Commit> = {}) =>
  findProblems({ title: 'A', body: BODY, opener: OWNER.login }, [commit(9, { author, committer, ...extra })], HASHES)
const merge = (message: string) =>
  findProblems({ title: 'A', body: BODY, opener: OWNER.login }, [commit(9, { message, parents: [id(1), id(2)] })])
const last = (body: string, opener: string) => findProblems({ title: 'A', body, opener }, [commit(9)], HASHES)

interface Setup {
  commits?: Commit[]
  count?: number
  body?: string | null
  opener?: string
  /** The head each read of the pull request reports. The last one repeats. */
  heads?: string[]
  /** Replaces the commit pages. */
  pages?: unknown[]
  editStatus?: number
  respond?: (url: string, method: string) => Response | undefined
}

/** A made-up GitHub that records every call. */
function world(setup: Setup = {}) {
  const commits = setup.commits ?? line(2)
  const head = commits.at(-1)?.sha ?? id(1)
  const calls: string[] = []
  const edits: string[] = []
  let reads = 0
  let body = setup.body === undefined ? BODY : setup.body
  const pull = (sha: string) => ({
    commits: setup.count ?? commits.length,
    title: 'A change',
    body,
    head: { sha },
    user: { login: setup.opener ?? OWNER.login },
  })
  const raw = commits.map(({ sha, parents, author, committer, message }) => ({
    sha,
    parents: parents.map((parent) => ({ sha: parent })),
    commit: { author, committer, message },
    author: author.login === null ? null : { login: author.login },
    committer: committer.login === null ? null : { login: committer.login },
  }))
  const request = async (url: string, init: RequestInit): Promise<Response> => {
    const method = init.method ?? 'GET'
    calls.push(`${method} ${url}`)
    const special = setup.respond?.(url, method)
    if (special) return special
    if (method === 'PATCH') {
      if (setup.editStatus) return Response.json({}, { status: setup.editStatus })
      body = JSON.parse(String(init.body)).body
      edits.push(String(body))
      return Response.json(pull(head))
    }
    const page = Number(new URL(url).searchParams.get('page'))
    if (page > 0) return Response.json(setup.pages ? (setup.pages[page - 1] ?? []) : raw.slice((page - 1) * 100, page * 100))
    const heads = setup.heads ?? [head]
    return Response.json(pull(heads[Math.min(reads++, heads.length - 1)] ?? head))
  }
  const environment: Environment = {
    GITHUB_REPOSITORY: 'SNEKPRTY/internship-simulator',
    GH_TOKEN: 'made-up-token',
    PR_NUMBER: '7',
    HEAD_SHA: head,
  }
  return { request, environment, calls, edits, raw, run: () => check(environment, request, HASHES) }
}

describe('inputs', () => {
  const { environment } = world()
  const bad: Record<string, string[]> = {
    GITHUB_REPOSITORY: ['internship-simulator', 'a/b/c', 'a/..', 'a/b?x', ' a/b', 'a/b\n'],
    GH_TOKEN: ['two words', 'token\n'],
    PR_NUMBER: ['0', '07', '-1', '1.5', '1e3', '7/files', ' 7', '7\n'],
    HEAD_SHA: ['abc', 'g'.repeat(40), 'A'.repeat(40), `${id(1)}\n`],
  }
  for (const [name, values] of Object.entries(bad)) {
    test.each([undefined, '', ' ', '\t\n', ...values])(`${name} cannot be %j`, async (value) => {
      const changed = { ...environment, [name]: value }
      expect(() => readEnvironment(changed)).toThrow(name)
      const { request, calls } = world()
      await expect(check(changed, request)).rejects.toThrow(name)
      expect(calls).toEqual([])
    })
  }

  test('good values pass', () => {
    expect(readEnvironment(environment)).toEqual({ ...environment } as ReturnType<typeof readEnvironment>)
  })
})

describe('history', () => {
  test.each([1, 99, 100, 101, 200, 250])('%i commits are all read', async (count) => {
    expect(await world({ commits: line(count) }).run()).toEqual([])
  })

  test('a problem on the last page is found', async () => {
    const commits = line(250)
    commits[249] = { ...commits[249]!, committer: claude }
    expect(await world({ commits }).run()).toHaveLength(1)
  })

  test('commits may arrive in any order and through merges', () => {
    const commits = [commit(5, { parents: [id(3), id(4)] }), commit(3, { parents: [id(1)] }), commit(4, { parents: [id(2)] })]
    expect(() => requireCompleteHistory(3, id(5), commits)).not.toThrow()
  })

  // Each has a footer that would be edited away if history were trusted too early.
  const body = `${BODY}\n\n${GENERATED}`
  const cases: Record<string, [Setup, RegExp]> = {
    'no commits': [{ commits: [], count: 0 }, /incomplete/],
    'an empty page': [{ pages: [[]] }, /incomplete/],
    'a missing commit': [{ count: 3 }, /do not match/],
    'an extra commit': [{ count: 1 }, /do not match/],
    'more than GitHub lists': [{ count: 251 }, /at most 250/],
    'the head changed before the run': [{ heads: [id(77)] }, /head commit changed/],
    'the head changed during the run': [{ heads: [id(1002), id(77)] }, /head commit changed/],
    'a page that is not a list': [{ pages: [{ message: 'no' }] }, /malformed commit list/],
    'a commit without parents listed': [{ pages: [[{ sha: id(1002), commit: { message: '' } }]] }, /malformed commit/],
  }
  test.each(Object.entries(cases))('%s fails without an edit', async (_, [setup, reason]) => {
    const { run, calls } = world({ body, ...setup })
    await expect(run()).rejects.toThrow(reason)
    await run().catch(() => {})
    expect(calls.filter((call) => call.startsWith('PATCH'))).toEqual([])
  })

  test('the same page served twice fails', async () => {
    const { raw } = world({ commits: line(150) })
    const twice = world({ body, commits: line(150), pages: [raw.slice(0, 100), raw.slice(0, 100)] })
    await expect(twice.run()).rejects.toThrow(/do not match/)
    // The raw count matches, the unique count does not.
    const half = raw.slice(0, 75)
    await expect(world({ commits: line(150), pages: [half, half] }).run()).rejects.toThrow(/do not match/)
  })

  test('the count matches but the head is missing', async () => {
    const { raw, environment } = world({ commits: line(3) })
    const { request, calls } = world({ body, commits: line(3), count: 2, pages: [raw.slice(0, 2)] })
    await expect(check(environment, request)).rejects.toThrow(/does not reach the head/)
    expect(calls.join()).not.toContain('PATCH')
  })

  test('the count matches but a commit in the middle is from elsewhere', () => {
    expect(() => requireCompleteHistory(2, id(5), [commit(5), commit(2)])).toThrow(/do not connect/)
  })

  test('the count changed during the check', async () => {
    let reads = 0
    const { run } = world({
      respond: (url) =>
        url.includes('commits')
          ? undefined
          : Response.json({ commits: 2 + reads++, title: '', body: '', head: { sha: id(1002) }, user: null }),
    })
    await expect(run()).rejects.toThrow(/count changed/)
  })
})

describe('GitHub errors', () => {
  test.each([401, 403, 404, 429, 500])('%i on the pull request fails closed', async (status) => {
    await expect(world({ respond: () => new Response('secret detail', { status }) }).run()).rejects.toThrow(
      `GitHub answered ${status}.`,
    )
  })

  test('an error on the second page fails closed', async () => {
    const { run } = world({
      commits: line(150),
      respond: (url) => (url.endsWith('&page=2') ? new Response('', { status: 502 }) : undefined),
    })
    await expect(run()).rejects.toThrow('502')
  })

  test('an answer that is not JSON, or not a pull request, fails closed', async () => {
    await expect(world({ respond: () => new Response('<html>') }).run()).rejects.toThrow('malformed')
    await expect(world({ respond: () => Response.json({ commits: '2' }) }).run()).rejects.toThrow('malformed')
  })

  test('a lost connection never prints its details', async () => {
    const { environment } = world()
    const print = spyOn(console, 'error').mockImplementation(() => {})
    const code = await main(environment, () => Promise.reject(new Error('made-up-token')))
    const printed = print.mock.calls.flat().join('\n')
    print.mockRestore()
    expect(code).toBe(1)
    expect(printed).toBe('GitHub could not be reached.')
  })
})

describe('identities', () => {
  test('the exact owner passes', () => expect(by(owner)).toEqual([]))

  test('a contributor keeps their identity and needs no trailer', () => {
    expect(by(sam, sam, { message: 'Fix it' })).toEqual([])
    expect(by(sam, github, { message: 'Fix it' })).toEqual([])
    expect(by(sam, owner, { message: 'Fix it' })).toEqual([])
    expect(by({ ...sam, name: 'Claudette Moss' })).toEqual([])
  })

  test.each<[string, Person]>([
    ['login', { ...sam, login: 'McThayDT' }],
    ['email', { ...owner, name: 'mcthaydt', login: null }],
    ['name', { ...sam, name: 'McThayDT' }],
    ['disguised name', { ...sam, name: 'M\u0441Thay\u200bDT' }],
    ['private name', { ...sam, name: 'The Quiet Heron' }],
  ])('the owner known by %s needs the exact identity', (_, person) => {
    expect(by(person)).toHaveLength(2)
  })

  test('owner work committed by someone else fails', () => {
    expect(by(owner, sam)).toHaveLength(1)
    expect(by(owner, github)).toHaveLength(1)
  })

  test.each<[string, Person]>([
    ['name and email', claude],
    ['email', { ...sam, email: 'someone@Anthropic.com' }],
    ['look-alike letters', { ...sam, name: '\u0421l\u0430ude' }],
    ['a zero-width space', { ...sam, name: 'Cl\u200baude' }],
    ['a longer name', { ...sam, name: 'claude-code[bot]' }],
    ['a login', { ...sam, login: 'claude[bot]' }],
    ['a GitHub email', { ...sam, email: '1+claude[bot]@users.noreply.github.com' }],
  ])('a Claude identity known by %s fails as author and committer', (_, person) => {
    expect(by(person)).toHaveLength(2)
    expect(by(sam, person)).toEqual(['commit 0000000: its committer is a Claude identity'])
  })
})

describe('other identities', () => {
  test.each<[string, Person]>([
    ['Codex', { ...sam, name: 'Codex', email: 'codex@openai.com' }],
    ['the Copilot bot', { ...sam, name: 'copilot-swe-agent[bot]' }],
    ['Cursor', { ...sam, name: 'Cursor Agent', email: 'cursoragent@cursor.com' }],
  ])('%s fails as author and committer', (_, person) => expect(by(person)).toHaveLength(2))

  test.each(['the.quiet.heron@example.com', 'thequietheron@example.com'])('a private name in %s fails', (email) => {
    expect(by({ ...sam, name: 'root', email })).toHaveLength(2)
  })

  test('a person who shares one word with a tool passes', () => {
    expect(by({ ...sam, name: 'Gemini Ortiz' })).toEqual([])
  })
})

describe('Checked trailer', () => {
  test.each(['Add it', 'Add it\n\nChecked:', 'Checked: x', 'Add it\n\nChecked: pnpm test\n\nMore words.'])(
    '%j fails',
    (message) => expect(inMessage(message)).toEqual([expect.stringContaining('Checked:')]),
  )

  test('it may sit among other trailers', () => {
    expect(inMessage('Add it\n\nWhy.\n\nChecked: pnpm test\nCo-Authored-By: Sam Rivers <sam@example.com>')).toEqual([])
  })

  test('an owner merge commit needs none, but its message is still checked', () => {
    expect(merge('Merge main')).toEqual([])
    expect(merge('Merge main\n\nCo-Authored-By: Claude <noreply@anthropic.com>')).toHaveLength(1)
  })
})

describe('hidden credits', () => {
  const credits = [
    'Co-Authored-By: Claude <noreply@anthropic.com>',
    'co-authored-by: Codex <x@example.com>',
    'CO-AUTHORED-BY: GitHub Copilot <x@example.com>',
    'Co-authored-by: Cursor <cursoragent@cursor.com>',
    'Co-authored-by: Gemini <x@example.com>',
    'Co-authored-by: Someone <noreply@openai.com>',
    'Co-Authored-By : Claude',
    'Co-Authored-By:Claude',
    'Co-Authored-By:\n  Claude <x@example.com>',
    'Co-Authored-By:\nClaude <x@example.com>',
    'Co-Authored-By: Sam <sam@example.com>\r\nCo-Authored-By: Claude',
    'Co-Authored-By: Sam\u2028Co-Authored-By: Claude',
    '\u00a0\tCo-Authored-By:\u00a0Claude',
    '> - Co-Authored-By: Claude',
    'Thanks. Co-Authored-By: Claude',
    'Co\u200b-Authored-By: Cl\u200daude',
    'Co-Authored-By: Cl\u00adaude',
    'Co\u2010Authored\u2011By\uff1a Claude',
    '\u0421\u043e-\u0410uthored-B\u0443: \u0421l\u0430ud\u0435',
    'Co-Authored-By: \uff23\uff4c\uff41\uff55\uff44\uff45',
    'Co-Authored-By: 𝐂𝐥𝐚𝐮𝐝𝐞',
    'Co-Authored-By: Cláude',
    'Co-Authored-By: C1aude',
    'Co-Authored-By: C l a u d e',
    'Co-Authored-By: C.o.d.e.x',
    'Co-Authored-By: ClaudeCode',
    'Co-Authored-By: **Cl**aude',
    '<sub>Co-Authored-By: Cl<b>au</b>de</sub>',
    '<!-- Co-Authored-By: Claude -->',
    'Co&#45;Authored&#x2d;By&colon; Cl&shy;aude',
    'Co-Author: Claude',
    'Assisted-by: Copilot',
    'Signed-off-by: Claude <x@example.com>',
    'Claude-Session: abc',
    'claude session : abc',
    'Codex-Session-Id: abc',
    'Generated with Claude Code',
    GENERATED,
    '_Generated by [Claude Code](https://example.com)_',
    'Generated with\nClaude',
    'Generated with the help of Gemini',
    'Written by Codex',
    'Made with [Cursor](https://cursor.com)',
    'Made with Cursor',
    'Co-authored with Copilot',
    SESSION,
    'See HTTPS://CLAUDE.AI/chat/abc',
    'claude\u200b.ai/code/project/abc',
    'claude%2Eai%2Fcode%2Fproject',
    'session_01AbCdEfGhIjKlMnOpQrStUv',
  ]

  test.each(credits)('%j fails in the middle of a message and in a description', (credit) => {
    const message = inMessage(`Add it\n\n${credit}\n\nMore words.\n\nChecked: pnpm test`)
    expect(message.length).toBeGreaterThan(0)
    const body = inBody(`Before.\n\n${credit}\n\nAfter.`)
    expect(body.length).toBeGreaterThan(0)
    expect([...message, ...body].join()).not.toContain(credit)
  })

  test('a title fails too', () => {
    const pull = { title: 'Lobby, generated with Claude Code', body: BODY, opener: OWNER.login }
    expect(findProblems(pull, [commit(9)])).toHaveLength(1)
  })

  test.each([
    'Co-Authored-By: Sam Rivers <sam@example.com>',
    'Co-Authored-By: Claudette Moss <moss@example.com>\nMove the cursor.',
    'Menus are made with cursor keys in mind.',
    'Draw the path generated by cursor movement.',
    'Keep the session: it holds the round.',
    'Add CLAUDE.md, which points to AGENTS.md.',
    'Добавить лобби',
  ])('%j passes', (text) => {
    expect(inMessage(`Add it\n\n${text}\n\nChecked: pnpm test`)).toEqual([])
    expect(inBody(text)).toEqual([])
  })

  test('the attribution comment is allowed at the top only', () => {
    const comment = `<!-- claude-projects-attribution: {"thread":"https://claude.ai/code/project/chan_1"} -->`
    expect(inBody(`${comment}\n${BODY}`)).toEqual([])
    expect(inBody(`Words.\n${comment}\n${BODY}`)).toHaveLength(1)
    expect(inBody(`${comment}\n${comment}\n${BODY}`)).toHaveLength(1)
    expect(inBody(`${comment}\n[thread](https://claude.ai/code/project/chan_1)\n${BODY}`)).toHaveLength(1)
    expect(inBody(`<!-- claude-projects-attribution: Co-Authored-By: Claude -->\n${BODY}`)).toHaveLength(1)
  })
})

describe('private names', () => {
  test.each(['The Quiet Heron', 'the-quiet-heron', 'TheQuietHeron', 'The Qui\u200bet H\u0435ron'])('%j is caught', (name) => {
    expect(namesHidden(`Ask ${name} today`, HASHES)).toBe(true)
    const problems = [...inMessage(`Ask ${name}\n\nChecked: x`), ...inBody(`Ask ${name}`)]
    expect(problems).toHaveLength(2)
    expect(problems.join()).not.toContain(name)
  })

  test('the public name and other words pass', () => {
    expect(namesHidden('McThayDT saw a quiet heron')).toBe(false)
    expect(namesHidden('A quiet heron', HASHES)).toBe(false)
  })
})

describe('description', () => {
  test.each(['', 'Words.', `${BODY}\n\nMore.`, 'Requested by McThayDT', 'Words. Requested by **McThayDT**'])(
    'the owner cannot end with %j',
    (body) => expect(last(body, OWNER.login)).toEqual([expect.stringContaining('must end with')]),
  )

  test('blank lines at the end and Windows line ends are fine', () => {
    expect(last(`${BODY}\r\n\r\n`.replaceAll('\n', '\r\n'), 'McThayDT')).toEqual([])
  })

  test('a contributor needs no last line', () => expect(last('Words.', 'samr')).toEqual([]))
})

describe('tool footers', () => {
  const footers = [
    GENERATED,
    `${GENERATED}\n\n${SESSION}`,
    `${GENERATED}\n${SESSION}\n\n`,
    `---\n_Generated by [Claude Code](${SESSION})_`,
    '_Generated with [Claude Code](https://claude.com/claude-code)_',
    `${GENERATED}\n\n${SESSION}\n\n---\n_Generated by [Claude Code](${SESSION})_`,
  ]
  test.each(footers)('%j comes off the end', async (footer) => {
    expect(stripToolFooters(`${BODY}\n\n${footer}`)).toBe(BODY)
    expect(stripToolFooters(`${BODY}\n\n${footer}`.replaceAll('\n', '\r\n'))).toBe(BODY)
    const { run, edits, calls } = world({ body: `${BODY}\n\n${footer}` })
    expect(await run()).toEqual([])
    expect(edits).toEqual([BODY])
    // The edit comes last, after both reads and every page.
    expect(calls.findIndex((call) => call.startsWith('PATCH'))).toBe(calls.length - 1)
  })

  test.each([
    `${GENERATED}\n\nMore words.`,
    `${BODY}\n\n${SESSION}`,
    `${BODY}\n\n${GENERATED} and more`,
    `${BODY}\n\nGenerated with [Claude Code](https://claude.com/claude-code)`,
    `${BODY}\n\n${GENERATED}\n\nhttps://claude.ai/code/project/abc`,
  ])('%j stays and fails', async (body) => {
    expect(stripToolFooters(body)).toBe(body)
    const { run, edits } = world({ body })
    expect((await run()).length).toBeGreaterThan(0)
    expect(edits).toEqual([])
  })

  test('a footer that hides a credit above it still fails', async () => {
    const { run } = world({ body: `Co-Authored-By: Claude\n\n${BODY}\n\n${GENERATED}` })
    expect(await run()).toHaveLength(1)
  })

  test.each([403, 404])('a fork whose edit is refused with %i fails on the footer', async (editStatus) => {
    const { run, edits } = world({ body: `Words.\n\n${GENERATED}`, opener: 'samr', editStatus })
    expect(await run()).toEqual([expect.stringContaining('generated-with credit')])
    expect(edits).toEqual([])
  })

  test('a clean description is never edited', async () => {
    const { run, calls } = world()
    expect(await run()).toEqual([])
    expect(calls.join()).not.toContain('PATCH')
  })

  test('an empty description from a contributor passes', async () => {
    expect(await world({ body: null, opener: 'samr' }).run()).toEqual([])
  })

  test('a huge blank description finishes quickly', () => {
    const start = performance.now()
    inBody(`${'\n '.repeat(32_000)}x`)
    inBody('a '.repeat(32_000))
    inBody('co-author'.repeat(7000))
    inBody('claude '.repeat(9000))
    expect(performance.now() - start).toBeLessThan(5000)
  })
})

test('plain Node runs the file and fails on empty inputs', () => {
  const script = fileURLToPath(new URL('check-commit-authors.ts', import.meta.url))
  const run = spawnSync('node', ['--experimental-strip-types', '--no-warnings', script], {
    env: { PATH: process.env.PATH },
    encoding: 'utf8',
  })
  expect(run.status).toBe(1)
  expect(run.stderr.trim()).toBe('GITHUB_REPOSITORY is missing or empty.')
})
