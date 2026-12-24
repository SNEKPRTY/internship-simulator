// Fails a pull request that carries a wrong identity, a tool credit, a private name or a missing trailer.
//
// Adapted from Automata Framework's check of the same name. Plain Node 24 runs it, so it has no dependencies.
// Order matters: the inputs and the complete commit history are verified first. Only then is anything
// validated, and only then may the description be edited to remove a tool footer.
// Messages name the commit and the kind of problem. They never repeat the text that failed.
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

export const OWNER = {
  name: 'McThayDT',
  email: '107786093+mcthaydt@users.noreply.github.com',
  login: 'mcthaydt',
} as const

const CREDIT_LINE = `Requested by **${OWNER.name}**`

/** GitHub's commits endpoint lists at most this many commits for one pull request. */
const COMMIT_LIMIT = 250
const PAGE_SIZE = 100

/** SHA-256 of private names in lower case. The names themselves may not appear here. */
export const HIDDEN_NAMES: readonly string[] = [
  '201f6494b670573dedc4e2baeb0499db0f3b19fdc6bc9d4982ac8ee84c42dcb7',
  '8f714652fd5423e59a69279daff82a89eeacbd1b9154a237c4acd14f5d741151',
  'c2d990e3ac7c4fbe9bb2065bd0bfeeff4bd83bfab45a00b37c78d2d1e49cb12b',
]

export type Fetch = (url: string, init: RequestInit) => Promise<Response>
export type Environment = Readonly<Record<string, string | undefined>>

export interface Person {
  name: string
  email: string
  login: string | null
}

export interface Commit {
  sha: string
  parents: string[]
  author: Person
  committer: Person
  message: string
}

export interface PullRequest {
  commits: number
  title: string
  body: string
  head: string
  opener: string | null
}

/** An error whose message is safe to print. */
export class CheckError extends Error {}

// ---- Reading text through disguises ------------------------------------------------------------------------

const LOOKALIKES = new Map<string, string>()
for (const [plain, others] of Object.entries({
  a: 'аαɑᴀ', b: 'ьвβʙ', c: 'сϲᴄꮯ', d: 'ԁᴅđ', e: 'еεᴇҽ', g: 'ɡɢ', h: 'һнʜ', i: 'іιıɪ', j: 'јᴊ',
  k: 'кκᴋ', l: 'ӏʟłⅼ', m: 'мᴍ', n: 'пηɴո', o: 'оοᴏøօ', p: 'рρᴘ', r: 'гʀ', s: 'ѕꜱ', t: 'тτᴛ',
  u: 'υμᴜս', v: 'νᴠѵ', w: 'ԝωᴡ', x: 'хχ', y: 'уγʏ', z: 'ᴢ',
  ':': '꞉∶ː։׃', '-': '‐‑‒–—―−⁃', '/': '∕⁄', '.': '․',
}))
  for (const other of others) LOOKALIKES.set(other, plain)

const fromCodePoint = (code: number): string => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ')

/** Lower-case text with hidden characters, markup, accents, look-alikes and folded lines undone. */
export function fold(text: string): string {
  const visible = text
    .replace(/&#x([0-9a-f]{1,6});?/gi, (_, code: string) => fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d{1,7});?/g, (_, code: string) => fromCodePoint(Number(code)))
    .replace(/&(?:shy|zwj|zwnj|lrm|rlm);/gi, '')
    .replace(/&(?:nbsp|ensp|emsp|thinsp);/gi, ' ')
    .replace(/&colon;/gi, ':')
    .replace(/%([2-7][0-9a-f])/gi, (_, code: string) => fromCodePoint(Number.parseInt(code, 16)))
    .normalize('NFKD')
    .replace(/[\p{Cf}\p{M}\u115f\u1160\u3164\uffa0]/gu, '')
    .toLowerCase()
  return [...visible]
    .map((character) => LOOKALIKES.get(character) ?? character)
    .join('')
    .replace(/\r\n?|[\v\f\u0085\u2028\u2029]/g, '\n')
    .replace(/<\/?[a-z][a-z0-9]*(?:\s[^<>@]*)?>/g, '')
    .replace(/[*`~\\]/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n /g, ' ')
    .replace(/(?<![a-z0-9])[a-z](?:[ ._-][a-z](?![a-z0-9])){3,}/g, (spaced) => spaced.replace(/[ ._-]/g, ''))
}

/** A word that also matches with the usual digit and symbol swaps. */
const swaps: Readonly<Record<string, string>> = { a: '[a@4]', e: '[e3]', i: '[i1l|]', l: '[l1i|]', o: '[o0]' }
const word = (plain: string): string => plain.replace(/[aeilo]/g, (letter) => swaps[letter] ?? letter)

const NAMED_TOOLS = ['claude', 'anthropic', 'codex', 'openai', 'chatgpt', 'copilot', 'gemini'].map(word).join('|')
const TOOL = `(?<![a-z0-9])(?:(?:${NAMED_TOOLS}|cursor)(?:code|agent|bot|ai|cli)?)(?![a-z])`
// "Made with cursor keys" is about a game. "Made with Cursor" is a credit.
const CREDITED_TOOL = `(?<![a-z0-9])(?:(?:${NAMED_TOOLS})(?:code|bot|ai|cli)?(?![a-z])|cursor(?:agent| ?(?:ai|agent|ide|cli)(?![a-z])|[^a-z0-9 ]| *(?:\\n|$)))`
const MAKER = 'generated|created|made|written|built|authored|assisted|implemented|produced'

const CREDITS: readonly { readonly pattern: RegExp; readonly label: string }[] = [
  {
    pattern: new RegExp(`co[ _-]*author[a-z]*(?:[ _-]*by)?\\s*:\\s*[^\\n]*${TOOL}`),
    label: 'a co-author credit for a tool',
  },
  {
    pattern: new RegExp(`(?:${MAKER}|signed[ _-]*off|reviewed)[ _-]*(?:by|with)\\s*:\\s*[^\\n]*${CREDITED_TOOL}`),
    label: 'a trailer that credits a tool',
  },
  { pattern: new RegExp(`${TOOL}[ _-]*(?:code[ _-]*)?session(?:[ _-]*(?:id|url))?\\s*[:=]`), label: 'a tool session line' },
  {
    pattern: new RegExp(
      `(?:${MAKER})[ _-]+(?:by|with|using|via)(?: (?:the )?(?:help|assistance) (?:of|from))?[^a-z0-9]*${CREDITED_TOOL}`,
    ),
    label: 'a generated-with credit',
  },
]

const SESSION_LINK = /claude\s*\.\s*ai\s*\/|claude\.com\/(?:code|chat|project|share)\/|(?<![a-z0-9])session_[a-z0-9]{16,}/

const findCredit = (folded: string): string | null => CREDITS.find(({ pattern }) => pattern.test(folded))?.label ?? null

const hash = (text: string): string => createHash('sha256').update(text).digest('hex')

/** Whether any run of one to three words, joined by a space or by nothing, hashes to a private name. */
export function namesHidden(text: string, hashes: readonly string[] = HIDDEN_NAMES): boolean {
  return [text.toLowerCase(), fold(text)].some((version) => {
    const words = version.split(/[^\p{L}]+/u).filter(Boolean)
    return words.some((_, start) =>
      [1, 2, 3].some((size) => {
        const run = words.slice(start, start + size)
        return run.length === size && [run.join(' '), run.join('')].some((form) => hashes.includes(hash(form)))
      }),
    )
  })
}

// ---- The rules ---------------------------------------------------------------------------------------------

function isClaude({ name, email, login }: Person): boolean {
  const [foldedName, foldedEmail] = [fold(name), fold(email)]
  return (
    new RegExp(`^[^a-z0-9]*${word('claude')}(?:code|bot|ai)?(?![a-z])`).test(foldedName) ||
    /anthropic/.test(`${foldedName} ${foldedEmail}`) ||
    /(?:^|\+)claude(?:-code)?(?:\[bot\])?@users\.noreply\.github\.com$/.test(foldedEmail) ||
    /^claude(?:\[bot\])?$/.test(fold(login ?? ''))
  )
}

/** Another coding tool's own account. A person who shares one word with a tool is left alone. */
function isOtherTool({ name, email, login }: Person): boolean {
  const account = /^(?:codex|openai|chatgpt|copilot|gemini|cursor)(?:[ _-]*(?:code|agent|bot|ai|cli|swe))*(?:\[bot\])?$/
  return (
    [fold(name).trim(), fold(login ?? '').trim()].some((form) => account.test(form)) ||
    /@(?:[a-z0-9-]+\.)*(?:openai|cursor)\.com$/.test(fold(email).trim())
  )
}

/** Any trace of the owner. A whole name is compared, so a contributor who shares one word is left alone. */
function isOwner({ name, email, login }: Person, hashes: readonly string[]): boolean {
  const plain = fold(name).trim()
  return (
    email.trim().toLowerCase() === OWNER.email ||
    login?.toLowerCase() === OWNER.login ||
    plain === OWNER.login ||
    [name.trim().toLowerCase(), plain].some((form) =>
      [form, form.replace(/[^\p{L}]+/gu, '')].some((version) => hashes.includes(hash(version))),
    )
  )
}

const isExactOwner = ({ name, email }: Person): boolean => name === OWNER.name && email === OWNER.email

/** Whether the last paragraph has a `Checked:` line that says something. */
function hasCheckedTrailer(message: string): boolean {
  const paragraphs = message.trimEnd().split(/\r?\n[ \t]*\r?\n/)
  return paragraphs.length > 1 && /^Checked:[ \t]*[\p{L}\p{N}`]/mu.test(paragraphs.at(-1) ?? '')
}

/** One hidden comment a project tool puts at the top of a description. Its link is allowed there only. */
const withoutAttribution = (body: string): string =>
  body.replace(/^\s*<!-- claude-projects-attribution: (?:(?!-->)[^\r\n])* -->/, '')

/** Everything wrong with the pull request, one safe sentence each. */
export function findProblems(
  pull: Pick<PullRequest, 'title' | 'body' | 'opener'>,
  commits: readonly Commit[],
  hashes: readonly string[] = HIDDEN_NAMES,
): string[] {
  const problems: string[] = []
  const owner = `${OWNER.name} <${OWNER.email}>`

  for (const commit of commits) {
    const where = `commit ${commit.sha.slice(0, 7)}`
    const byOwner = isOwner(commit.author, hashes)
    for (const role of ['author', 'committer'] as const) {
      const person = commit[role]
      if (isClaude(person)) problems.push(`${where}: its ${role} is a Claude identity`)
      else if (isOtherTool(person)) problems.push(`${where}: its ${role} is a tool identity`)
      else if (!isExactOwner(person) && namesHidden(`${person.name}\n${person.email}`, hashes))
        problems.push(`${where}: its ${role} has a private name`)
      // The owner's own work needs the exact identity twice. A contributor's commit keeps its author and committer.
      else if ((byOwner || isOwner(person, hashes)) && !isExactOwner(person))
        problems.push(`${where}: its ${role} must be exactly ${owner}`)
    }
    const message = fold(commit.message)
    const credit = findCredit(message)
    if (credit) problems.push(`${where}: its message has ${credit}`)
    if (SESSION_LINK.test(message)) problems.push(`${where}: its message has a private session link`)
    if (namesHidden(commit.message, hashes)) problems.push(`${where}: its message has a private name`)
    if (byOwner && commit.parents.length < 2 && !hasCheckedTrailer(commit.message))
      problems.push(`${where}: its message needs a Checked: trailer in the last paragraph`)
  }

  const text = `${pull.title}\n${pull.body}`
  const credit = findCredit(fold(text))
  if (credit) problems.push(`the pull request: its title or description has ${credit}`)
  if (SESSION_LINK.test(fold(`${pull.title}\n${withoutAttribution(pull.body)}`)))
    problems.push('the pull request: its title or description has a private session link')
  if (namesHidden(text, hashes)) problems.push('the pull request: its title or description has a private name')
  if (pull.opener?.toLowerCase() === OWNER.login && pull.body.trimEnd().split(/\r?\n/).at(-1) !== CREDIT_LINE)
    problems.push(`the pull request: its description must end with ${CREDIT_LINE}`)
  return problems
}

/** Removes only the exact footers the tools append, and only from the very end. */
export function stripToolFooters(body: string): string {
  const lines = body.trimEnd().split(/\r?\n/)
  const dropBlank = () => {
    while (lines.length > 0 && lines.at(-1)?.trim() === '') lines.pop()
  }
  let stripped = false
  for (;;) {
    if (/^_Generated (?:by|with) \[Claude Code\]\([^)\s]*\)_$/.test(lines.at(-1) ?? '')) {
      lines.pop()
      if (/^---[ \t]*$/.test(lines.at(-1) ?? '')) lines.pop()
    } else {
      let end = lines.length - 1
      if (/^https:\/\/claude\.ai\/code\/session_[A-Za-z0-9]+$/.test(lines[end] ?? '')) {
        end--
        while (lines[end]?.trim() === '') end--
      }
      if (lines[end] !== '🤖 Generated with [Claude Code](https://claude.com/claude-code)') break
      lines.length = end
    }
    stripped = true
    dropBlank()
  }
  return stripped ? lines.join('\n') : body
}

// ---- Verifying the inputs and the history ------------------------------------------------------------------

const REQUIRED = {
  GITHUB_REPOSITORY: /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/,
  GH_TOKEN: /^[\x21-\x7e]+$/,
  PR_NUMBER: /^[1-9]\d{0,9}$/,
  HEAD_SHA: /^[0-9a-f]{40}$/,
} as const

/** Rejects missing, blank and malformed values. Nothing is trimmed into shape. */
export function readEnvironment(environment: Environment): Record<keyof typeof REQUIRED, string> {
  const entries = Object.entries(REQUIRED).map(([name, shape]) => {
    const value = environment[name]
    if (value === undefined || value.trim() === '') throw new CheckError(`${name} is missing or empty.`)
    if (!shape.test(value)) throw new CheckError(`${name} is malformed.`)
    return [name, value]
  })
  return Object.fromEntries(entries)
}

/** Fails unless the commits are the whole history: every one counted once, and all of them reached from the head. */
export function requireCompleteHistory(expected: number, head: string, commits: readonly Commit[]): void {
  const bySha = new Map(commits.map((commit) => [commit.sha, commit]))
  if (expected < 1 || commits.length !== expected || bySha.size !== expected)
    throw new CheckError('The commit history is incomplete: the unique commits do not match the pull request count.')
  if (!bySha.has(head)) throw new CheckError('The commit history is incomplete: it does not reach the head commit.')
  const reached = new Set([head])
  for (const sha of reached)
    for (const parent of bySha.get(sha)?.parents ?? []) if (bySha.has(parent)) reached.add(parent)
  if (reached.size !== expected)
    throw new CheckError('The commit history is incomplete: some commits do not connect to the head commit.')
}

// ---- GitHub ------------------------------------------------------------------------------------------------

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const malformed = (what: string) => new CheckError(`GitHub returned a malformed ${what}.`)

function readLogin(user: unknown): string | null {
  return isObject(user) && typeof user.login === 'string' ? user.login : null
}

function readPerson(raw: unknown, user: unknown): Person {
  if (!isObject(raw) || typeof raw.name !== 'string' || typeof raw.email !== 'string') throw malformed('commit')
  return { name: raw.name, email: raw.email, login: readLogin(user) }
}

function readSha(raw: unknown): string {
  if (!isObject(raw) || typeof raw.sha !== 'string' || !REQUIRED.HEAD_SHA.test(raw.sha)) throw malformed('commit id')
  return raw.sha
}

function readCommit(raw: unknown): Commit {
  if (!isObject(raw) || !isObject(raw.commit) || typeof raw.commit.message !== 'string' || !Array.isArray(raw.parents))
    throw malformed('commit')
  return {
    sha: readSha(raw),
    parents: raw.parents.map(readSha),
    author: readPerson(raw.commit.author, raw.author),
    committer: readPerson(raw.commit.committer, raw.committer),
    message: raw.commit.message,
  }
}

function readPull(raw: unknown): PullRequest {
  if (
    !isObject(raw) ||
    !Number.isSafeInteger(raw.commits) ||
    typeof raw.title !== 'string' ||
    (raw.body !== null && typeof raw.body !== 'string')
  )
    throw malformed('pull request')
  return {
    commits: Number(raw.commits),
    title: raw.title,
    body: raw.body ?? '',
    head: readSha(raw.head),
    opener: readLogin(raw.user),
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    throw malformed('answer')
  }
}

/** Runs the whole check and returns what is wrong. Throws when the inputs or the history cannot be trusted. */
export async function check(
  environment: Environment,
  request: Fetch,
  hashes: readonly string[] = HIDDEN_NAMES,
): Promise<string[]> {
  const { GITHUB_REPOSITORY: repository, GH_TOKEN: token, PR_NUMBER: number, HEAD_SHA: head } =
    readEnvironment(environment)
  const address = `https://api.github.com/repos/${repository}/pulls/${number}`

  const call = async (url: string, init: RequestInit = {}): Promise<Response> => {
    try {
      return await request(url, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(30_000),
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
        },
      })
    } catch {
      throw new CheckError('GitHub could not be reached.')
    }
  }
  const get = async (url: string): Promise<unknown> => {
    const response = await call(url)
    if (!response.ok) throw new CheckError(`GitHub answered ${response.status}.`)
    return readJson(response)
  }
  const getPull = async (): Promise<PullRequest> => {
    const pull = readPull(await get(address))
    if (pull.head !== head) throw new CheckError('The head commit changed. The run for the new head decides.')
    return pull
  }

  const before = await getPull()
  if (before.commits > COMMIT_LIMIT)
    throw new CheckError(`GitHub lists at most ${COMMIT_LIMIT} commits. Split this pull request.`)
  // One place more than the count, so an extra commit would show.
  const pages = await Promise.all(
    Array.from({ length: Math.ceil((before.commits + 1) / PAGE_SIZE) }, (_, index) =>
      get(`${address}/commits?per_page=${PAGE_SIZE}&page=${index + 1}`),
    ),
  )
  const commits = pages.flatMap((page) => {
    if (!Array.isArray(page)) throw malformed('commit list')
    return page.map(readCommit)
  })
  // Read again, so a push during the listing cannot pass, and the newest description is the one checked.
  const pull = await getPull()
  if (pull.commits !== before.commits) throw new CheckError('The commit count changed during the check.')
  requireCompleteHistory(pull.commits, head, commits)

  const stripped = stripToolFooters(pull.body)
  if (stripped !== pull.body) {
    const response = await call(address, { method: 'PATCH', body: JSON.stringify({ body: stripped }) })
    // A fork's token cannot edit. The footer then stays and fails below.
    if (response.ok) pull.body = readPull(await readJson(response)).body
  }
  return findProblems(pull, commits, hashes)
}

export async function main(environment: Environment, request: Fetch): Promise<number> {
  try {
    const problems = await check(environment, request)
    if (problems.length === 0) {
      console.log('The commit history and the pull request text pass.')
      return 0
    }
    console.error(['This pull request cannot merge yet:', ...problems.map((problem) => `  - ${problem}`)].join('\n'))
    console.error(
      'Fix the text by editing the pull request. Fix a commit by reapplying the change on a fresh branch and opening ' +
        'a replacement pull request. Keep other contributors’ authorship.',
    )
  } catch (error) {
    console.error(error instanceof CheckError ? error.message : 'The check failed unexpectedly.')
  }
  return 1
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main(process.env, fetch)
