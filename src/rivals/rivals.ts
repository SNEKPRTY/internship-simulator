import { beginFinisher, blowOf, combatRules, evade, finishingOf, hasGrace, headingOf, isBlocked, isBusy, isStruckAt, lower, strike } from '../combat/combat.ts'
import { shutDoorAgainst } from '../doors/doors.ts'
import { dropItem, giveItem, isWeapon, loseItem, takeItem } from '../items/inventory.ts'
import { itemNames, itemRules } from '../items/rules.ts'
import { searchShelf, stopSearch } from '../items/shelves.ts'
import { nameOf } from '../combat/fighters.ts'
import { canNoticeExit, exitRules, workExit } from '../exits/exits.ts'
import { movementRules } from '../interns/movement.ts'
import type { RoomId } from '../office/office.ts'
import { playerRules } from '../player/player.ts'
import { exitSockets, roomOf } from '../simulation/geometry.ts'
import { canHear, canSee, hasClearView, hasOpenWay } from '../simulation/perception.ts'
import { direction, distance } from '../simulation/points.ts'
import { pick } from '../simulation/random.ts'
import type { Intern, Mood, Point } from '../simulation/types.ts'
import { canAct, internsOf, notify, type System, type World } from '../simulation/world.ts'
import { takeShot, wantsArm, weaponOf } from './arms.ts'
import { stepDealings } from './dealings.ts'
import { isWarningOnly, press, settleDemand, showDemand } from './demands.ts'
import { loseTrack, mindOf, startsCalmFor, type Lead, type Mind } from './mind.ts'
import { correctReports, readStairs, sayStairs } from './reports.ts'
import { feelBlows, hear, listen, look, senseRules, type Blow, type Swing } from './senses.ts'
import { chooseFocus, finisherFor, isFinalStand, sparedBy, type Focus } from './stance.ts'
import { answerSurrender, listenForSurrenders, rememberSurrenders, yieldTo } from './surrenders.ts'
import { temperaments, type Line, type RivalId, type Temperament } from './temperaments.ts'
import { goTo, isExposed, secondsTo, spotIn, spotNear, stand, walkable } from './travel.ts'

const actRules = {
  /** An avoider moves off inside the first distance and is content beyond it. */
  keepsAway: 8,
  followsAt: 5,
  /** The least time they run to one place before they pick another. */
  keepsCourseFor: 1,
  /** Whoever opened the door they shut is not shut out again at once. */
  shutsDoorsEvery: 5,
  sprintsBeyond: 4,
  /** A runner who got away is left alone for this long. */
  sparesFor: 20,
  /** How long they keep somebody in view without a reason to act, and how long they then leave them be. */
  shadowsFor: 15,
  staysBoredFor: 45,
  /** Somebody they lost for longer than this is somebody new to watch. */
  losesTrackAfter: 3,
  /** Somebody beaten once is left alone until they have woken and had time to leave. */
  sparesBeatenFor: combatRules.knockout.seconds + 60,
  /** After any later knockout they get this long, counted from the knockout. */
  pausesFor: combatRules.knockout.seconds + 15,
  /** The least and most seconds they stand over somebody before they act. */
  hesitates: [1.5, 3],
  /** A beat to see the attack coming when they close in. */
  sizesUpFor: 0.5,
  /** The least and most seconds between a blow from whoever they fight and their answer. */
  answersWithin: [0.4, 0.8],
  /** Attackers take turns: nobody strikes at a person this soon after somebody else did. */
  turnLasts: 1.2,
  /** Whoever waits for raised hands stays where they are from this close. */
  waitsWithin: 2.5,
  joinsWithin: 4,
  /** The pause between turning on Nia and the first blow, and the break after which it counts as a new fight. */
  warnsFor: 1.2,
  isNewFightAfter: 5,
  /** Nobody asks who is there this soon after seeing somebody. */
  remembersFor: 15,
  seesSuppliesWithin: 9,
  reach: 1,
  /** Nobody grabs supplies while everyone is still getting up, so a pickup can be raced for and seen. */
  suppliesAfter: 12,
  /** How often they look through a shelf before they leave a room. */
  searchShare: 0.5,
  /** A lost target is assumed to have kept walking for about this far. */
  lineWithin: 14,
  /** A bolted way out is easy to miss from further away than this. */
  seesWaysWithin: 5,
  /** A guard stands this far from the way out, for this long, and then sees to other things for a while. */
  guardsAt: 3,
  guardMinds: 3,
  guardsFor: 90,
  guardsAgainAfter: 45,
  /** Footsteps are common, so a rival rarely says anything about them. */
  linesRestFor: { noticed: 20, again: 0, late: 0, heard: 45, fight: 12, avenges: 12, guards: 12, last: 60, spares: 0, yields: 5, mercy: 5, refuses: 5 },
} as const

/** Everything one rival needs in one tick. */
type Turn = { world: World; rival: Intern; mind: Mind; temperament: Temperament; seconds: number }

// ---- What they notice ----

function setMood({ world, rival }: Turn, to: Mood) {
  if (rival.mood === to) return
  const from = rival.mood
  rival.mood = to
  world.events.emit('mood', { intern: rival.id, from, to })
}

/** What they could say to Nia when they meet: how they are at first, and later what the shift has made of them. */
function greetingsFor({ world: { state }, mind, temperament: { lines } }: Turn): readonly string[] {
  if (state.open.length <= state.roundRooms.length / 2) return lines.late
  return lines.noticed.some(each => mind.said.has(each)) ? lines.again : lines.noticed
}

/** A short line that Nia can use, if she is near enough to hear it. */
function say(turn: Turn, line: Line) {
  const { world, rival, mind, temperament } = turn
  const { nia } = world.state.interns
  const { now } = world.state
  if (now < (mind.nextLineAt[line] ?? 0) || !canAct(nia)) return
  if (!canHear(nia, rival, actRules.lineWithin, world.state)) return
  mind.nextLineAt[line] = now + actRules.linesRestFor[line]
  const times = (each: string) => mind.said.get(each) ?? 0
  const isGreeting = line === 'noticed'
  const variants = isGreeting ? greetingsFor(turn).filter(each => !times(each)) : temperament.lines[line]
  // A greeting heard before says nothing new, so they only look.
  if (!variants.length) return
  const fresh = variants.filter(each => each !== mind.lastLine)
  const least = Math.min(...fresh.map(times))
  // Some moments have only one line, which may come twice in a row.
  const text = pick(world.random, fresh.length ? fresh.filter(each => times(each) === least) : variants)
  mind.lastLine = text
  mind.said.set(text, times(text) + 1)
  notify(world, { kind: 'speech', text, position: { ...rival.position } })
}

function follow(turn: Turn, at: Point, from: Lead['from']) {
  const { world, mind, temperament } = turn
  const isAlreadyMoving = mind.lead && mind.lead.stage !== 'look'
  mind.lead = from === 'lost sight' || isAlreadyMoving
    ? { at, from: mind.lead?.from === 'lost sight' ? 'lost sight' : from, stage: 'go', until: Infinity }
    : { at, from, stage: 'look', until: mind.lead?.until ?? world.state.now + temperament.pause }
}

/** Whoever joins a fight against one person waits before the first blow, and Nia is told when it is against her. */
function joinFight({ world, rival, mind }: Turn, other: Intern) {
  const { now } = world.state
  const isKnown = mind.joined?.id === other.id && now - mind.joined.at < actRules.isNewFightAfter
  mind.joined = { id: other.id, at: now }
  if (isKnown || !isStruckAt(world, other, rival, actRules.isNewFightAfter)) return
  mind.nextStrikeAt = Math.max(mind.nextStrikeAt, now + actRules.warnsFor)
  if (other.id === 'nia') notify(world, { kind: 'status', text: `${nameOf(rival.id)} joins the fight against you.`, position: { ...rival.position } })
}

/** Before the first blow, Nia hears why and has a moment to answer it. */
function turnOnNia(turn: Turn, { contact }: Focus) {
  const { world, rival, mind } = turn
  const { now } = world.state
  const isStillAtIt = now - (mind.foughtNiaAt ?? -Infinity) < actRules.isNewFightAfter
  mind.foughtNiaAt = now
  if (isStillAtIt || contact.isDown) return
  const hasJustHitThem = rival.lastHit?.by === 'nia' && now - rival.lastHit.at < 2
  if (!hasJustHitThem) mind.nextStrikeAt = Math.max(mind.nextStrikeAt, now + actRules.warnsFor)
  if (mind.insists) return
  const isSore = (mind.grudges.get('nia') ?? -1) > now || rival.regards?.nia === 'blames'
  say(turn, isFinalStand(world) ? 'last' : contact.isLeaving ? 'guards' : isSore ? 'avenges' : 'fight')
}

/** Turn what they saw and heard into somebody to deal with, or a place to check. */
function notice(turn: Turn, before: Focus | undefined, heard: Point | undefined): Focus | undefined {
  const { world, rival, mind } = turn
  const focus = chooseFocus(world, rival, mind)
  const isForcingExit = heard && internsOf(world).some(each =>
    each !== rival && each.exitProgress !== undefined && distance(each.position, heard) < 4)
  // Whoever gets out takes a place from everyone, so that matters more than any quarrel.
  if (isForcingExit && turn.temperament.attitude !== 'avoider')
    mind.lead = { at: heard, from: 'sound', stage: 'go', until: Infinity, isUrgent: true }
  if (focus) {
    if (!mind.lead?.isUrgent || focus.contact.isLeaving) mind.lead = undefined
    if (focus.id === 'nia' && focus.stance === 'fight') turnOnNia(turn, focus)
    const isSore = (mind.grudges.get(focus.id) ?? -1) > world.state.now || rival.regards?.[focus.id] === 'blames'
    if (focus.id === 'nia' && rival.mood !== 'confirmed' && focus.stance !== 'fight' && !isSore)
      say(turn, 'noticed')
    setMood(turn, 'confirmed')
    return focus
  }
  // Somebody on their way to a thing they want does not turn back for a person they were only watching.
  const isHeadedSomewhere = mind.isFetching || rival.errand !== undefined
  if (before && !world.state.interns[before.id].outcome && (before.stance === 'fight' || (before.stance === 'follow' && !isHeadedSomewhere)))
    follow(turn, before.contact.position, 'lost sight')
  if (mind.lead?.isUrgent) mind.lead.at = heard ?? mind.lead.at
  else if (heard) follow(turn, heard, 'sound')
  else if (!mind.lead) {
    const glimpsed = [...mind.contacts.values()].find(({ isVisible, awareness }) => isVisible && awareness > senseRules.glimpse)
    if (glimpsed) follow(turn, glimpsed.position, 'glimpse')
  }
  const { lead } = mind
  const { now } = world.state
  const knowsWhy = [...mind.contacts.values()].some(({ seenAt }) => now - seenAt < actRules.remembersFor)
    || [...mind.grudges.values()].some(until => until > now)
  if (lead?.stage === 'look' && rival.mood === 'unaware' && !knowsWhy) say(turn, 'heard')
  setMood(turn, !lead ? 'unaware' : lead.from === 'lost sight' || lead.stage === 'search' ? 'searching'
    : lead.stage === 'look' ? 'attention' : 'investigating')
  return undefined
}

// ---- What they do, most urgent first. Each returns whether it used the tick. ----

/** Leave in time for a closing door. A refuge stays the same until the room has sealed. */
function leave(turn: Turn, isOnlyIfUrgent: boolean): boolean {
  const { world, rival, mind, temperament, seconds } = turn
  const { warning, now } = world.state
  if (!warning) return false
  const isStepping = mind.refuge?.issuedAt === warning.issuedAt && mind.refuge.isStepping
  if (!isStepping && !isExposed(world, rival)) return false
  if (mind.isLeavingFor !== warning.issuedAt) {
    const stairs = readStairs(world, rival)
    if (stairs) {
      sayStairs(world, rival, stairs)
      mind.isLeavingFor = warning.issuedAt
      if (stairs.isOpen) mind.refuge = { issuedAt: warning.issuedAt, at: spotIn(world, stairs.room) }
    }
  }
  if (mind.refuge?.issuedAt !== warning.issuedAt)
    mind.refuge = {
      issuedAt: warning.issuedAt,
      at: spotIn(world, warning.routes[rival.room]?.at(-1) ?? rival.room),
    }
  const { at } = mind.refuge
  // Whoever steps out of a doorway goes all the way, or they would turn round at its edge again and again.
  mind.refuge.isStepping = !warning.closing.includes(rival.room) && distance(rival.position, at) > 0.5
  const left = warning.sealsAt - now
  if (isOnlyIfUrgent && mind.isLeavingFor !== warning.issuedAt) {
    // Planning a route is slow, and nobody can cross the floor this quickly, so far-off deadlines wait.
    if (left > temperament.leavesWith + 25 || left > secondsTo(world, rival, at) + temperament.leavesWith) return false
    mind.isLeavingFor = warning.issuedAt
  }
  goTo(world, rival, mind, at, isOnlyIfUrgent && left < temperament.leavesWith ? 'sprint' : 'walk', seconds)
  return true
}

/** Follow the clean air in the last room, before the edge of the gas gets there. */
function stayInPocket({ world, rival, mind, seconds }: Turn): boolean {
  const { pocket } = world.state
  if (!pocket) return false
  const metres = distance(rival.position, pocket.centre)
  const margin = Math.min(2.5, pocket.radius * 0.4)
  if (metres < 0.8 || metres < pocket.radius - margin) return false
  return goTo(world, rival, mind, pocket.centre, metres > pocket.radius ? 'sprint' : 'walk', seconds) === 'moving'
}

function noticeExits({ world, rival, mind, temperament }: Turn) {
  for (const exit of world.state.exits ?? [])
    if (!mind.exits.has(exit.room) && canNoticeExit(world, rival, exit)) {
      if (!mind.exits.size) {
        // Every rival who leaves takes a place, so a bigger crowd holds back more.
        const rivals = internsOf(world).filter(({ id, outcome }) => id !== 'nia' && !outcome).length
        mind.isTempted = world.random() < temperament.temptedShare * Math.min(1, 3 / rivals)
      }
      mind.exits.set(exit.room, exit.position)
    }
}

/** Everybody walks past the ways out while they are still bolted, and may remember them. */
function noticeWays({ world, rival, mind }: Turn) {
  const at = exitSockets[rival.room]
  if (!at || mind.ways.has(rival.room) || world.state.exits || distance(rival.position, at) > actRules.seesWaysWithin) return
  if (hasClearView(rival.position, { position: at, isQuiet: false }, world.state)) mind.ways.set(rival.room, at)
}

/** The first shut room tells an opportunist that the ways out come next. They wait beside one they know, unless it stays bolted. */
function guard(turn: Turn): boolean {
  const { world, rival, mind, temperament, seconds } = turn
  const { exits, now, pocket } = world.state
  if (world.state.open.length === world.state.roundRooms.length || pocket || temperament.attitude !== 'opportunist' || now < (mind.guardsAgainAt ?? 0)) return false
  const open = walkable(world, rival)
  if (!mind.guard || !open.includes(mind.guard.room)) {
    const [nearest] = [...mind.ways].filter(([room]) => open.includes(room))
      .toSorted(([, left], [, right]) => distance(left, rival.position) - distance(right, rival.position))
    mind.guard = nearest && { room: nearest[0] }
  }
  const post = mind.guard
  if (!post) return false
  const at = mind.ways.get(post.room)!
  const step = goTo(world, rival, mind, at, 'walk', seconds, actRules.guardsAt)
  if (step === 'moving') return true
  const isUseless = exits && !exits.some(({ room, state }) => room === post.room && state === 'live')
  if (step === 'blocked' || isUseless) {
    mind.ways.delete(post.room)
    mind.guard = undefined
    return false
  }
  post.since ??= now
  // One guard is enough. Whoever comes second finds something else to do.
  const isTaken = [...mind.contacts].some(([id, { isConfirmed, isDown, position }]) =>
    isConfirmed && !isDown && id !== 'nia' && temperaments[id].attitude === 'opportunist' && distance(position, at) < distance(rival.position, at))
  if (isTaken || now - post.since > actRules.guardsFor) {
    mind.guard = undefined
    mind.guardsAgainAt = now + actRules.guardsAgainAfter
    return false
  }
  glance(turn)
  return true
}

/** A guard leaves people alone who neither try to get out nor come close. */
const isElsewhere = ({ rival, mind }: Turn, { contact }: Focus) =>
  mind.guard !== undefined && !contact.isLeaving && distance(rival.position, contact.position) > actRules.guardMinds

/** Take a place through an exit they found. Somebody may have used it since. */
function escape({ world, rival, mind, temperament, seconds }: Turn): boolean {
  if (!mind.isTempted || (world.state.open.length > 2 && rival.health >= temperament.leavesBelow)) return false
  for (const [room, position] of mind.exits) {
    const step = walkable(world, rival).includes(room)
      ? goTo(world, rival, mind, position, 'walk', seconds, exitRules.reach * 0.8) : 'blocked'
    if (step === 'moving') return true
    if (step === 'there') {
      stand(world, rival, seconds, position)
      if (workExit(world, rival, seconds) !== 'impossible') return true
    }
    if (step === 'there' && world.state.exits?.find(each => each.room === room)?.state !== 'live')
      mind.gone.set(`exit ${room}`, { what: 'way out', room })
    mind.exits.delete(room)
  }
  return false
}

function stopHealing({ world, rival }: Turn) {
  if (rival.healProgress === undefined) return
  rival.healProgress = undefined
  world.events.emit('heal', { intern: rival.id, stage: 'stopped' })
}

/** The same heal, window and interruption that the player has. */
function useHeal(turn: Turn, focus: Focus | undefined, isHurtNow: boolean): boolean {
  const { world, rival, temperament, seconds } = turn
  const isThreatened = focus && focus.stance !== 'ignore' && focus.stance !== 'follow'
    && distance(rival.position, focus.contact.position) < actRules.keepsAway && !focus.contact.isDown
  // The heal on offer has to stay real, so only a bad injury is worth spending it.
  const usesBelow = world.state.offer.state === 'open' ? movementRules.severeBelow : temperament.usesHealBelow
  const wants = rival.carrying.includes('heal') && rival.health < usesBelow && !isThreatened
  if (!wants || isHurtNow) {
    stopHealing(turn)
    return false
  }
  if (rival.healProgress === undefined) world.events.emit('heal', { intern: rival.id, stage: 'started' })
  rival.healProgress = (rival.healProgress ?? 0) + seconds / playerRules.healSeconds
  stand(world, rival, seconds)
  if (rival.healProgress < 1) return true
  rival.healProgress = undefined
  loseItem(rival, 'heal')
  rival.health = Math.min(100, rival.health + playerRules.healAmount)
  world.events.emit('heal', { intern: rival.id, stage: 'finished' })
  return true
}

/** The first time they beat somebody, they leave them down. Somebody they had to stop at a way out gets no second chance. */
function takeStock({ world, rival, mind, temperament }: Turn, knockouts: readonly Blow[]) {
  for (const { victim, by } of knockouts) {
    if (victim === rival.id) mind.beatenBy.set(by, world.state.now + actRules.sparesBeatenFor)
    if (by !== rival.id) continue
    if (victim === 'nia' && !mind.beaten.has(victim) && !isFinalStand(world))
      notify(world, { kind: 'speech', text: temperament.lines.spares[0]!, position: { ...rival.position } })
    if (mind.beaten.has(victim) && mind.caught.has(victim)) {
      mind.unforgiven.add(victim)
      mind.spared.delete(victim)
    }
    if (!mind.beaten.has(victim)) mind.spared.set(victim, world.state.now + actRules.sparesBeatenFor)
    else mind.pauses.set(victim, world.state.now + actRules.pausesFor)
    mind.beaten.add(victim)
  }
}

/** An opportunist empties the pockets of somebody who cannot stop them. */
function rob({ world, rival, mind, temperament, seconds }: Turn): boolean {
  if (temperament.attitude !== 'opportunist' || rival.carrying.includes('heal') || rival.carrying.length >= itemRules.slots) return false
  for (const [id, contact] of mind.contacts) {
    const other = world.state.interns[id]
    if (!contact.isConfirmed || !contact.isDown || !other.carrying.includes('heal') || rival.regards?.[id] === 'trusts') continue
    if (goTo(world, rival, mind, contact.position, 'walk', seconds, actRules.reach) === 'moving') return true
    if (distance(rival.position, other.position) > playerRules.reach || !hasOpenWay(rival.position, other.position, world.state)) continue
    giveItem(world, other, rival, 'heal')
    if (id === 'nia') notify(world, { kind: 'status', text: `${nameOf(rival.id)} took your heal.` })
    return true
  }
  return false
}

function dodge({ world, rival, mind, temperament }: Turn, swings: readonly Swing[]): boolean {
  for (const { by, isHeavy } of swings) {
    const contact = mind.contacts.get(by)
    if (by === rival.id || !contact?.isVisible || distance(rival.position, contact.position) > 3) continue
    // A light attack is almost too quick to answer.
    if (world.random() >= temperament.evadeShare * (isHeavy ? 1 : 0.3)) continue
    const back = direction(contact.position, rival.position)
    const side = world.random() < 0.5 ? 1 : -1
    return evade(world, rival, { x: back.x + back.z * side, z: back.z - back.x * side })
  }
  return false
}

function fight(turn: Turn, { id, contact }: Focus): boolean {
  const { world, rival, mind, temperament, seconds } = turn
  const { now } = world.state
  const other = world.state.interns[id]
  const metres = distance(rival.position, contact.position)
  if (contact.isLeaving) mind.caught.add(id)
  if (contact.isDown) {
    if (metres > combatRules.finishers.reach * 0.7) return goTo(world, rival, mind, contact.position, 'walk', seconds, 0.6) !== 'blocked'
    stand(world, rival, seconds, contact.position)
    if (mind.standsOver?.id !== id || now - mind.standsOver.decidesAt > actRules.hesitates[1]) {
      const [least, most] = actRules.hesitates
      mind.standsOver = { id, decidesAt: now + least + world.random() * (most - least) }
    }
    if (now < mind.standsOver.decidesAt) return true
    beginFinisher(world, rival, other, finisherFor(world, rival, mind, id))
    return true
  }
  if (metres < actRules.joinsWithin && contact.isVisible) joinFight(turn, other)
  // They come close while somebody else has a turn, or they would never get one themselves.
  const isTheirTurn = !isStruckAt(world, other, rival, actRules.turnLasts)
  if (metres < actRules.waitsWithin && contact.isVisible && hasGrace(world, rival, other)) {
    mind.chase = undefined
    stand(world, rival, seconds, contact.position)
    return true
  }
  // The one blow for a demand in the opening is a warning, so it is a light one and never a shot.
  const isWarning = id === 'nia' && mind.insists !== undefined && isWarningOnly(world)
  if (!isWarning && (isTheirTurn || metres > actRules.waitsWithin) && takeShot(world, rival, mind, { id, contact, stance: 'fight' })) {
    mind.chase = undefined
    // Raising the pistol turns them already.
    stand(world, rival, seconds, rival.isAiming ? undefined : contact.position)
    return true
  }
  // Somebody in the way would stop the blow, so they step around them.
  if (metres > blowOf(rival, false).reach * 0.8 || (metres > 0.7 && isBlocked(world, rival, other))) {
    if (mind.chase?.id !== id) mind.chase = { id, since: now }
    if (now - mind.chase.since > temperament.chaseSeconds) {
      mind.chase = undefined
      mind.spared.set(id, now + actRules.sparesFor)
      return false
    }
    const gait = metres > actRules.sprintsBeyond && rival.stamina > 45 ? 'sprint' : 'walk'
    return goTo(world, rival, mind, contact.position, gait, seconds, 0.6) !== 'blocked'
  }
  stand(world, rival, seconds, contact.position)
  if (mind.chase) {
    mind.chase = undefined
    mind.nextStrikeAt = Math.max(mind.nextStrikeAt, now + actRules.sizesUpFor)
  }
  const { lastHit } = rival
  if (lastHit?.by === id && lastHit.at > (mind.answeredAt ?? -1)) {
    const [least, most] = actRules.answersWithin
    mind.answeredAt = lastHit.at
    mind.nextStrikeAt = Math.min(mind.nextStrikeAt, lastHit.at + least + world.random() * (most - least))
  }
  if (now < mind.nextStrikeAt || !isTheirTurn) return true
  const isHeavy = !isWarning && rival.stamina >= blowOf(rival, true).stamina && world.random() < temperament.heavyShare
  if (strike(world, rival, isHeavy, { at: other, spares: sparedBy(world, rival, mind, id) })) {
    const { seconds: length } = blowOf(rival, isHeavy)
    mind.nextStrikeAt = now + length + temperament.secondsBetweenStrikes * (0.6 + world.random() * 0.8)
  }
  return true
}

/** Head for the place that puts the most floor between them, without running past the threat. */
function avoid(turn: Turn, focus: Focus | undefined): boolean {
  const { world, rival, mind, seconds } = turn
  const threat = focus?.stance === 'avoid' ? focus.contact.position : undefined
  const { now } = world.state
  if (threat && now >= (mind.nextShutAt ?? 0) && shutDoorAgainst(world, rival, threat))
    mind.nextShutAt = now + actRules.shutsDoorsEvery
  if (threat && distance(rival.position, threat) < actRules.keepsAway) {
    // Between two people, they pick a place away from both, or they would run back and forth.
    const others = [...mind.contacts].filter(([id, { isConfirmed }]) => isConfirmed && rival.regards?.[id] !== 'trusts').map(([, { position }]) => position)
    const clearance = (spot: Point) => Math.min(...[threat, ...others].map(each => distance(spot, each)))
    // Cornered, no place is good, and a new pick every tick would only turn them round and round.
    const hasSettled = now - (mind.retreatsSince ?? -Infinity) > actRules.keepsCourseFor
    if (!mind.retreat || (hasSettled && clearance(mind.retreat) < actRules.keepsAway / 3)) {
      mind.retreatsSince = now
      const spots = walkable(world, rival).flatMap(room => [spotIn(world, room), spotIn(world, room)])
      const start = direction(rival.position, threat)
      const score = (spot: Point) => {
        const way = direction(rival.position, spot)
        const passesThreat = Math.max(0, way.x * start.x + way.z * start.z)
        return clearance(spot) - distance(spot, rival.position) * 0.35 - passesThreat * 8
      }
      mind.retreat = spots.toSorted((left, right) => score(right) - score(left))[0]
    }
  }
  if (!mind.retreat) return false
  const gait = threat && rival.stamina > 15 ? 'sprint' : 'walk'
  if (goTo(world, rival, mind, mind.retreat, gait, seconds) !== 'moving') mind.retreat = undefined
  return true
}

/** Remember the supplies they can see. */
function noticeSupplies({ world, rival, mind }: Turn) {
  for (const { id, item, position, takenBy } of world.state.pickups) {
    if (item === 'radio' || distance(rival.position, position) > actRules.seesSuppliesWithin) continue
    if (!canSee(rival.position, headingOf(rival.facing), { position, isQuiet: true }, world.state)) continue
    const known = item === 'heal' ? mind.heals : mind.arms
    if (takenBy) {
      if (known.delete(id) && item === 'heal') mind.gone.set(id, { what: 'heal', room: roomOf(position) })
    }
    else known.set(id, position)
  }
}

/** Fetch a heal or a weapon they want. Somebody may get there first. */
function fetchSupplies(turn: Turn): boolean {
  const { world, rival, mind, temperament, seconds } = turn
  const { state } = world
  noticeSupplies(turn)
  mind.isFetching = false
  if (state.now < actRules.suppliesAfter) return false
  const wantsHeal = rival.carrying.length < itemRules.slots && !rival.carrying.includes('heal') && rival.health < temperament.wantsHealBelow
  const itemOf = (id: string) => state.pickups.find(each => each.id === id)?.item
  const arms = [...mind.arms].filter(([id]) => wantsArm(rival, temperament, itemOf(id)!))
  for (const [id, position] of [...(wantsHeal ? mind.heals : []), ...arms]) {
    const step = goTo(world, rival, mind, position, 'walk', seconds, actRules.reach)
    if (step === 'moving') {
      mind.isFetching = true
      return true
    }
    mind.heals.delete(id)
    mind.arms.delete(id)
    const pickup = state.pickups.find(each => each.id === id)
    if (!pickup || pickup.takenBy || distance(rival.position, position) > playerRules.reach || !hasOpenWay(rival.position, position, state)) return true
    const old = weaponOf(rival)
    if (old && isWeapon(pickup.item)) dropItem(world, rival, old)
    takeItem(world, rival, pickup)
    if (pickup.item === 'heal') mind.gone.set(id, { what: 'heal', room: roomOf(position) })
    const { nia } = state.interns
    if (canAct(nia) && canSee(nia.position, headingOf(nia.facing), { position: rival.position, isQuiet: false }, state))
      notify(world, { kind: 'status', text: `${nameOf(rival.id)} took the ${itemNames[pickup.item]}.`, position: { ...position } })
    return true
  }
  return false
}

/** Listen, walk to the cue, then look around it until the trail is cold. */
function checkLead(turn: Turn): boolean {
  const { world, rival, mind, temperament, seconds } = turn
  const { lead } = mind
  const { now } = world.state
  if (!lead) return false
  if (lead.stage === 'look') {
    stand(world, rival, seconds, lead.at)
    if (now < lead.until) return true
    if (temperament.investigates) lead.stage = 'go'
    else mind.lead = undefined
    return true
  }
  if (lead.stage === 'go') {
    const gait = (lead.isUrgent && rival.stamina > 15) || (lead.from === 'lost sight' && rival.stamina > 60) ? 'sprint' : unhurried(turn)
    const step = goTo(world, rival, mind, lead.at, gait, seconds, 0.8)
    if (step === 'blocked') mind.lead = undefined
    else if (step === 'there') Object.assign(lead, { stage: 'search', until: now + temperament.searchSeconds })
    return true
  }
  if (now >= lead.until) {
    mind.lead = undefined
    return false
  }
  if (lead.spot && goTo(world, rival, mind, lead.spot, 'walk', seconds) === 'moving') return true
  if (lead.spot) Object.assign(lead, { spot: undefined, restsUntil: now + 1.4 })
  if (now < (lead.restsUntil ?? 0)) glance(turn)
  else lead.spot = spotNear(world, lead.at, rival.room, 5)
  return true
}

/** Look through a shelf they came across. What they find lies in the open, and `fetchSupplies` decides who takes it. */
function searchSupplies(turn: Turn): boolean {
  const { world, rival, mind, seconds } = turn
  const { shelf } = mind
  if (!shelf) return false
  const step = shelf.room === rival.room && !shelf.checkedBy.includes(rival.id)
    ? goTo(world, rival, mind, shelf.position, 'walk', seconds, actRules.reach) : 'blocked'
  if (step === 'moving') return true
  if (step === 'blocked' || searchShelf(world, rival, shelf, seconds)) mind.shelf = undefined
  return step === 'there'
}

/** Somebody with a free slot sometimes checks the nearest shelf before they move on. */
function chooseShelf({ world, rival, mind }: Turn) {
  const { shelves = [], pocket, now } = world.state
  if (now < actRules.suppliesAfter || pocket || rival.carrying.length >= itemRules.slots) return
  const [nearest] = shelves.filter(({ room, checkedBy }) => room === rival.room && !checkedBy.includes(rival.id))
    .toSorted((left, right) => distance(left.position, rival.position) - distance(right.position, rival.position))
  if (nearest && world.random() < actRules.searchShare) mind.shelf = nearest
}

/** The story sends somebody somewhere. They wait there until it sends them on. */
function runErrand({ world, rival, mind, seconds }: Turn): boolean {
  if (!rival.errand) return false
  const step = goTo(world, rival, mind, rival.errand, 'walk', seconds, 1.4)
  if (step === 'there') stand(world, rival, seconds, rival.errand)
  return step !== 'blocked'
}

/** Whoever waits for Nia's answer does not wander off after a noise. */
const isMakingOffer = ({ world: { state: { offer } }, rival }: Turn) => offer.state === 'open' && offer.terms?.offeredBy === rival.id

/** Whoever said they would follow Nia does that before they keep clear of anybody else. */
const isFollowingNia = ({ world: { state: { offer } }, rival }: Turn) => offer.accused === 'told' && offer.terms?.accused === rival.id

/** How they move when nothing is urgent. */
const unhurried = ({ temperament }: Turn) => (temperament.sneaks ? 'quiet' : 'walk')

function glance({ world, rival, mind, seconds }: Turn) {
  const { now } = world.state
  if (!mind.glance || now >= mind.glance.until) {
    const towards = { x: world.random() * 2 - 1, z: world.random() * 2 - 1 }
    mind.glance = { towards, until: now + 0.7 + world.random() * 0.8 }
  }
  const { towards } = mind.glance
  stand(world, rival, seconds, { x: rival.position.x + towards.x, z: rival.position.z + towards.z })
}

/** Keep somebody in view from a few steps away, for a while. Two people who only watch each other would never move again. */
function shadow(turn: Turn, { id, contact }: Focus): boolean {
  const { world, rival, mind, seconds } = turn
  const { now } = world.state
  if (now < (mind.boredBy.get(id) ?? -1)) return false
  if (mind.shadowing?.id !== id || now > mind.shadowing.until) mind.shadowing = { id, since: now, until: now }
  mind.shadowing.until = now + actRules.losesTrackAfter
  if (now - mind.shadowing.since > actRules.shadowsFor) {
    mind.shadowing = undefined
    // Everybody else here is old news too, or they would watch a whole group one by one.
    for (const [each, { isConfirmed }] of mind.contacts) if (isConfirmed) mind.boredBy.set(each, now + actRules.staysBoredFor)
    return false
  }
  if (distance(rival.position, contact.position) > actRules.followsAt)
    return goTo(world, rival, mind, contact.position, unhurried(turn), seconds, actRules.followsAt) !== 'blocked'
  stand(world, rival, seconds, contact.position)
  return true
}

/** Every rival goes where they have not been for a while. Who might be there tips the choice. */
function chooseRoom({ world, rival, mind, temperament }: Turn): RoomId {
  const { now } = world.state
  const choices = walkable(world, rival).filter(room => room !== rival.room)
  if (!choices.length) return rival.room
  const company = (room: RoomId) =>
    [...mind.contacts.values()].filter(contact => contact.room === room && now - contact.seenAt < 30).length
  const taste = { opportunist: 0.1, avoider: -0.6, neighbour: 0.4 }[temperament.attitude]
  const scores = new Map(choices.map(room => [
    room,
    Math.min(120, now - (mind.visitedAt.get(room) ?? -120)) / 120 + company(room) * taste + world.random() * 0.4,
  ]))
  return choices.reduce((best, room) => (scores.get(room)! > scores.get(best)! ? room : best))
}

function stroll(turn: Turn) {
  const { world, rival, mind, temperament, seconds } = turn
  const { now } = world.state
  const { pocket } = world.state
  mind.stroll ??= {
    at: pocket ? spotNear(world, pocket.centre, pocket.room, Math.max(0, pocket.radius) * 0.4) : spotIn(world, chooseRoom(turn)),
  }
  const plan = mind.stroll
  if (plan.staysUntil === undefined) {
    if (goTo(world, rival, mind, plan.at, unhurried(turn), seconds) === 'moving') return
    const [shortest, longest] = temperament.lingers
    plan.staysUntil = now + shortest + world.random() * (longest - shortest)
  }
  glance(turn)
  if (now < plan.staysUntil) return
  mind.stroll = undefined
  chooseShelf(turn)
}

/** Put their hands up, or look at somebody who did and answer. */
function settle(turn: Turn, focus: Focus | undefined): boolean {
  const { world, rival, mind, temperament, seconds } = turn
  if (yieldTo(world, rival, mind, temperament, focus)) {
    say(turn, 'yields')
    return true
  }
  const yielding = answerSurrender(world, rival, mind, temperament)
  if (yielding) {
    stopHealing(turn)
    stand(world, rival, seconds, yielding.position)
    if (!yielding.surrender) say(turn, 'mercy')
    return true
  }
  // The answer is forgotten in the next tick, so this comes once.
  if (mind.answer) say(turn, 'refuses')
  return false
}

function act(turn: Turn, focus: Focus | undefined, swings: readonly Swing[], isHurtNow: boolean) {
  const { world, rival, seconds } = turn
  if (isBusy(world, rival)) {
    stopHealing(turn)
    return stand(world, rival, seconds)
  }
  // Whoever still aims raises it again in this same tick.
  lower(rival)
  if (leave(turn, true) || stayInPocket(turn)) return stopHealing(turn)
  if (settle(turn, focus)) return
  if (dodge(turn, swings)) return
  if (finishingOf(rival)) return stand(world, rival, seconds)
  if (useHeal(turn, focus, isHurtNow)) return
  if (escape(turn)) return
  if (turn.mind.lead?.isUrgent && turn.mind.lead.stage === 'go' && checkLead(turn)) return
  if (focus?.stance === 'fight' && !isElsewhere(turn, focus) && fight(turn, focus)) return
  if (isFollowingNia(turn) && runErrand(turn)) return
  if (avoid(turn, focus)) return
  if (isMakingOffer(turn) && runErrand(turn)) return
  if (press(world, rival, turn.mind, focus, seconds)) return
  if (rob(turn) || fetchSupplies(turn) || checkLead(turn) || runErrand(turn)) return
  if (guard(turn)) return
  if (focus?.stance === 'follow' && shadow(turn, focus)) return
  if (!leave(turn, false) && !searchSupplies(turn)) stroll(turn)
}

const scenesPlayed = new WeakMap<World, number>()
function hasSceneEnded(world: World): boolean {
  const played = world.state.scenes.played.length
  const before = scenesPlayed.get(world) ?? played
  scenesPlayed.set(world, played)
  return played > before
}

/** Rivals perceive, decide and move. Blows and finishers then play out in combat. */
export const stepRivals: System = (world, _input, seconds) => {
  const { noises, blows, swings, knockouts } = listen(world)
  const yieldings = listenForSurrenders(world)
  rememberSurrenders(world, yieldings)
  const isFreshFromScene = hasSceneEnded(world)
  for (const rival of internsOf(world)) {
    if (rival.id === 'nia' || rival.outcome) continue
    const mind = mindOf(rival, world.state.now)
    const turn: Turn = { world, rival, mind, temperament: temperaments[rival.id as RivalId], seconds }
    takeStock(turn, knockouts)
    if (!canAct(rival)) {
      if (mind.shelf) stopSearch(world, rival, mind.shelf)
      loseTrack(mind)
      stopHealing(turn)
      lower(rival)
      rival.gait = 'still'
      rival.watching = undefined
      setMood(turn, 'unaware')
      continue
    }
    mind.visitedAt.set(rival.room, world.state.now)
    if (isFreshFromScene) mind.nextStrikeAt = Math.max(mind.nextStrikeAt, world.state.now + startsCalmFor)
    const before = chooseFocus(world, rival, mind)
    look(world, rival, mind, seconds)
    feelBlows(world, rival, mind, blows)
    for (const { by } of swings) if (mind.contacts.get(by)?.isConfirmed) mind.dangers.add(by)
    noticeWays(turn)
    noticeExits(turn)
    settleDemand(world, rival, mind)
    const focus = notice(turn, before, hear(world, rival, mind, noises))
    rival.watching = focus?.contact.isVisible ? focus.id : undefined
    const isHurtNow = rival.health < mind.healthBefore
    mind.healthBefore = rival.health
    const searched = rival.searchProgress
    act(turn, focus, swings, isHurtNow)
    // Anything more urgent leaves the shelf as it was.
    if (mind.shelf && searched !== undefined && rival.searchProgress === searched) stopSearch(world, rival, mind.shelf)
  }
  showDemand(world, internsOf(world).filter(each => each.id !== 'nia' && !each.outcome).map(each => [each, mindOf(each, world.state.now)]))
  correctReports(world)
  stepDealings(world, blows, yieldings)
}
