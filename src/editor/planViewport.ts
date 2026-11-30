import {
  corners,
  doorClearance,
  planBounds,
  roomOutline,
  wallAngle,
  wallLength,
  type Plan,
} from '../model.ts'

export type PlanViewBox = [x: number, z: number, width: number, height: number]
export type PlanViewport = { width: number; height: number; top: number; bottom: number }

export function planFitBounds(plan: Plan, roomId: string) {
  const room = plan.rooms.find((candidate) => candidate.id === roomId)
  if (room) {
    return {
      minX: room.x - 20,
      minZ: room.z - 20,
      maxX: room.x + room.width + 20,
      maxZ: room.z + room.depth + 20,
    }
  }

  const points = [
    ...plan.rooms.flatMap(roomOutline),
    ...plan.walls.flatMap((wall) =>
      corners({
        x: (wall.from[0] + wall.to[0]) / 2,
        z: (wall.from[1] + wall.to[1]) / 2,
        width: wallLength(wall),
        depth: wall.thickness + 4,
        rotation: wallAngle(wall),
      }),
    ),
    ...plan.openings.flatMap((opening) => {
      const wall = plan.walls.find((candidate) => candidate.id === opening.wallId)
      return opening.kind === 'door' && wall ? corners(doorClearance(opening, wall)) : []
    }),
    ...plan.items.flatMap(corners),
  ]
  if (!points.length) return planBounds(plan)
  return {
    minX: Math.min(...points.map(([x]) => x)),
    minZ: Math.min(...points.map(([, z]) => z)),
    maxX: Math.max(...points.map(([x]) => x)),
    maxZ: Math.max(...points.map(([, z]) => z)),
  }
}

export function fitPlanViewBox(
  bounds: ReturnType<typeof planFitBounds>,
  viewport: PlanViewport,
): PlanViewBox {
  const width = Math.max(1, viewport.width)
  const height = Math.max(1, viewport.height)
  const side = Math.min(16, width / 4)
  const top = Math.min(viewport.top, height / 3)
  const bottom = Math.min(viewport.bottom, height / 3)
  const scale = Math.min(
    (width - side * 2) / Math.max(36, bounds.maxX - bounds.minX),
    (height - top - bottom) / Math.max(36, bounds.maxZ - bounds.minZ),
  )
  return [
    (bounds.minX + bounds.maxX) / 2 - width / (2 * scale),
    (bounds.minZ + bounds.maxZ) / 2 - (height + top - bottom) / (2 * scale),
    width / scale,
    height / scale,
  ]
}
