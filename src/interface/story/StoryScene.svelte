<script lang="ts">
  import { handoffScene, missingFile, saturdayScene } from '../../story/missing-file.ts'
  import type { Session } from '../session.svelte.ts'
  import LiveScene from './LiveScene.svelte'
  import MissingFile from './MissingFile.svelte'
  import NightMemory from './NightMemory.svelte'

  let { session }: { session: Session } = $props()
</script>

{#if session.scene === missingFile}<MissingFile {session} />
{:else if session.scene === handoffScene || session.scene === saturdayScene}<NightMemory {session} />
{:else}<LiveScene {session} />{/if}
