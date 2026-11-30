import test from 'node:test'
import assert from 'node:assert/strict'
import { fitPlanViewBox, planFitBounds } from '../src/editor/planViewport.ts'
import { addWalls } from '../src/building.ts'
import { corners, placeNewItem } from '../src/model.ts'
import { blankPlan } from '../src/projects.ts'

const plan = addWalls(
  blankPlan(),
  [
    [
      [0, 0],
      [180, 0],
    ],
    [
      [180, 0],
      [180, 1200],
    ],
    [
      [180, 1200],
      [0, 1200],
    ],
    [
      [0, 1200],
      [0, 0],
    ],
  ],
  24,
)

test('fit keeps the full floor above the toolbar on narrow and wide canvases', () => {
  const bounds = planFitBounds(plan, 'all')
  for (const viewport of [
    { width: 264, height: 722, top: 27, bottom: 66 },
    { width: 1200, height: 446, top: 30, bottom: 110 },
  ]) {
    const [x, z, width, height] = fitPlanViewBox(bounds, viewport)
    const scale = viewport.width / width
    assert.ok(Math.abs(height * scale - viewport.height) < 0.001)
    assert.ok((bounds.minX - x) * scale >= 15.999)
    assert.ok((bounds.maxX - x) * scale <= viewport.width - 15.999)
    assert.ok((bounds.minZ - z) * scale >= viewport.top - 0.001)
    assert.ok((bounds.maxZ - z) * scale <= viewport.height - viewport.bottom + 0.001)
  }
})

test('whole-floor fit includes thick walls and rotated furniture outside a room', () => {
  const item = { ...placeNewItem(plan, 'wardrobe', plan.rooms[0].id), z: 1280, rotation: 45 }
  const furnished = { ...plan, items: [item] }
  const bounds = planFitBounds(furnished, 'all')
  assert.ok(bounds.minX <= -12)
  assert.ok(bounds.maxX >= 192)
  assert.ok(bounds.maxZ >= Math.max(...corners(item).map(([, z]) => z)))
  assert.ok(planFitBounds(furnished, plan.rooms[0].id).maxZ < item.z)
})
