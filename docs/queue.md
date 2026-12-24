# Active roadmap

Keep the first ready outcome at the top. Give each item a visible result and a way to verify it.

1. Finish the ground floor. The combined game reaches `main` with `gate`, `commit-authors` and the browser suite green.
2. Play it until nothing serious is left. Critics play each build, owners fix what they find, and the scores and open faults are recorded.
3. Add the weapons and the four other interns, each reviewed and played on its own branch first.
4. Add the other two floors, the stairs and the longer lockout, on a branch that keeps the ground floor playable.
5. Measure frame time and play the slice on real devices, WebGPU included.
6. Decide on Rapier with the owner. The rules use their own flat collision today, because rounds must replay exactly from a seed and nothing in the slice falls, stacks or flies. Move to Rapier if the game needs any of these.
7. Publish a preview behind Cloudflare Access, if the owner wants one later.
8. Rehearse rollback and collect evidence for the release decision.

Link completed work to its pull request and remove it from the active list. If blocked, record the dependency and take the next independent item.
