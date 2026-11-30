import { useState } from 'react'
import { corners, itemFootprints, type Item } from '../model'
import type { PlanViewBox, PlanViewport } from './planViewport'

const FONT_SIZE = 11
const LINE_HEIGHT = 15

export function planLabelColor(background: string) {
  const [red, green, blue] = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(background.slice(offset, offset + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue
  return luminance > 0.179 ? '#000' : '#fff'
}

type LabelBox = { x: number; y: number; width: number; height: number }
type Footprint = ReturnType<typeof itemFootprints>[number]

function overlaps(a: LabelBox, b: LabelBox) {
  return (
    Math.abs(a.x - b.x) * 2 < a.width + b.width + 6 &&
    Math.abs(a.y - b.y) * 2 < a.height + b.height + 6
  )
}

function coversCenter(footprint: Footprint, center: Footprint) {
  const dx = center.x - footprint.x
  const dz = center.z - footprint.z
  const radius = (footprint.width + footprint.depth) / 2
  if (Math.abs(dx) >= radius || Math.abs(dz) >= radius) return false
  const angle = (footprint.rotation * Math.PI) / 180
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return (
    Math.abs(dx * cos - dz * sin) < footprint.width / 2 &&
    Math.abs(dx * sin + dz * cos) < footprint.depth / 2
  )
}

function wrapName(name: string, maxWidth: number, measure: (text: string) => number) {
  const lines: string[] = []
  let line = ''
  for (const word of name.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (measure(next) <= maxWidth) {
      line = next
      continue
    }
    if (line) lines.push(line)
    line = ''
    for (const letter of word) {
      if (line && measure(line + letter) > maxWidth) {
        lines.push(line)
        line = ''
      }
      line += letter
    }
  }
  if (line) lines.push(line)
  return lines
}

export default function PlanFurnitureLabels({
  items,
  selected,
  box,
  viewport,
  scale,
}: {
  items: Item[]
  selected?: Item
  box: PlanViewBox
  viewport: PlanViewport
  scale: number
}) {
  const [context] = useState(() => {
    const context = document.createElement('canvas').getContext('2d')
    if (context) context.font = `500 ${FONT_SIZE}px system-ui`
    return context
  })
  const measure = (text: string) => context?.measureText(text).width ?? text.length * FONT_SIZE
  const offsetX = (viewport.width - box[2] * scale) / 2 - box[0] * scale
  const offsetY = (viewport.height - box[3] * scale) / 2 - box[1] * scale
  const minY = Math.min(viewport.top, viewport.height / 3)
  const maxY = viewport.height - Math.min(viewport.bottom, viewport.height / 3)
  const toPlanX = (x: number) => (x - offsetX) / scale
  const toPlanY = (y: number) => (y - offsetY) / scale

  let selection: { lines: string[]; bounds: LabelBox } | undefined
  const occupied: LabelBox[] = []
  if (selected) {
    const footprint = itemFootprints(selected)[0]
    const lines = wrapName(selected.name, Math.max(1, Math.min(232, viewport.width - 40)), measure)
    const width = Math.max(0, ...lines.map(measure)) + 24
    const height = lines.length * LINE_HEIGHT + 6
    const x = Math.min(
      viewport.width - 8 - width / 2,
      Math.max(8 + width / 2, footprint.x * scale + offsetX),
    )
    const edges = corners(selected).map(([, z]) => z * scale + offsetY)
    const above = Math.min(...edges) - 9 - height / 2
    const below = Math.max(...edges) + 9 + height / 2
    const top = minY + height / 2
    const bottom = maxY - height / 2
    const y =
      above >= top && above <= bottom
        ? above
        : below >= top && below <= bottom
          ? below
          : Math.min(bottom, Math.max(top, footprint.z * scale + offsetY))
    const bounds = { x, y, width, height }
    selection = { lines, bounds }
    occupied.push(bounds)
  }

  const labels: { item: Item; bounds: LabelBox }[] = []
  const higherFootprints: Footprint[] = []
  for (const item of [...items].reverse()) {
    const footprints = itemFootprints(item)
    const footprint = footprints[0]
    const higherCount = higherFootprints.length
    higherFootprints.push(...footprints)
    if (item.id === selected?.id || item.kind === 'bed') continue
    const angle = (footprint.rotation * Math.PI) / 180
    const cos = Math.abs(Math.cos(angle))
    const sin = Math.abs(Math.sin(angle))
    const width = measure(item.name) + 6
    const height = LINE_HEIGHT + 4
    if (
      width * cos + height * sin > footprint.width * scale ||
      width * sin + height * cos > footprint.depth * scale
    )
      continue
    const x = footprint.x * scale + offsetX
    const y = footprint.z * scale + offsetY
    const bounds = { x, y, width, height }
    if (
      x - width / 2 < 0 ||
      x + width / 2 > viewport.width ||
      y - height / 2 < minY ||
      y + height / 2 > maxY ||
      occupied.some((other) => overlaps(other, bounds)) ||
      higherFootprints.some((other, index) => index < higherCount && coversCenter(other, footprint))
    )
      continue
    occupied.push(bounds)
    labels.push({ item, bounds })
  }

  return (
    <g
      className="plan-furniture-labels"
      pointerEvents="none"
      fontSize={FONT_SIZE / scale}
      textAnchor="middle"
      dominantBaseline="central"
    >
      {labels.map(({ item, bounds }) => (
        <text
          key={item.id}
          className="item-plan-label"
          x={toPlanX(bounds.x)}
          y={toPlanY(bounds.y)}
          fill={planLabelColor(item.color)}
        >
          {item.name}
        </text>
      ))}
      {selection && (
        <g className="selected-plan-label">
          <rect
            x={toPlanX(selection.bounds.x - selection.bounds.width / 2)}
            y={toPlanY(selection.bounds.y - selection.bounds.height / 2)}
            width={selection.bounds.width / scale}
            height={selection.bounds.height / scale}
            rx={5 / scale}
            vectorEffect="non-scaling-stroke"
          />
          <text aria-label={selected?.name}>
            {selection.lines.map((line, index) => (
              <tspan
                key={index}
                x={toPlanX(selection.bounds.x)}
                y={toPlanY(
                  selection.bounds.y + (index - (selection.lines.length - 1) / 2) * LINE_HEIGHT,
                )}
              >
                {line}
              </tspan>
            ))}
          </text>
        </g>
      )}
    </g>
  )
}
