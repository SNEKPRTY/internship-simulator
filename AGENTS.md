# Internship Simulator

Purpose: A proof-of-concept vertical slice of an offline, third-person horror game. Four interns, a sealed ground floor and two return offers.

Stack: TypeScript, Three.js (`WebGPURenderer` with a WebGL 2 fallback), Svelte 5, nanostores, mitt, zod, Vite, Bun tests, Playwright. Node 24 and pnpm 10. It stands alone and uses no Automata packages. Automata Framework will recreate it later, so it uses the same tools and methods.

## Local verification

- Install with `pnpm install --frozen-lockfile`.
- Lint with `pnpm lint`.
- Check types with `pnpm typecheck`.
- Test with `pnpm test`.
- Build with `pnpm build`.
- Run the browser suite with `pnpm test:browser`. Set `PLAYWRIGHT_CHROME` to use a browser that is already installed.

Read [docs/modules.md](docs/modules.md) before changing code. It says who owns each folder and how the parts connect.

## Routing

Use global pstack (poteto-mode) for multi-file changes, shared signatures, design or architecture decisions, unknown-cause bugs and performance work. Handle trivial edits directly and verify the result.

Global # Model preferences override pstack defaults.

- Neon orchestrates and reviews code independently.
- Astra implements code.
- Opus designs visuals and reviews all designs.
- Fable creates specs (asking design questions first) and designs new multi-screen flows.

## Never Block on the Human

Follow docs/queue.md in order and consult docs/owner-rules.md for decisions. Finish reversible work without waiting for routine confirmation.

- Ask design questions before writing specs, get approval for new product direction and show mockups at real device sizes before building new screens.
- Ask before adding dependencies, changing workflows or protections, spending money or changing accounts.
- Get explicit approval for releases, tags and production deploys.
- At a real dead end, report the evidence and the smallest decision needed. Continue independent work.

## Implementation

- Group by feature. Keep components, services and utilities inside their feature instead of top-level components/, services/ or utils/.
- Inject clocks and random seeds so failures can be replayed.
- Test observable behavior. Never weaken or skip tests to get a green build.

## Game development

- Build a playable vertical slice first. Check art direction and visual hierarchy against approved real-device mockups before expanding content.
- Support keyboard, gamepad and mouse or touch through menus and gameplay.
- Set a frame-time budget and measure it on real target hardware. Playwright emulation cannot establish device performance.
- Run heavy rendering and playtest suites on main, using private GPU runners when needed.

## Delivery

- Work on a branch and run fast checks locally before pushing.
- Require the fast PR gate and a separate fail-closed commit-authors check for identity and privacy.
- Link a playable preview of the current PR head. Put private previews behind Cloudflare Access.
- Follow REVIEW.md. Merge reviewed green PRs directly with a merge commit (`--merge`). Never use `--admin` or force-push.
- Run heavy browser, game and integration suites once on main after merge. Investigate failures immediately.

## Identity and privacy

- Use `McThayDT <107786093+mcthaydt@users.noreply.github.com>` for both author and committer on owner work. Preserve other contributors’ identities.
- Include a truthful Checked: trailer and omit tool credits.
- Keep private names, credentials and session links out of public repos, logs, commits and PRs.
- End owner PR descriptions with Requested by **McThayDT**

## Learning

- Apply principle-encode-lessons-in-structure to repeated mistakes with a regression test, lint or check script, or a short REVIEW.md rule.
- Run a short reflect pass at each milestone and update the playbook or docs with durable lessons.
