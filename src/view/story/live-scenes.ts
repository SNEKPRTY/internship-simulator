import { barriersAlong, barriersFor } from '../../simulation/geometry.ts'
import { add, direction, distance, facingOf, midpoint, scale, segmentTouches } from '../../simulation/points.ts'
import type { GameState, InternId, Point } from '../../simulation/types.ts'
import { accusedScene, answerScene, coverScene, offerScene, partnerScene, witnessScene } from '../../story/missing-file.ts'
import { accusedWords, honestAccount, nameOfIntern, partnerWords, sawTheft } from '../../story/words.ts'
import type { Pose } from '../figures/pose.ts'
import type { Beat, Place, Shot } from './film.ts'

/** A beat in the real rooms, filmed where the interns stand. */
export type LiveBeat = Beat & {
  poses?: Partial<Record<InternId, Pose>>
  healHeldBy?: InternId
  /** Somebody walks up to where they really are while the beat lasts. */
  walks?: { id: InternId; from: Point }
  /** Who turns to whom. */
  looks?: Partial<Record<InternId, InternId>>
  /** Where bystanders stand in the picture when they would be in its way. */
  places?: Partial<Record<InternId, Point>>
}

const holdsOut: Pose = { spine_04: [0.05, 0.08, 0], upperarm_r: [-0.95, 0, 0.1], lowerarm_r: [-0.62, 0, 0] }
const keeps: Pose = { upperarm_r: [-0.35, 0, 0.12], lowerarm_r: [-1.65, 0.5, 0] }
const takes: Pose = { spine_04: [0.08, 0.1, 0], upperarm_r: [-1.05, 0, 0.1], lowerarm_r: [-0.45, 0, 0] }
const looksDown: Pose = { head: [0.24, 0, 0] }
const points: Pose = { spine_04: [0.04, 0.1, 0], upperarm_r: [-1.35, 0, 0.1], lowerarm_r: [-0.12, 0, 0] }
const refuses: Pose = { head: [0.02, -0.3, 0], upperarm_l: [-0.3, 0, -0.1], lowerarm_l: [-0.7, -0.6, 0] }

const headHeight = 1.42
const cameraHeight = 1.52
/** How much taller somebody is than the others. */
const extraHeight: Partial<Record<InternId, number>> = { aaron: 0.13 }
const roomForCamera = 0.16
const beside = (way: Point, side: number): Point => ({ x: -way.z * side, z: way.x * side })
const up = ({ x, z }: Point, y: number): Place => [x, y, z]

/** How far a camera can go from here before something solid stops it. */
function reach(state: GameState, from: Point, to: Point): Point {
  const { standing } = barriersAlong(from, from, barriersFor(state))!
  for (let step = 24; step > 0; step--) {
    const place = add(from, scale({ x: to.x - from.x, z: to.z - from.z }, step / 24))
    if (!standing.some(box => segmentTouches(from, place, box, roomForCamera))) return place
  }
  return from
}

/** Lamps and screens on the counters reach up to a face. They stand where `plans/ground.ts` puts them. */
const onCounters: readonly Point[] = [
  { x: 9.6, z: 5.1 }, { x: 15.8, z: 0.5 }, { x: 5.6, z: 17.1 },
  { x: 6.6, z: 5 }, { x: 8.2, z: 5 }, { x: 3.6, z: 17 }, { x: 7.7, z: 17 },
]
const around = ({ x, z }: Point, half: number) => ({ minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half })

/** Whether a camera here sees somebody, with no wall and nobody else in the way. */
function isInView(state: GameState, from: Point, of: Point): boolean {
  const boxes = barriersAlong(from, of, barriersFor(state))
  if (!boxes || boxes.tall.some(box => segmentTouches(from, of, box, 0.05))) return false
  if (onCounters.some(thing => segmentTouches(from, of, around(thing, 0.26)))) return false
  return !Object.values(state.interns).some(({ position: { x, z }, outcome }) =>
    outcome !== 'escaped' && distance({ x, z }, of) > 0.1 && segmentTouches(from, of, around({ x, z }, 0.24)))
}
const turned = ({ x, z }: Point, by: number): Point => ({ x: x * Math.cos(by) + z * Math.sin(by), z: z * Math.cos(by) - x * Math.sin(by) })

/** Somebody's face, over the shoulder of whoever they talk to, or from nearer by when that is blocked. */
function faceShot(state: GameState, of: Point, to: Point, closer = 0): Shot {
  const way = direction(to, of)
  const near = (by: number) => reach(state, of, add(of, scale(turned(way, by), -1.25)))
  const places = [
    ...[1, -1].map(side => reach(state, to, add(to, beside(way, side * 0.46)))).filter(place => distance(place, to) > 0.3),
    ...[0.3, -0.3, 0.8, -0.8, 1.3, -1.3].map(near).filter(place => distance(place, of) > 0.9),
  ]
  const base = places.find(place => distance(place, of) < 5 && isInView(state, place, of)) ?? near(0.3)
  const metres = distance(base, of)
  const from = add(base, scale(direction(base, of), Math.min(closer, Math.max(0, metres - 1.1))))
  const who = Object.values(state.interns).find(({ position }) => position === of)
  const extra = (who && extraHeight[who.id]) ?? 0
  return { from: up(from, cameraHeight + extra), at: up(of, headHeight + extra), fov: Math.max(24, 40 - distance(from, of) * 5), width: 0.72 }
}
/** Both of them. A tall screen looks along the two instead of across. */
function pairShot(state: GameState, one: Point, other: Point, aspect: number): Shot {
  const way = direction(one, other)
  const middle = midpoint(one, other)
  const metres = distance(one, other)
  const places = [1, -1].map(side => aspect < 1
    ? reach(state, one, add(one, add(scale(way, -1.3), beside(way, side * 0.75))))
    : reach(state, middle, add(middle, add(scale(way, -0.35), beside(way, side * (metres * 0.55 + 1.7))))))
  const from = places
    .filter(place => distance(place, middle) >= 1.2 && [one, middle, other].every(point => isInView(state, place, point)))
    .toSorted((left, right) => distance(right, middle) - distance(left, middle))[0]
  if (!from) return faceShot(state, other, one)
  return { from: up(from, 1.6), at: up(middle, 1.18), fov: 38, width: aspect < 1 ? 1.7 : metres + 0.8 }
}

const pushIn = (shot: Shot): Shot => {
  const step = (axis: 0 | 1 | 2) => shot.from[axis] + (shot.at[axis] - shot.from[axis]) * 0.1
  return { ...shot, from: [step(0), step(1), step(2)] }
}

const bystander = { nearerThan: 0.85, standsBack: 1.15, apart: 0.7 }

/** Everybody close enough to seem part of a talk between two others takes a few steps back, for the picture only. */
function makeRoom(state: GameState, one: InternId, other: InternId): Partial<Record<InternId, Point>> {
  const places: Partial<Record<InternId, Point>> = {}
  const from = state.interns[one].position
  const to = state.interns[other].position
  const { tall } = barriersFor(state)
  const fromTalk = (place: Point) => {
    const [along, metres] = [direction(from, to), distance(from, to)]
    const share = Math.min(metres, Math.max(0, (place.x - from.x) * along.x + (place.z - from.z) * along.z))
    return distance(place, add(from, scale(along, share)))
  }
  for (const { id, position, outcome } of Object.values(state.interns)) {
    if (id === one || id === other || outcome || fromTalk(position) >= bystander.nearerThan) continue
    const others = Object.values(state.interns).filter(each => each.id !== id && each.outcome !== 'escaped')
      .map(each => places[each.id] ?? each.position)
    const middle = midpoint(from, to)
    const steps = [1.4, 1.8, 2.3].flatMap(metres =>
      Array.from({ length: 16 }, (_, index) => reach(state, middle, add(middle, scale(turned({ x: 0, z: 1 }, (index / 16) * Math.PI * 2), metres)))))
    const place = steps
      .filter(each => fromTalk(each) >= bystander.standsBack && others.every(someone => distance(each, someone) >= bystander.apart) &&
        !tall.some(box => segmentTouches(position, each, box, 0.05)))
      .toSorted((left, right) => distance(left, position) - distance(right, position))[0]
    if (place) places[id] = place
  }
  return places
}

function placed(state: GameState, places: LiveBeat['places'] = {}): GameState {
  const interns = { ...state.interns }
  for (const [id, position] of Object.entries(places) as [InternId, Point][]) interns[id] = { ...interns[id], gait: 'still', position: { ...position } }
  return { ...state, interns }
}

/** The round as a beat shows it. The rules never see these turns and steps. */
export function stageRound(state: GameState, { looks, walks, places }: LiveBeat, share: number): GameState {
  const interns = placed(state, places).interns
  for (const [id, target] of Object.entries(looks ?? {}) as [InternId, InternId][])
    interns[id] = { ...interns[id], gait: 'still', facing: facingOf(direction(interns[id].position, interns[target].position)) }
  if (walks) {
    const { position } = interns[walks.id]
    interns[walks.id] = { ...interns[walks.id], position: add(walks.from, scale({ x: position.x - walks.from.x, z: position.z - walks.from.z }, share)) }
  }
  return { ...state, interns }
}

type Terms = NonNullable<GameState['offer']['terms']>

function filmOffer(state: GameState, terms: Terms, aspect: number): LiveBeat[] {
  const { nia } = state.interns
  const offerer = state.interns[terms.offeredBy]
  const speaker = nameOfIntern[offerer.id]
  const [here, there] = [nia.position, offerer.position]
  const holding = { healHeldBy: offerer.id, poses: { [offerer.id]: holdsOut } }
  const looks = { nia: offerer.id, [offerer.id]: 'nia' as const }
  const beats: LiveBeat[] = [
    { shot: pairShot(state, here, there, aspect), to: pushIn(pairShot(state, here, there, aspect)), speaker, line: `${nameOfIntern[terms.accused]} took a heal.` },
    { ...holding, shot: faceShot(state, there, here), speaker, line: 'I have a spare.' },
    { ...holding, shot: faceShot(state, there, here), to: faceShot(state, there, here, 0.45), speaker, line: "Say you saw it happen, and it's yours." },
    {
      ...holding, poses: { ...holding.poses, nia: looksDown }, shot: faceShot(state, here, there), to: faceShot(state, here, there, 0.3),
      speaker: 'Nia, thinking', line: sawTheft(state, terms) ? `I saw who took it. It was ${speaker}.` : "I didn't see that.",
    },
  ]
  for (const beat of beats) beat.looks = looks
  return beats
}

function filmWitness(state: GameState, terms: Terms, aspect: number): LiveBeat[] {
  const offerer = state.interns[terms.offeredBy]
  const witness = state.interns[terms.witness!]
  const { nia } = state.interns
  const speaker = nameOfIntern[offerer.id]
  return [
    {
      looks: { nia: witness.id, [offerer.id]: witness.id, [witness.id]: offerer.id },
      shot: pairShot(state, offerer.position, witness.position, aspect), to: pushIn(pairShot(state, offerer.position, witness.position, aspect)),
      speaker: nameOfIntern[witness.id], line: `${speaker}, why did you take the heal? I watched you do it.`, poses: { [witness.id]: points }, healHeldBy: offerer.id,
    },
    {
      shot: faceShot(state, offerer.position, nia.position), to: faceShot(state, offerer.position, nia.position, 0.3),
      looks: { nia: offerer.id, [offerer.id]: 'nia', [witness.id]: offerer.id },
      speaker, line: 'That is not what happened. Nia, back me up.', poses: { [offerer.id]: keeps }, healHeldBy: offerer.id,
    },
  ]
}

/** Who leaves with the heal, and whether anybody stands by Nia. It only shows what the rules decided. */
function filmAnswer(state: GameState, terms: Terms, aspect: number): LiveBeat[] {
  const { nia } = state.interns
  const { choice } = state.offer
  const offerer = state.interns[terms.offeredBy]
  const speaker = nameOfIntern[offerer.id]
  const [here, there] = [nia.position, offerer.position]
  const onNia = { shot: faceShot(state, here, there), to: faceShot(state, here, there, 0.3) }
  const onOfferer = { shot: faceShot(state, there, here), to: faceShot(state, there, here, 0.3) }
  const both = pairShot(state, here, there, aspect)
  const isLie = choice === 'back-accusation'
  const isGiven = isLie || (choice === 'limited-account' && terms.witnessHasSpoken)
  const helper = !isLie && terms.witnessHasSpoken && terms.witness ? state.interns[terms.witness] : undefined
  const kept = { healHeldBy: offerer.id, poses: { [offerer.id]: keeps } }

  const beats: LiveBeat[] = []
  if (isLie) beats.push({ ...kept, ...onNia, speaker: 'Nia', line: `I saw ${nameOfIntern[terms.accused]} take it.` })
  if (choice === 'limited-account')
    beats.push({ ...kept, ...onNia, speaker: 'Nia', line: honestAccount(terms, sawTheft(state, terms)) })
  if (isGiven) {
    beats.push(
      { shot: both, healHeldBy: offerer.id, poses: { [offerer.id]: holdsOut, nia: takes }, speaker, line: isLie ? "Good. That's all you had to say." : 'Fine. Take it. We are done here.' },
      { ...onNia, healHeldBy: 'nia', poses: { nia: { ...keeps, ...looksDown } }, seconds: 2.6 },
    )
  } else {
    if (choice === 'walk-away') beats.push({ ...onNia, healHeldBy: offerer.id, poses: { nia: refuses, [offerer.id]: holdsOut }, seconds: 1.8 })
    beats.push({ ...kept, ...onOfferer, speaker, line: choice === 'limited-account' ? 'Then I have nothing for you.' : 'Suit yourself. I am keeping it.' })
  }
  if (helper && choice === 'limited-account' && !helper.outcome && distance(helper.position, here) < 7)
    beats.push({ shot: faceShot(state, helper.position, here), speaker: nameOfIntern[helper.id], line: 'You said what you saw. I will remember that.' })
  const looks = { nia: offerer.id, [offerer.id]: 'nia' as const, ...(helper && { [helper.id]: 'nia' as const }) }
  for (const beat of beats) beat.looks = looks
  return beats
}

/** Nia tells the accused what is being said, and what she can say herself. */
function filmAccused(state: GameState, terms: Terms, aspect: number): LiveBeat[] {
  const { nia } = state.interns
  const accused = state.interns[terms.accused]
  const speaker = nameOfIntern[accused.id]
  const [here, there] = [nia.position, accused.position]
  const words = accusedWords(terms, sawTheft(state, terms))
  // Nia speaks first, so hers is the face to show when the two do not fit in one shot.
  const both = pairShot(state, there, here, aspect)
  const looks = { nia: accused.id, [accused.id]: 'nia' as const }
  return [
    { looks, shot: both, to: pushIn(both), speaker: 'Nia', line: words.news },
    { looks, shot: faceShot(state, there, here), to: faceShot(state, there, here, 0.3), speaker, line: words.reply },
    { looks, shot: faceShot(state, here, there), to: faceShot(state, here, there, 0.3), speaker: 'Nia', line: words.account },
    { looks, shot: faceShot(state, there, here, 0.3), speaker, line: words.thanks },
  ]
}

/** Somebody else agrees to stand with the accused. */
function filmPartner(state: GameState, terms: Terms, partnerId: InternId, aspect: number): LiveBeat[] {
  const { nia } = state.interns
  const accused = state.interns[terms.accused]
  const partner = state.interns[partnerId]
  const words = partnerWords(accused.id)
  // Too far apart for one picture, whoever answers gets it.
  const isClose = distance(accused.position, partner.position) <= 3.5
  const both = isClose ? pairShot(state, accused.position, partner.position, aspect) : faceShot(state, partner.position, accused.position)
  return [
    {
      looks: { nia: partnerId, [partnerId]: 'nia', [accused.id]: partnerId }, speaker: 'Nia', line: words.request,
      shot: faceShot(state, nia.position, partner.position), to: faceShot(state, nia.position, partner.position, 0.3),
    },
    {
      looks: { nia: partnerId, [partnerId]: accused.id, [accused.id]: partnerId },
      shot: both, to: pushIn(both), speaker: nameOfIntern[partnerId], line: words.reply,
    },
    {
      looks: { nia: accused.id, [partnerId]: accused.id, [accused.id]: 'nia' },
      shot: faceShot(state, accused.position, nia.position), speaker: nameOfIntern[accused.id], line: words.thanks,
    },
  ]
}

/** From behind Nia, whoever follows the sound walks past. */
function filmCover(state: GameState): LiveBeat[] | undefined {
  const { nia } = state.interns
  const searcher = Object.values(state.interns)
    .filter(({ id, mood, outcome }) => id !== 'nia' && !outcome && (mood === 'investigating' || mood === 'searching'))
    .toSorted((one, other) => distance(one.position, nia.position) - distance(other.position, nia.position))[0]
  if (!searcher) return undefined
  const heading = { x: Math.sin(searcher.facing), z: Math.cos(searcher.facing) }
  const from = reach(state, searcher.position, add(searcher.position, scale(heading, -2.6)))
  const way = direction(nia.position, searcher.position)
  const behind = [1, -1].map(side => reach(state, nia.position, add(nia.position, add(scale(way, -0.9), beside(way, side * 0.45)))))
    .toSorted((left, right) => distance(right, nia.position) - distance(left, nia.position))[0]!
  const shot: Shot = { from: up(behind, 1.25), at: up(from, 1.15), fov: 38, width: 1.4 }
  return [
    { shot, to: { ...shot, at: up(searcher.position, 1.15) }, walks: { id: searcher.id, from }, seconds: 3.4 },
    { shot: faceShot(state, nia.position, searcher.position), speaker: 'Nia, thinking', line: `${nameOfIntern[searcher.id]} went after the sound. Not me.` },
  ]
}

export function filmLive(scene: string, round: GameState, aspect: number): LiveBeat[] | undefined {
  if (scene === coverScene) return filmCover(round)
  const { terms, partner } = round.offer
  if (!terms) return undefined
  const talksTo = scene === accusedScene ? terms.accused : scene === partnerScene && partner ? partner : terms.offeredBy
  const places = makeRoom(round, 'nia', talksTo)
  const beats = filmTalk(scene, placed(round, places), terms, aspect)
  for (const beat of beats ?? []) beat.places = places
  return beats
}

function filmTalk(scene: string, state: GameState, terms: Terms, aspect: number): LiveBeat[] | undefined {
  if (scene === offerScene) return filmOffer(state, terms, aspect)
  if (scene === witnessScene && terms.witness) return filmWitness(state, terms, aspect)
  if (scene === accusedScene) return filmAccused(state, terms, aspect)
  if (scene === partnerScene && state.offer.partner) return filmPartner(state, terms, state.offer.partner, aspect)
  if (scene === answerScene) return filmAnswer(state, terms, aspect)
  return undefined
}
