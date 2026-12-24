# Internship Simulator

A vertical slice of an offline, third-person horror game. Eight interns wake up in a sealed office. A round plays the ground floor or the whole building. The PA is cheerful, the rooms close one by one and fill with gas, and there are two return offers.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

It needs Node 24, pnpm 10 and, for the tests, Bun 1.4. The browser needs WebGL 2 or WebGPU.

- [AGENTS.md](AGENTS.md): how work is done here
- [docs/modules.md](docs/modules.md): the parts, who owns them and how they connect
- [docs/queue.md](docs/queue.md): what comes next
- [docs/repository-setup.md](docs/repository-setup.md): checks and branch rules
