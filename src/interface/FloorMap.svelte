<script lang="ts">
  import type { RoomId } from '../office/office.ts'
  import { floorOf, routeOn } from './floor-plan.ts'
  import type { Hud } from './hud.ts'

  // X runs right and Z runs down, so the plan turns the same way as the player.
  let { hud, yaw, large = false, floor = floorOf(hud.player.position) }: { hud: Hud; yaw: number; large?: boolean; floor?: ReturnType<typeof floorOf> } = $props()
  const isHere = $derived(floorOf(hud.player.position) === floor)
  const key = $derived(`${large}-${floor.aside}`)
  /** How wide the plan is on the screen. Its words never get smaller than 11 pixels. */
  let across = $state(0)
  const size = $derived(Math.max(0.95, across ? 11 * (floor.width + 0.8) / across : 0))
  const shapes = $derived(floor.rooms.map(({ id, bounds: { minX, minZ, maxX, maxZ } }) => ({ id, x: minX, y: minZ, width: maxX - minX, height: maxZ - minZ })))
  // A room that this round does not use stays shut from the start.
  const stateOf = (id: RoomId) => hud.rooms.find(room => room.id === id) ?? { state: 'sealed' as const, name: '', isNext: false }
  const words = { open: 'Open', closing: 'Closing', sealed: 'Closed' }
  const path = $derived(routeOn(floor, hud.player.position, hud.route))
  const pocket = $derived(hud.pocket && floorOf(hud.pocket.centre) === floor ? hud.pocket : undefined)
  /** Archivo's bold letters are this wide on average, beside their height. */
  const letter = 0.57
  /** A room's name in as few lines as fit across it, and in smaller letters when one word alone is too long. */
  function fit(name: string, width: number) {
    const longest = Math.max(...name.split(' ').map(word => word.length))
    const type = Math.min(size, (width - 1.2) / (longest * letter))
    const lines: string[] = []
    for (const word of name.split(' ')) {
      const longer = `${lines.at(-1)} ${word}`
      if (lines.length && longer.length * letter * type <= width - 1.2) lines[lines.length - 1] = longer
      else lines.push(word)
    }
    return { type, lines }
  }
  const label = $derived(hud.rooms.filter(({ id }) => shapes.some(shape => shape.id === id)).map(room => `${room.name}: ${words[room.state]}${room.isNext ? ', go here' : ''}`).join('. '))
</script>

<div bind:clientWidth={across}><svg class:large viewBox="-0.4 -0.4 {floor.width + 0.8} {floor.height + 0.8}" role="img" aria-label="{floor.name} plan{large && isHere ? ', where you are' : ''}. {label}.">
  <defs>
    <pattern id="closed-{key}" width="1.2" height="1.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="1.2" height="1.2" class="closed-ground" /><rect width="0.45" height="1.2" class="closed-stripe" />
    </pattern>
    <clipPath id="open-{key}">
      {#each shapes.filter(shape => stateOf(shape.id).state !== 'sealed') as { id, x, y, width, height } (id)}<rect {x} {y} {width} {height} />{/each}
    </clipPath>
  </defs>
  {#each shapes as { id, x, y, width, height } (id)}
    <rect
      {x} {y} {width} {height} class="room {stateOf(id).state}" class:next={stateOf(id).isNext}
      style:fill={stateOf(id).state === 'sealed' ? `url(#closed-${key})` : undefined}
    />
  {/each}
  {#if large}
    {#each floor.solids as { id, bounds } (id)}
      <rect class="solid" x={bounds.minX} y={bounds.minZ} width={bounds.maxX - bounds.minX} height={bounds.maxZ - bounds.minZ} />
    {/each}
  {/if}
  {#each floor.doors as { a, b, between } (between.join())}
    {@const isShut = between.some(room => stateOf(room).state === 'sealed')}
    <line class="door" class:shut={isShut} x1={a.x} y1={a.z} x2={b.x} y2={b.z} />
  {/each}
  {#each floor.stairs as { bounds: { minX, minZ, maxX, maxZ }, from, to, way } (from + to)}
    {@const isShut = [from, to].some(room => stateOf(room).state === 'sealed')}
    <g class="stair" class:shut={isShut} class:next={hud.route[0] === from && hud.route[1] === to}>
      <rect x={minX} y={minZ} width={maxX - minX} height={maxZ - minZ} />
      {#each [1, 2, 3, 4, 5] as step (step)}<path d="M{minX + (maxX - minX) * step / 6} {minZ}V{maxZ}" />{/each}
      {#if large}<text class="state" font-size={size * 0.9} x={(minX + maxX) / 2} y={minZ - 0.3}>{isShut ? 'Closed' : way}</text>{/if}
    </g>
  {/each}
  {#if pocket}
    <circle class="pocket" cx={pocket.centre.x - floor.aside} cy={pocket.centre.z} r={pocket.radius} clip-path="url(#open-{key})" />
    <circle class="vent" cx={pocket.centre.x - floor.aside} cy={pocket.centre.z} r="0.6" />
  {/if}
  {#if path}<path class="route" d={path} />{/if}
  {#if large}
    {#each shapes as { id, x, y, width } (id)}
      {@const room = stateOf(id)}
      {@const { type, lines } = fit(room.name, width)}
      <text class="name {room.state}" font-size={type} x={x + 0.7} y={y + 0.4 + type}>
        {#each lines as line, index (line)}<tspan x={x + 0.7} dy={index ? type * 1.1 : 0}>{line}</tspan>{/each}
        <tspan class="state" x={x + 0.7} dy={type * 1.15}>{room.isNext ? 'Go here' : words[room.state]}</tspan>
      </text>
    {/each}
  {/if}
  {#if isHere}<g transform="translate({hud.player.position.x - floor.aside} {hud.player.position.z}) rotate({(-yaw * 180) / Math.PI}) scale({large ? 0.8 : 1.5})">
    <path class="player" d="M0 1.25L-0.85 -0.85L0 -0.4L0.85 -0.85Z" />
  </g>{/if}
</svg></div>

<style>
  svg { display: block; width: 100%; --wall: var(--paper); --ground: rgb(230 232 224 / 0.1); --walker: #fff; --way: #fff; }
  .large { --wall: var(--ink); --ground: #f1f2ec; --walker: var(--pen); --way: var(--pen); max-height: 100%; }
  .room { fill: var(--ground); stroke: var(--wall); stroke-width: 0.4; }
  .room.closing { fill: var(--lamp); }
  .closed-ground { fill: #5a241b; }
  .closed-stripe { fill: var(--stop); }
  .large .closed-ground { fill: #dcb5ab; }
  .large .closed-stripe { fill: #c4826f; }
  .solid { fill: #9aa49b; opacity: 0.45; }
  .door { stroke: #6f7a72; stroke-width: 0.7; }
  .large .door { stroke: #f1f2ec; }
  .door.shut { stroke: var(--stop); stroke-width: 0.9; }
  .stair rect { fill: var(--ground); stroke: var(--wall); stroke-width: 0.15; }
  .stair path { stroke: var(--wall); stroke-width: 0.15; }
  .stair.next rect { fill: var(--lamp); }
  .stair.shut rect { fill: var(--stop); }
  .stair text { fill: var(--ink); text-anchor: middle; }
  .pocket { fill: rgb(255 255 255 / 0.3); stroke: var(--way); stroke-width: 0.45; }
  .large .pocket { fill: rgb(39 68 160 / 0.14); }
  .vent { fill: var(--way); }
  .route { fill: none; stroke: var(--way); stroke-width: 0.55; stroke-dasharray: 1.1 0.7; stroke-linejoin: round; }
  .player { fill: var(--walker); stroke: var(--ink); stroke-width: 0.25; stroke-linejoin: round; }
  .large .player { stroke: #fff; }
  .name { fill: var(--ink); font-weight: 700; }
  .state { font-weight: 450; }
</style>
