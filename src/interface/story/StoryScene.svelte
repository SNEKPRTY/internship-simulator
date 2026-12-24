<script lang="ts">
  import type { Session } from '../session.svelte.ts'
  import MissingFile from './MissingFile.svelte'

  let { session }: { session: Session } = $props()
</script>

<MissingFile device={session.device} lessMotion={session.settings.lessMotion} onfinish={() => session.finishScene()} />
