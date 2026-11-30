import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import {
  roomOutline,
  type Point,
  type Item,
  type Opening,
  corners,
  localItemOutline,
  sectionalDimensions,
  doorClearance,
  doorLeaf,
  formatDimension,
  wallAngle,
  wallBlocks,
  wallPoint,
  type Unit,
} from './model'
import { projectToWall, snapBuildingPoint } from './building'
import type { DrawingProps } from './BuildPanel'
import { canColorRoom } from './finishes'
import type { SceneProps } from './Scene'
import FurniturePlanSymbol from './FurniturePlanSymbol'
import PlanFurnitureLabels, { planLabelColor } from './editor/PlanLabels'
import {
  fitPlanViewBox,
  planFitBounds,
  type PlanViewport,
  type PlanViewBox,
} from './editor/planViewport'
import { openingCenterFromDrag } from './editor/openingManipulation'
import {
  moveFromDrag,
  resizeFromDrag,
  RESIZE_HANDLES,
  type ResizeHandle,
} from './editor/itemManipulation'

export default function Plan2D(
  props: SceneProps & { unit: Unit; showClearance: boolean; drawing?: DrawingProps },
) {
  const svg = useRef<SVGSVGElement>(null)
  const latest = useRef(props)
  latest.current = props
  const selectedItem = props.plan.items.find((item) => item.id === props.selected)
  const [dragging, setDragging] = useState(false)
  const [viewport, setViewport] = useState<PlanViewport>({ width: 0, height: 0, top: 0, bottom: 0 })
  const [fitBounds, setFitBounds] = useState(() => planFitBounds(props.plan, props.roomId))
  const [manualBox, setManualBox] = useState<PlanViewBox | null>(null)
  const fittedBox = fitPlanViewBox(fitBounds, viewport)
  const box = manualBox ?? fittedBox
  const scale = Math.min(viewport.width / box[2], viewport.height / box[3])
  const handleSize = scale > 0 ? 10 / scale : 5
  const orderedItems = [...props.plan.items].sort(
    (a, b) => a.elevation + a.height - b.elevation - b.height,
  )
  const [anchor, setAnchor] = useState<Point | null>(null),
    [preview, setPreview] = useState<Point | null>(null)
  const drawDown = useRef<{ point: Point; x: number; y: number; fresh: boolean } | null>(null)
  useEffect(() => {
    setAnchor(null)
    setPreview(null)
  }, [props.drawing?.tool, props.fitKey])
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAnchor(null)
        setPreview(null)
        props.drawing?.onCancel()
      }
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [props.drawing])
  const building = props.drawing && props.drawing.tool !== 'select'
  function drawPoint(clientX: number, clientY: number, shift = false): Point {
    const p = location(clientX, clientY),
      raw: Point = [p.x, p.y]
    if (shift && anchor) {
      const angle =
          (Math.round(Math.atan2(raw[1] - anchor[1], raw[0] - anchor[0]) / (Math.PI / 4)) *
            Math.PI) /
          4,
        len = Math.hypot(raw[0] - anchor[0], raw[1] - anchor[1])
      raw[0] = anchor[0] + Math.cos(angle) * len
      raw[1] = anchor[1] + Math.sin(angle) * len
    }
    const tolerance = handleSize
    return snapBuildingPoint(raw, props.plan.walls, props.snap ? 1 : 0.01, tolerance)
  }
  function finishDraw(from: Point, to: Point) {
    if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 6) return
    if (props.drawing?.tool === 'rectangle') {
      if (Math.abs(to[0] - from[0]) < 12 || Math.abs(to[1] - from[1]) < 12) return
      props.drawing.onDraw([
        [from, [to[0], from[1]]],
        [[to[0], from[1]], to],
        [to, [from[0], to[1]]],
        [[from[0], to[1]], from],
      ])
      setAnchor(null)
      setPreview(null)
    } else {
      props.drawing?.onDraw([[from, to]])
      setAnchor(to)
      setPreview(to)
    }
  }
  const drag = useRef<{
    item?: Item
    opening?: Opening
    handle?: ResizeHandle
    startX: number
    startZ: number
    clientX: number
    clientY: number
    pointer: number
    moved?: boolean
  } | null>(null)
  function endDrag(pointer?: number) {
    const d = drag.current
    if (!d || (pointer !== undefined && pointer !== d.pointer)) return
    drag.current = null
    setDragging(false)
    if (svg.current?.hasPointerCapture(d.pointer)) svg.current.releasePointerCapture(d.pointer)
    if (d.item || d.opening) latest.current.onDragEnd()
  }
  useEffect(() => {
    const blur = () => endDrag()
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('blur', blur)
      endDrag()
    }
  }, [])
  useEffect(() => {
    endDrag()
  }, [props.tool, building, props.fitKey])
  useEffect(() => {
    if (drag.current?.item && (drag.current.item.id !== selectedItem?.id || selectedItem.locked))
      endDrag()
  }, [selectedItem?.id, selectedItem?.locked])
  useEffect(() => {
    if (drag.current?.opening && drag.current.opening.id !== props.selected) endDrag()
  }, [props.selected])
  useLayoutEffect(() => {
    setFitBounds(planFitBounds(latest.current.plan, props.roomId))
    setManualBox(null)
    const element = svg.current
    if (!element) return
    const workspace = element.closest('.workspace')
    const dock = workspace?.querySelector('.canvas-tool-dock')
    const note = workspace?.querySelector('.canvas-top-note')
    const measure = () => {
      const canvas = element.getBoundingClientRect()
      const hint = workspace?.querySelector('.manipulation-hint')
      const overlayTop = Math.min(
        dock?.getBoundingClientRect().top ?? canvas.bottom,
        hint?.getBoundingClientRect().top ?? canvas.bottom,
      )
      setViewport({
        width: canvas.width,
        height: canvas.height,
        top: note ? Math.max(12, note.getBoundingClientRect().bottom - canvas.top + 8) : 12,
        bottom: Math.max(12, canvas.bottom - overlayTop + 12),
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    if (dock) observer.observe(dock)
    if (note) observer.observe(note)
    return () => observer.disconnect()
  }, [props.roomId, props.fitKey])
  function location(clientX: number, clientY: number) {
    const point = svg.current!.createSVGPoint()
    point.x = clientX
    point.y = clientY
    return point.matrixTransform(svg.current!.getScreenCTM()!.inverse())
  }
  function startItemDrag(e: PointerEvent<SVGElement>, item: Item, handle?: ResizeHandle) {
    if (e.button !== 0 || !e.isPrimary || drag.current) return
    e.stopPropagation()
    props.onSelect(item.id)
    if (item.locked || props.tool !== 'move' || building) return
    e.preventDefault()
    const p = location(e.clientX, e.clientY)
    drag.current = {
      item,
      handle,
      startX: p.x,
      startZ: p.y,
      clientX: e.clientX,
      clientY: e.clientY,
      pointer: e.pointerId,
    }
    props.onDragStart()
    setDragging(true)
    svg.current!.setPointerCapture(e.pointerId)
  }
  function startOpeningDrag(e: PointerEvent<SVGElement>, opening: Opening) {
    if (e.button !== 0 || !e.isPrimary || drag.current) return
    e.stopPropagation()
    props.onSelect(opening.id)
    if (props.tool !== 'move' || building) return
    e.preventDefault()
    const p = location(e.clientX, e.clientY)
    drag.current = {
      opening,
      startX: p.x,
      startZ: p.y,
      clientX: e.clientX,
      clientY: e.clientY,
      pointer: e.pointerId,
    }
    props.onDragStart()
    setDragging(true)
    svg.current!.setPointerCapture(e.pointerId)
  }
  return (
    <svg
      ref={svg}
      className="plan-svg"
      viewBox={box.join(' ')}
      aria-label="Interactive floor plan. Draw walls and rooms, place openings, or select objects to edit."
      role="img"
      style={{ cursor: building ? 'crosshair' : dragging ? 'grabbing' : undefined }}
      onPointerDownCapture={(e) => {
        if (!building || e.button !== 0) return
        e.stopPropagation()
        e.preventDefault()
        const point = drawPoint(e.clientX, e.clientY, e.shiftKey)
        if (['door', 'window', 'passage'].includes(props.drawing!.tool)) {
          const nearest = props.plan.walls
            .map((w) => ({ w, ...projectToWall(point, w) }))
            .sort((a, b) => a.distance - b.distance)[0]
          if (nearest && nearest.distance <= Math.max(12, nearest.w.thickness))
            props.drawing!.onOpening(
              nearest.w,
              point,
              props.drawing!.tool as 'door' | 'window' | 'passage',
            )
          return
        }
        drawDown.current = { point, x: e.clientX, y: e.clientY, fresh: !anchor }
        if (anchor) finishDraw(anchor, point)
        else {
          setAnchor(point)
          setPreview(point)
        }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onWheel={(e) => {
        if (drag.current) return
        const factor = e.deltaY > 0 ? 1.1 : 0.9,
          point = location(e.clientX, e.clientY)
        setManualBox((previous) => {
          const b = previous ?? fittedBox
          const minWidth = Math.min(40, fittedBox[2] / 4, b[2])
          const maxWidth = Math.max(1400, fittedBox[2] * 2, b[2])
          const width = Math.min(maxWidth, Math.max(minWidth, b[2] * factor)),
            ratio = width / b[2]
          return [
            point.x - (point.x - b[0]) * ratio,
            point.y - (point.y - b[1]) * ratio,
            width,
            b[3] * ratio,
          ]
        })
      }}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary || drag.current) return
        if (
          e.target !== svg.current &&
          !(e.target as Element).classList.contains('floor-background')
        )
          return
        const p = location(e.clientX, e.clientY)
        props.onSelect(null)
        drag.current = {
          startX: p.x,
          startZ: p.y,
          clientX: e.clientX,
          clientY: e.clientY,
          pointer: e.pointerId,
        }
        setDragging(true)
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (building) {
          setPreview(drawPoint(e.clientX, e.clientY, e.shiftKey))
          return
        }
        const d = drag.current
        if (!d || d.pointer !== e.pointerId) return
        const p = location(e.clientX, e.clientY)
        if (d.item || d.opening) {
          if (!d.moved && Math.hypot(e.clientX - d.clientX, e.clientY - d.clientY) < 3) return
          d.moved = true
          const delta: Point = [p.x - d.startX, p.y - d.startZ]
          if (d.opening)
            props.onMoveOpening(
              d.opening.id,
              openingCenterFromDrag(props.plan, d.opening, delta, props.snap),
            )
          else if (d.item)
            props.onTransform(
              d.item.id,
              d.handle
                ? resizeFromDrag(d.item, d.handle, delta, props.snap)
                : moveFromDrag(d.item, delta, props.snap),
            )
        } else {
          setManualBox((previous) => {
            const b = previous ?? fittedBox
            return [b[0] + d.startX - p.x, b[1] + d.startZ - p.y, b[2], b[3]]
          })
        }
      }}
      onPointerUp={(e) => {
        if (building && drawDown.current) {
          const down = drawDown.current
          drawDown.current = null
          if (down.fresh && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8)
            finishDraw(down.point, drawPoint(e.clientX, e.clientY, e.shiftKey))
        }
        endDrag(e.pointerId)
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          e.currentTarget.releasePointerCapture(e.pointerId)
      }}
      onPointerCancel={(e) => {
        drawDown.current = null
        endDrag(e.pointerId)
      }}
      onLostPointerCapture={(e) => endDrag(e.pointerId)}
    >
      <defs>
        <pattern id="plan-grid" width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="6" cy="6" r=".55" className="plan-grid-dot" />
        </pattern>
        <pattern
          id="plan-grid-major"
          x="-6"
          y="-6"
          width="48"
          height="48"
          patternUnits="userSpaceOnUse"
        >
          <rect width="48" height="48" fill="url(#plan-grid)" />
          <path d="M4 6h4M6 4v4" className="plan-grid-mark" />
        </pattern>
      </defs>
      <rect
        className="floor-background"
        x={-5000}
        y={-5000}
        width={10000}
        height={10000}
        fill={props.grid ? 'url(#plan-grid-major)' : 'transparent'}
      />
      {props.plan.rooms.map((room) => {
        const finish = canColorRoom(room) ? props.plan.finishes?.[room.id]?.floor : undefined
        const floorColor = finish ?? room.color
        return (
          <g
            key={room.id}
            fill={planLabelColor(floorColor)}
            onPointerDown={(e) => {
              if (props.drawing?.tool === 'select' && props.tool !== 'move') {
                e.stopPropagation()
                props.onSelect(room.id)
              }
            }}
          >
            <polygon
              className="floor-background"
              points={roomOutline(room)
                .map((p) => p.join(','))
                .join(' ')}
              fill={floorColor}
              stroke={props.selected === room.id ? 'var(--green)' : 'none'}
              strokeWidth={1}
            />
            <text
              className="room-label"
              x={room.x + room.width / 2}
              y={room.z + room.depth / 2 - 3}
            >
              {room.name}
            </text>
            <text
              className="room-dimension"
              x={room.x + room.width / 2}
              y={room.z + room.depth / 2 + 7}
            >
              {formatDimension(room.width, props.unit)} × {formatDimension(room.depth, props.unit)}
            </text>
          </g>
        )
      })}
      {props.plan.walls.flatMap((w) =>
        wallBlocks(w, props.plan.openings, props.plan.ceiling)
          .filter((b) => b.elevation < 1)
          .map((b, i) => (
            <rect
              key={`${w.id}-${i}`}
              x={-b.width / 2}
              y={-b.depth / 2}
              width={b.width}
              height={b.depth}
              fill="#62685e"
              transform={`translate(${b.x} ${b.z}) rotate(${-b.rotation})`}
            />
          )),
      )}
      {props.drawing &&
        props.plan.walls.map((w, i) => (
          <g
            key={`wall-hit-${w.id}`}
            onPointerDown={(e) => {
              if (props.drawing?.tool === 'select') {
                e.stopPropagation()
                props.onSelect(w.id)
              }
            }}
          >
            <line
              x1={w.from[0]}
              y1={w.from[1]}
              x2={w.to[0]}
              y2={w.to[1]}
              stroke={props.selected === w.id ? '#b6d2bf88' : 'transparent'}
              strokeWidth={w.thickness + 5}
            />
            {props.selected === w.id && (
              <text
                x={(w.from[0] + w.to[0]) / 2}
                y={(w.from[1] + w.to[1]) / 2 - 7}
                fontSize="5"
                textAnchor="middle"
                fill="var(--green)"
              >
                Wall {i + 1} ·{' '}
                {formatDimension(Math.hypot(w.to[0] - w.from[0], w.to[1] - w.from[1]), props.unit)}
              </text>
            )}
          </g>
        ))}
      {props.plan.openings.map((o) => {
        const wall = props.plan.walls.find((w) => w.id === o.wallId)!,
          [x, z] = wallPoint(wall, o.center),
          selected = props.selected === o.id,
          leaf = doorLeaf(o)
        return (
          <g
            key={o.id}
            transform={`translate(${x} ${z}) rotate(${-wallAngle(wall)})`}
            onPointerDown={(e) => startOpeningDrag(e, o)}
            className={`opening-shape ${props.tool === 'move' ? 'movable' : ''}`}
          >
            <rect
              x={-o.width / 2}
              y={-wall.thickness / 2 - 2}
              width={o.width}
              height={wall.thickness + 4}
              fill={o.kind === 'passage' && selected ? '#a4ceb966' : 'transparent'}
              stroke={o.kind === 'passage' && selected ? '#2e7257' : 'none'}
              strokeWidth=".7"
            />
            {o.kind === 'window' ? (
              <>
                <rect
                  x={-o.width / 2}
                  y={-wall.thickness / 2}
                  width={o.width}
                  height={wall.thickness}
                  fill={selected ? '#a4ceb9' : '#c6e0e0'}
                  stroke={selected ? '#2e7257' : '#83a8ad'}
                  strokeWidth=".8"
                />
                <path
                  d={`M${-o.width / 2} 0H${o.width / 2}M0 ${-wall.thickness / 2}V${wall.thickness / 2}`}
                  stroke="#87a5a6"
                  strokeWidth=".6"
                />
              </>
            ) : leaf ? (
              <g transform={`translate(${leaf.hingeOffset} 0) scale(${leaf.direction} ${o.swing})`}>
                <path
                  d={`M${o.width} 0A${o.width} ${o.width} 0 0 1 0 ${o.width}`}
                  fill={props.showClearance ? '#daba8522' : 'none'}
                  stroke={selected ? '#2e7257' : '#b09774'}
                  strokeWidth=".7"
                  strokeDasharray="2 2"
                />
                <path
                  d={`M0 0V${o.width}`}
                  stroke={selected ? '#2e7257' : '#ad8862'}
                  strokeWidth="1.6"
                />
              </g>
            ) : null}
          </g>
        )
      })}
      {props.showClearance &&
        props.plan.openings
          .filter((o) => o.kind === 'door')
          .map((o) => {
            const r = doorClearance(
              o,
              props.plan.walls.find((w) => w.id === o.wallId)!,
            )
            return (
              <polygon
                key={`${o.id}-clear`}
                points={corners(r)
                  .map((p) => p.join(','))
                  .join(' ')}
                fill="#dca74a"
                fillOpacity=".05"
                stroke="#c39d61"
                strokeWidth=".5"
                strokeDasharray="2 3"
                pointerEvents="none"
              />
            )
          })}
      {orderedItems.map((item) => {
        const selected = props.selected === item.id,
          issue = props.issueIds.has(item.id)
        return (
          <g
            key={item.id}
            transform={`translate(${item.x} ${item.z}) rotate(${-item.rotation})`}
            className={`furniture-shape ${props.tool === 'move' && !item.locked ? 'movable' : ''}`}
            onPointerDown={(e) => startItemDrag(e, item)}
          >
            <path
              d={
                localItemOutline(item)
                  .map(([x, z], i) => `${i ? 'L' : 'M'}${x} ${z}`)
                  .join(' ') + 'Z'
              }
              fill={item.kind === 'bed' ? '#b59b7c' : item.color}
              fillOpacity={item.kind === 'rack' ? 0.18 : 1}
              stroke={issue ? '#b46242' : selected ? '#256a4f' : '#8e897c'}
              strokeWidth={selected ? 1.8 : 0.65}
              strokeDasharray={item.elevation > 0 ? '3 2' : undefined}
            />
            {item.kind === 'bed' && (
              <g pointerEvents="none">
                <rect
                  x={-item.width / 2 + 1.7}
                  y={-item.depth / 2 + 2}
                  width={item.width - 3.4}
                  height={item.depth - 3.8}
                  rx="2.5"
                  fill="#fbf8ef"
                />
                <rect
                  x={-item.width / 2 + 1.7}
                  y={-item.depth * 0.03}
                  width={item.width - 3.4}
                  height={item.depth * 0.51}
                  rx="1"
                  fill={item.color}
                />
                {[-1, 1].map((side) => (
                  <rect
                    key={side}
                    x={side * item.width * 0.225 - item.width * 0.18}
                    y={-item.depth * 0.37}
                    width={item.width * 0.36}
                    height={item.depth * 0.18}
                    rx="2.3"
                    fill="#fffffa"
                    stroke="#d8d1c5"
                    strokeWidth=".5"
                  />
                ))}
              </g>
            )}
            {['almirah', 'wardrobe', 'dressing', 'rack'].includes(item.kind) && (
              <g transform={`scale(${item.width} ${item.depth})`} pointerEvents="none">
                {(item.kind === 'almirah' || item.kind === 'wardrobe') && (
                  <g stroke="#514b40" strokeWidth=".012" fill="none" opacity=".65">
                    <path d="M-.47 .35H.47" />
                    {(item.kind === 'almirah' ? [0] : [-0.16, 0.16]).map((x) => (
                      <path key={x} d={`M${x} .35V.48`} />
                    ))}
                  </g>
                )}
                {item.kind === 'dressing' && (
                  <>
                    <rect
                      x="-.4"
                      y="-.49"
                      width=".8"
                      height=".065"
                      rx=".015"
                      fill="#c2d7da"
                      stroke="#806043"
                      strokeWidth=".015"
                    />
                    <path
                      d="M-.47 .37H.47M-.17 .37V.48"
                      stroke="#705039"
                      strokeWidth=".012"
                      fill="none"
                    />
                  </>
                )}
                {item.kind === 'rack' && (
                  <g fill={item.color}>
                    {Array.from({ length: 8 }, (_, i) => (
                      <rect
                        key={i}
                        x={-0.435 + i * 0.11}
                        y="-.43"
                        width=".1"
                        height=".86"
                        rx=".018"
                      />
                    ))}
                  </g>
                )}
              </g>
            )}
            {item.kind === 'chair' && (
              <g transform={`scale(${item.width} ${item.depth})`} pointerEvents="none">
                <rect
                  x="-.44"
                  y="-.33"
                  width=".88"
                  height=".77"
                  rx=".035"
                  fill="none"
                  stroke="#fff8ed"
                  strokeOpacity=".5"
                  strokeWidth=".015"
                />
                <rect
                  x={-37 / 82}
                  y="-.5"
                  width={37 / 41}
                  height=".12"
                  rx=".01"
                  fill={item.color}
                  stroke="#705338"
                  strokeWidth=".018"
                />
              </g>
            )}
            {(item.kind.startsWith('sofa-') || item.kind === 'tea-table') && (
              <g
                transform={`scale(${item.width} ${item.depth})`}
                pointerEvents="none"
                fill="none"
                stroke="#ffffff"
                strokeOpacity=".5"
                strokeWidth=".012"
              >
                {item.kind === 'tea-table' ? (
                  <rect x="-.44" y="-.41" width=".88" height=".82" rx=".02" />
                ) : (
                  <>
                    <path
                      d={`M-.42 ${-0.5 + (item.kind === 'sofa-corner' ? sectionalDimensions(item).bodyDepth / item.depth : 1) * 0.22}H.42`}
                    />
                    {(item.kind === 'sofa-one'
                      ? []
                      : item.kind === 'sofa-two'
                        ? [0]
                        : [-0.14, 0.14]
                    ).map((x) => (
                      <path
                        key={x}
                        d={`M${x} -.35V${-0.5 + (item.kind === 'sofa-corner' ? sectionalDimensions(item).bodyDepth / item.depth : 1) * 0.9}`}
                      />
                    ))}
                  </>
                )}
              </g>
            )}
            <FurniturePlanSymbol item={item} />
            {selected && (
              <>
                <path
                  d={`M${-item.width / 2} ${item.depth / 2 + 6}h${item.width}`}
                  stroke="var(--green)"
                  strokeWidth=".6"
                />
                <text className="selection-dimension" x="0" y={item.depth / 2 + 13}>
                  {formatDimension(item.width, props.unit)} ×{' '}
                  {formatDimension(item.depth, props.unit)}
                </text>
              </>
            )}
          </g>
        )
      })}
      {scale > 0 && (
        <PlanFurnitureLabels
          items={orderedItems}
          selected={selectedItem}
          box={box}
          viewport={viewport}
          scale={scale}
        />
      )}
      {selectedItem && !selectedItem.locked && props.tool === 'move' && !building && (
        <g
          transform={`translate(${selectedItem.x} ${selectedItem.z}) rotate(${-selectedItem.rotation})`}
        >
          {RESIZE_HANDLES.map((handle, index) => (
            <rect
              key={index}
              className="resize-handle"
              aria-label={handle.label}
              x={(handle.x * selectedItem.width) / 2 - handleSize / 2}
              y={(handle.z * selectedItem.depth) / 2 - handleSize / 2}
              width={handleSize}
              height={handleSize}
              rx={handleSize / 5}
              vectorEffect="non-scaling-stroke"
              style={{ cursor: 'crosshair' }}
              onPointerDown={(e) => startItemDrag(e, selectedItem, handle)}
            >
              <title>{handle.label}</title>
            </rect>
          ))}
        </g>
      )}
      <g transform="translate(249 10)" pointerEvents="none">
        <path d="M0 15V0m-3 5 3-5 3 5" stroke="var(--text-muted)" fill="none" strokeWidth=".8" />
        <text x="0" y="-5" className="compass-label">
          N
        </text>
      </g>
      <g transform="translate(0 479)" pointerEvents="none">
        <path d="M0 -2V2m0-2h48m0-2v4" stroke="var(--text-muted)" strokeWidth=".7" />
        <text x="24" y="10" className="compass-label">
          4 FEET
        </text>
      </g>
      {building && anchor && preview && (
        <g pointerEvents="none">
          {props.drawing?.tool === 'rectangle' ? (
            <rect
              x={Math.min(anchor[0], preview[0])}
              y={Math.min(anchor[1], preview[1])}
              width={Math.abs(preview[0] - anchor[0])}
              height={Math.abs(preview[1] - anchor[1])}
              fill="#b6d2bf18"
              stroke="var(--green)"
              strokeWidth={props.drawing.thickness}
            />
          ) : (
            <line
              x1={anchor[0]}
              y1={anchor[1]}
              x2={preview[0]}
              y2={preview[1]}
              stroke="var(--green)"
              strokeWidth={props.drawing!.thickness}
            />
          )}
          <circle cx={preview[0]} cy={preview[1]} r={3} fill="var(--green)" />
          <text
            x={(anchor[0] + preview[0]) / 2}
            y={(anchor[1] + preview[1]) / 2 - 9}
            textAnchor="middle"
            fontSize="6"
            fill="var(--green)"
          >
            {props.drawing?.tool === 'rectangle'
              ? `${formatDimension(Math.abs(preview[0] - anchor[0]), props.unit)} × ${formatDimension(Math.abs(preview[1] - anchor[1]), props.unit)}`
              : formatDimension(
                  Math.hypot(preview[0] - anchor[0], preview[1] - anchor[1]),
                  props.unit,
                )}
          </text>
        </g>
      )}
    </svg>
  )
}
