<script lang="ts">
  import { doors, doorBetween, doorCentre, rooms as plan, solids } from '../simulation/geometry.ts'
  import type { RoomId } from '../office/office.ts'
  import type { Hud } from './hud.ts'

  // X runs right and Z runs down, so the plan turns the same way as the player.
  let { hud, yaw, large = false }: { hud: Hud; yaw: number; large?: boolean } = $props()
  const shapes = plan.map(({ id, bounds: { minX, minZ, maxX, maxZ } }) => ({
    id, x: minX, y: minZ, width: maxX - minX, height: maxZ - minZ, middle: { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 },
  }))
  const floor = {
    width: Math.max(...shapes.map(shape => shape.x + shape.width)), height: Math.max(...shapes.map(shape => shape.y + shape.height)),
  }
  const middleOf = (id: RoomId) => shapes.find(shape => shape.id === id)!.middle
  const stateOf = (id: RoomId) => hud.rooms.find(room => room.id === id)!
  const words = { open: 'Open', closing: 'Closing', sealed: 'Closed' }
  const path = $derived.by(() => {
    if (hud.route.length < 2) return ''
    const stops = [hud.player.position]
    for (const [index, room] of hud.route.slice(1).entries()) {
      const door = doorBetween(hud.route[index]!, room)
      if (door) stops.push(doorCentre(door))
      stops.push(middleOf(room))
    }
    return stops.map(({ x, z }, index) => `${index ? 'L' : 'M'}${x.toFixed(2)} ${z.toFixed(2)}`).join('')
  })
  const lines = (name: string) => {
    const [first = '', ...rest] = name.split(/ (?=& )/)
    return [first, ...rest]
  }
  const label = $derived(hud.rooms.map(room => `${room.name}: ${words[room.state]}${room.isNext ? ', go here' : ''}`).join('. '))
</script>

<svg class:large viewBox="-0.4 -0.4 {floor.width + 0.8} {floor.height + 0.8}" role="img" aria-label="Floor plan. {label}.">
  <defs>
    <pattern id="closed-{large}" width="1.2" height="1.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="1.2" height="1.2" class="closed-ground" /><rect width="0.45" height="1.2" class="closed-stripe" />
    </pattern>
    <clipPath id="open-{large}">
      {#each shapes.filter(shape => stateOf(shape.id).state !== 'sealed') as { id, x, y, width, height } (id)}<rect {x} {y} {width} {height} />{/each}
    </clipPath>
  </defs>
  {#each shapes as { id, x, y, width, height } (id)}
    <rect
      {x} {y} {width} {height} class="room {stateOf(id).state}" class:next={stateOf(id).isNext}
      style:fill={stateOf(id).state === 'sealed' ? `url(#closed-${large})` : undefined}
    />
  {/each}
  {#if large}
    {#each solids as { id, bounds } (id)}
      <rect class="solid" x={bounds.minX} y={bounds.minZ} width={bounds.maxX - bounds.minX} height={bounds.maxZ - bounds.minZ} />
    {/each}
  {/if}
  {#each doors as { a, b, between } (between.join())}
    {@const isShut = between.some(room => stateOf(room).state === 'sealed')}
    <line class="door" class:shut={isShut} x1={a.x} y1={a.z} x2={b.x} y2={b.z} />
  {/each}
  {#if hud.pocket}
    <circle class="pocket" cx={hud.pocket.centre.x} cy={hud.pocket.centre.z} r={hud.pocket.radius} clip-path="url(#open-{large})" />
    <circle class="vent" cx={hud.pocket.centre.x} cy={hud.pocket.centre.z} r="0.6" />
  {/if}
  {#if path}<path class="route" d={path} />{/if}
  {#if large}
    {#each shapes as { id, x, y } (id)}
      {@const room = stateOf(id)}
      <text class="name {room.state}" x={x + 0.7} y={y + 1.35}>
        {#each lines(room.name) as line, index (line)}<tspan x={x + 0.7} dy={index ? 1.05 : 0}>{line}</tspan>{/each}
        <tspan class="state" x={x + 0.7} dy="1.1">{room.isNext ? 'Go here' : words[room.state]}</tspan>
      </text>
    {/each}
  {/if}
  <g transform="translate({hud.player.position.x} {hud.player.position.z}) rotate({(-yaw * 180) / Math.PI}) scale({large ? 0.8 : 1.5})">
    <path class="player" d="M0 1.25L-0.85 -0.85L0 -0.4L0.85 -0.85Z" />
  </g>
</svg>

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
  .pocket { fill: rgb(255 255 255 / 0.3); stroke: var(--way); stroke-width: 0.45; }
  .large .pocket { fill: rgb(39 68 160 / 0.14); }
  .vent { fill: var(--way); }
  .route { fill: none; stroke: var(--way); stroke-width: 0.55; stroke-dasharray: 1.1 0.7; stroke-linejoin: round; }
  .player { fill: var(--walker); stroke: var(--ink); stroke-width: 0.25; stroke-linejoin: round; }
  .large .player { stroke: #fff; }
  .name { fill: var(--ink); font-size: 0.95px; font-weight: 700; }
  .state { font-weight: 450; }
</style>
