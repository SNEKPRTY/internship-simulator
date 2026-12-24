import * as THREE from 'three/webgpu'
import { causes, handoffLog, hasMotherWritten, timeOf, type Memory, type Page } from '../../story/memory.ts'

const paper = '#e6e8e0'
const ink = '#17211d'
const soft = '#4c5952'
const pen = '#2744a0'
const font = (weight: number, size: number) => `${weight} ${size}px Archivo, system-ui, sans-serif`

type Pen = CanvasRenderingContext2D
type Size = readonly [width: number, height: number]

/** A flat thing with writing on it. Its texture is only drawn again when what it says changes. */
export type Sheet = { mesh: THREE.Mesh; size: Size; write(memory: Memory): void; dispose(): void }

export function openSheet(size: Size, pixels: number, draw: (pen: Pen, width: number, height: number, memory: Memory) => void, glows = false): Sheet {
  const canvas = document.createElement('canvas')
  canvas.width = pixels
  canvas.height = Math.round((pixels * size[1]) / size[0])
  const context = canvas.getContext('2d')!
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const material = glows ? new THREE.MeshBasicMaterial({ map }) : new THREE.MeshLambertMaterial({ map })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...size), material)
  mesh.receiveShadow = !glows
  return {
    mesh, size,
    write(memory) {
      context.save()
      draw(context, canvas.width, canvas.height, memory)
      context.restore()
      map.needsUpdate = true
    },
    dispose() {
      map.dispose()
      material.dispose()
      mesh.geometry.dispose()
    },
  }
}

function blank(to: Pen, width: number, height: number, colour = paper) {
  to.fillStyle = colour
  to.fillRect(0, 0, width, height)
  to.textBaseline = 'alphabetic'
}
function write(to: Pen, text: string, x: number, y: number, style: string, colour = ink) {
  to.font = style
  to.fillStyle = colour
  to.fillText(text, x, y)
}
function rule(to: Pen, x: number, y: number, width: number, thick = 3, colour = ink) {
  to.fillStyle = colour
  to.fillRect(x, y, width, thick)
}
/** A pen mark, drawn as a hand would. */
function tick(to: Pen, x: number, y: number, size: number) {
  to.strokeStyle = pen
  to.lineWidth = size / 6
  to.lineCap = to.lineJoin = 'round'
  to.beginPath()
  to.moveTo(x, y)
  to.lineTo(x + size * 0.35, y + size * 0.4)
  to.lineTo(x + size, y - size * 0.6)
  to.stroke()
}
function wrap(to: Pen, text: string, width: number): string[] {
  const lines = ['']
  for (const word of text.split(' ')) {
    const longer = `${lines.at(-1)} ${word}`.trim()
    if (to.measureText(longer).width > width && lines.at(-1)) lines.push(word)
    else lines[lines.length - 1] = longer
  }
  return lines
}

/** Where a thing to press lies on its sheet, as shares from the top left. */
export type Spot = { left: number; top: number; width: number; height: number }
export const rowSpot = (index: number): Spot => ({ left: 0.03, top: 0.175 + index * 0.2, width: 0.94, height: 0.195 })
export const causeSpot = (index: number): Spot => ({ left: 0.05, top: 0.36 + index * 0.2, width: 0.9, height: 0.19 })
export const sendSpots: readonly Spot[] = [
  { left: 0.05, top: 0.6, width: 0.32, height: 0.24 }, { left: 0.4, top: 0.6, width: 0.55, height: 0.24 },
]

export const openLog = () => openSheet([0.42, 0.33], 1200, (to, width, height, { read }) => {
  blank(to, width, height)
  write(to, 'Handoff log: Harlan file', 54, 100, font(780, 66))
  handoffLog.forEach(({ id, time, who, note }, index) => {
    const top = rowSpot(index).top * height
    rule(to, 54, top, width - 108, index ? 2 : 5, index ? '#8d968e' : ink)
    write(to, time, 60, top + 74, font(500, 56))
    write(to, who, 320, top + 74, font(780, 56), id === 'blank' ? soft : ink)
    write(to, note, 60, top + 146, font(430, 52), soft)
    if (read.includes(id)) tick(to, width - 150, top + 70, 66)
  })
})

export const openReport = () => openSheet([0.42, 0.33], 1200, (to, width, height, { step }) => {
  const isUnknown = step !== 'log' && step !== 'cause'
  blank(to, width, height)
  write(to, 'Incident report: Harlan file', 54, 100, font(780, 66))
  rule(to, 54, 140, width - 108, 5)
  write(to, 'Cause', 60, 250, font(780, 64))
  if (isUnknown) {
    to.save()
    to.translate(330, 258)
    to.rotate(-0.03)
    write(to, 'Unknown', 0, 0, `italic ${font(600, 88)}`, pen)
    to.restore()
  }
  rule(to, 300, 280, width - 360, 2)
  causes.forEach(({ id, label }, index) => {
    const middle = (causeSpot(index).top + causeSpot(index).height / 2) * height
    to.strokeStyle = ink
    to.lineWidth = 5
    to.strokeRect(84, middle - 32, 64, 64)
    if (isUnknown && id === 'unknown') tick(to, 94, middle, 66)
    write(to, label, 200, middle + 22, font(560, 64))
  })
})

export const openPage = ({ date, title }: Page) => openSheet([0.2, 0.26], 420, (to, width, height) => {
  blank(to, width, height)
  write(to, date, 32, 80, font(780, 60), pen)
  to.font = font(640, 58)
  const lines = wrap(to, title, width - 60)
  lines.forEach((line, index) => write(to, line, 32, 158 + index * 62, font(640, 58)))
  for (let y = 190 + lines.length * 62; y < height - 30; y += 32) rule(to, 32, y, (width - 64) * (y % 5 ? 1 : 0.7), 8, '#b9c0b6')
})

/** The computer, with the message that Nia does not want to send. */
export const openMonitor = () => openSheet([0.52, 0.31], 1200, (to, width, height, { step, reply }) => {
  const isAsking = step === 'ask'
  const isSent = step === 'done'
  blank(to, width, height, isAsking || isSent ? '#dfe5e2' : '#0d1a22')
  if (!isAsking && !isSent) {
    write(to, 'Harlan', 60, 120, font(700, 70), '#4e7484')
    for (let line = 0; line < 9; line++) rule(to, 60, 180 + line * 56, 380 + ((line * 337) % 640), 16, '#24414e')
    return
  }
  to.fillStyle = '#20343a'
  to.fillRect(0, 0, width, 110)
  write(to, isSent ? 'Priya' : 'Message to Priya', 54, 78, font(700, 62), '#fff')
  const bubble = (text: string, x: number, y: number, wide: number, fill: string, colour: string) => {
    to.font = font(520, 54)
    const lines = wrap(to, text, wide - 70)
    to.fillStyle = fill
    to.beginPath()
    to.roundRect(x, y, wide, lines.length * 66 + 54, 22)
    to.fill()
    lines.forEach((line, index) => write(to, line, x + 35, y + 78 + index * 66, font(520, 54), colour))
  }
  bubble("I'm rebuilding the Harlan file. Can you take half of what's left?", isSent ? 200 : 50, 150, width - 250, isSent ? pen : '#fff', isSent ? '#fff' : ink)
  if (isSent) return bubble(reply, 50, 400, width - 250, '#fff', ink)
  sendSpots.forEach(({ left, top, width: wide, height: high }, index) => {
    to.fillStyle = index ? '#c5cfca' : pen
    to.beginPath()
    to.roundRect(left * width, top * height, wide * width, high * height, 14)
    to.fill()
    write(to, index ? 'One more page alone' : 'Send it', left * width + 36, (top + high / 2) * height + 20, font(680, 56), index ? ink : '#fff')
  })
}, true)

export const openPhone = () => openSheet([0.08, 0.16], 300, (to, width, height, memory) => {
  const isLit = hasMotherWritten(memory)
  blank(to, width, height, isLit ? '#1c2b38' : '#060809')
  if (!isLit) return
  write(to, timeOf(memory), 40, 120, font(600, 54), '#dce8ee')
  to.fillStyle = '#eef3f2'
  to.beginPath()
  to.roundRect(20, 190, width - 40, 190, 18)
  to.fill()
  write(to, 'Mom', 42, 244, font(780, 44))
  to.font = font(480, 33)
  wrap(to, 'Can I give away my shift next Saturday, baby?', width - 90).forEach((line, index) =>
    write(to, line, 42, 290 + index * 36, font(480, 33)))
}, true)

/** The last page of somebody else's work, with nobody's name on it. */
export const openLastPage = () => openSheet([0.2, 0.26], 700, (to, width, height) => {
  blank(to, width, height)
  write(to, 'Page 4 of 4', 54, 110, font(780, 60))
  for (let y = 170; y < height * 0.6; y += 44) rule(to, 54, y, (width - 108) * (y % 3 ? 1 : 0.6), 10, '#b9c0b6')
  write(to, 'Handed over by', 54, height * 0.75, font(600, 52), soft)
  rule(to, 54, height * 0.88, width - 108, 4)
})

/** Nia's own month. Every Saturday is taken. */
export const openCalendar = () => openSheet([0.52, 0.31], 1200, (to, width, height) => {
  blank(to, width, height, '#dfe5e2')
  to.fillStyle = '#20343a'
  to.fillRect(0, 0, width, 100)
  write(to, 'Nia Brooks: my shifts', 54, 72, font(700, 58), '#fff')
  const [across, down] = [(width - 80) / 7, (height - 180) / 4]
  for (const [column, name] of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].entries())
    write(to, name, 54 + column * across, 148, font(700, 38), column === 5 ? pen : soft)
  for (let day = 0; day < 28; day++) {
    const [column, row] = [day % 7, Math.floor(day / 7)]
    const [x, y] = [40 + column * across, 165 + row * down]
    to.fillStyle = column === 5 ? pen : column < 5 ? '#c3cec9' : '#eef2ef'
    to.fillRect(x + 4, y + 4, across - 8, down - 8)
    write(to, `${day + 1}`, x + 18, y + 48, font(650, 36), column === 5 ? '#fff' : ink)
    if (column === 5) write(to, 'Work', x + 18, y + 94, font(750, 40), '#fff')
  }
}, true)

export const openClock = (time?: string) => openSheet([0.17, 0.06], 340, (to, width, height, memory) => {
  blank(to, width, height, '#050807')
  to.textAlign = 'center'
  write(to, time ?? timeOf(memory), width / 2, 84, font(700, 72), '#8fd6c0')
}, true)
