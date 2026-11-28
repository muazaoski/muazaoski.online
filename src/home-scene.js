import * as THREE from 'three'
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

// Each app icon is rebuilt as a plaster cast: its SVG layers are extruded into a
// stepped relief, rendered white. Hovering (or focusing the matching link)
// lifts the tile and lets the icon's original colours come back.

// [x, z, rotationY] on the table: a loose 3x3, placed by eye rather than snapped.
const LAYOUT = [
  [-1.42, -1.3, 0.12],
  [0.0, -1.42, -0.07],
  [1.4, -1.26, 0.18],
  [-1.36, 0.04, -0.1],
  [0.04, -0.06, 0.09],
  [1.44, 0.08, -0.14],
  [-1.4, 1.36, 0.06],
  [-0.02, 1.3, 0.24],
  [1.38, 1.4, -0.05]
]

const PLASTER_BASE = new THREE.Color('#efefed')

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

function resolveFill(value, xml) {
  if (!value || value === 'none' || value === 'transparent') return null
  const ref = /url\(#([^)]+)\)/.exec(value)
  if (ref) {
    const stop = xml.querySelector(`#${CSS.escape(ref[1])} stop`)
    value = stop?.getAttribute('stop-color') || '#999999'
  }
  try {
    return new THREE.Color().setStyle(value)
  } catch {
    return null
  }
}

// Plaster keeps a hint of each layer's value so the relief still reads in white.
function plasterFor(color) {
  const c = color.clone().convertLinearToSRGB()
  const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
  return new THREE.Color().setScalar(0.42 + 0.5 * lum).convertSRGBToLinear()
}

// Flip SVG's y-down space to y-up and clip to the tile (the source SVGs use
// masks for that, which SVGLoader ignores).
function remapPoints(points, size) {
  return points.map((p) => new THREE.Vector2(clamp(p.x, 0, size), size - clamp(p.y, 0, size)))
}

function rebuildShape(shape, size) {
  const { shape: outline, holes } = shape.extractPoints(10)
  const out = new THREE.Shape(remapPoints(outline, size))
  out.holes = holes.map((h) => new THREE.Path(remapPoints(h, size)))
  return out
}

async function buildTile(app, loader) {
  const data = await loader.loadAsync(app.icon)
  const viewBox = (data.xml.getAttribute('viewBox') || '0 0 100 100').split(/[\s,]+/).map(Number)
  const size = viewBox[2] || 100

  const tile = new THREE.Group()
  const relief = new THREE.Group()
  relief.scale.setScalar(1 / size)
  relief.position.set(-0.5, -0.5, 0)
  relief.rotation.set(0, 0, 0)
  // Lay the relief face-up on the table.
  const holder = new THREE.Group()
  holder.rotation.x = -Math.PI / 2
  holder.add(relief)
  tile.add(holder)

  const layers = []
  const paths = data.paths
  const baseDepth = size * 0.085
  const step = Math.min(size * 0.012, (size * 0.09) / Math.max(1, paths.length - 1))
  let baseColor = null

  paths.forEach((path, i) => {
    const style = path.userData.style
    const opacity = (style.opacity ?? 1) * (style.fillOpacity ?? 1)
    let color = resolveFill(style.fill, data.xml)
    const isBase = i === 0

    const meshes = []
    if (color) {
      if (baseColor && opacity < 1) color = baseColor.clone().lerp(color, opacity)
      if (isBase) baseColor = color.clone()
      const shapes = SVGLoader.createShapes(path).map((s) => rebuildShape(s, size))
      if (!shapes.length) return
      const depth = isBase ? baseDepth : size * 0.02
      const geometry = new THREE.ExtrudeGeometry(shapes, {
        depth,
        curveSegments: 10,
        bevelEnabled: isBase,
        bevelThickness: size * 0.012,
        bevelSize: size * 0.012,
        bevelSegments: 3
      })
      const z = isBase ? 0 : baseDepth + size * 0.004 + (i - 1) * step
      meshes.push({ geometry, z })
    }

    const strokeColor = resolveFill(style.stroke, data.xml)
    if (strokeColor && style.strokeWidth > 0) {
      const geos = []
      for (const sub of path.subPaths) {
        const pts = remapPoints(sub.getPoints(), size)
        const g = SVGLoader.pointsToStroke(pts, style)
        if (g) geos.push(g)
      }
      geos.forEach((geometry) => {
        meshes.push({ geometry, z: baseDepth + size * 0.03 + i * step, flat: true })
      })
      if (!color) color = strokeColor
    }

    if (!color) return
    const real = color.clone()
    const plaster = isBase ? PLASTER_BASE.clone() : plasterFor(real)
    const material = new THREE.MeshStandardMaterial({
      color: plaster.clone(),
      roughness: 0.82,
      metalness: 0,
      side: meshes.some((m) => m.flat) ? THREE.DoubleSide : THREE.FrontSide
    })
    for (const { geometry, z } of meshes) {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.z = z
      mesh.castShadow = true
      mesh.receiveShadow = true
      relief.add(mesh)
    }
    layers.push({ material, plaster, real })
  })

  return { group: tile, layers }
}

export async function initHomeScene({ stage, canvas, apps, onHover, onSelect, reduceMotion = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 0.9
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.45

  const sun = new THREE.DirectionalLight(0xffffff, 2.4)
  sun.position.set(-5.5, 5.2, 2.2)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.left = -7
  sun.shadow.camera.right = 7
  sun.shadow.camera.top = 7
  sun.shadow.camera.bottom = -7
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 20
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.015
  scene.add(sun)

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.ShadowMaterial({ color: 0x1a1a1a, opacity: 0.26 })
  )
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100)
  const lookAt = new THREE.Vector3()

  const loader = new SVGLoader()
  const built = await Promise.all(apps.map((app) => buildTile(app, loader)))

  const tiles = built.map((b, index) => {
    const app = apps[index]
    b.group.traverse((o) => {
      if (o.isMesh) o.userData.tileIndex = index
    })
    scene.add(b.group)
    return {
      ...b,
      app,
      index,
      // springs: y lift, colour reveal, tilt
      y: reduceMotion ? 0 : 3 + index * 0.35,
      vy: 0,
      color: 0,
      tilt: 0,
      press: 0,
      delay: reduceMotion ? 0 : 0.12 * index,
      maxColor: app.status ? 0.22 : 1
    }
  })

  const layout = LAYOUT
  let wide = true
  const applyLayout = () => {
    tiles.forEach((t) => {
      const [x, z, r] = layout[t.index] || [0, 0, 0]
      t.group.position.x = x
      t.group.position.z = z
      t.group.rotation.y = r
    })
  }

  const resize = () => {
    const w = stage.clientWidth || 1
    const h = stage.clientHeight || 1
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    wide = w / h > 0.95
    applyLayout()
    // Fit the cluster's footprint inside the frame on both axes.
    const span = { w: 4.2, d: 4.0 }
    camera.fov = wide ? 26 : 30
    const dir = wide ? new THREE.Vector3(0, 6.6, 5.4).normalize() : new THREE.Vector3(0, 9.6, 3.6).normalize()
    const vHalf = THREE.MathUtils.degToRad(camera.fov / 2)
    const hHalf = Math.atan(Math.tan(vHalf) * camera.aspect)
    const elev = Math.asin(dir.y)
    const fitW = (span.w / 2) / Math.tan(hHalf)
    const fitD = (span.d * Math.sin(elev) / 2 + 0.4) / Math.tan(vHalf)
    const distance = Math.max(fitW, fitD) * 1.08
    lookAt.set(0, 0, wide ? 0.05 : 0.15)
    camera.position.copy(dir).multiplyScalar(distance).add(lookAt)
    basePosition.copy(camera.position)
    camera.updateProjectionMatrix()
    invalidate()
  }

  const basePosition = new THREE.Vector3()
  const pointer = new THREE.Vector2(9, 9)
  const parallax = new THREE.Vector2()
  const parallaxTarget = new THREE.Vector2()
  const raycaster = new THREE.Raycaster()
  let hovered = -1
  let external = -1
  let dirty = true
  const invalidate = () => {
    dirty = true
  }

  const setHovered = (index, fromScene) => {
    if (hovered === index) return
    hovered = index
    canvas.style.cursor = index >= 0 ? 'pointer' : ''
    if (fromScene) onHover?.(index)
    invalidate()
  }

  const pick = () => {
    raycaster.setFromCamera(pointer, camera)
    const hits = raycaster.intersectObjects(scene.children, true)
    const hit = hits.find((h) => h.object.userData.tileIndex !== undefined)
    return hit ? hit.object.userData.tileIndex : -1
  }

  const toPointer = (e) => {
    const rect = canvas.getBoundingClientRect()
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
  }

  const onMove = (e) => {
    if (!reduceMotion) {
      parallaxTarget.set(e.clientX / window.innerWidth - 0.5, e.clientY / window.innerHeight - 0.5)
    }
    if (e.pointerType === 'touch') return
    const rect = canvas.getBoundingClientRect()
    const inside = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom
    if (!inside || e.target !== canvas) {
      if (external < 0) setHovered(-1, true)
      return
    }
    toPointer(e)
    const index = pick()
    setHovered(index >= 0 ? index : external, true)
    invalidate()
  }

  // Touch has no hover: the first tap reveals a tile, a second tap opens it.
  let armed = -1
  const onDown = (e) => {
    toPointer(e)
    const index = pick()
    if (index < 0) {
      armed = -1
      setHovered(-1, true)
      return
    }
    armed = e.pointerType === 'mouse' || hovered === index ? index : -1
    tiles[index].press = 1
    setHovered(index, true)
    invalidate()
  }

  const onClick = (e) => {
    toPointer(e)
    const index = pick()
    if (index >= 0 && index === armed) onSelect?.(index)
  }

  window.addEventListener('pointermove', onMove, { passive: true })
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('click', onClick)
  canvas.addEventListener('pointerleave', () => {
    if (external < 0) setHovered(-1, true)
  })

  const ro = new ResizeObserver(resize)
  ro.observe(stage)
  resize()

  const clock = new THREE.Clock()
  let elapsed = 0
  const tick = () => {
    const dt = Math.min(clock.getDelta(), 1 / 30)
    elapsed += dt
    let moving = dirty

    parallax.lerp(parallaxTarget, 1 - Math.pow(0.002, dt))
    if (parallax.distanceToSquared(parallaxTarget) > 1e-6) moving = true
    camera.position.set(
      basePosition.x + parallax.x * 0.9,
      basePosition.y - parallax.y * 0.35,
      basePosition.z + parallax.y * 0.4
    )
    camera.lookAt(lookAt)

    for (const t of tiles) {
      if (elapsed < t.delay) {
        moving = true
        continue
      }
      const active = t.index === hovered
      const targetY = active ? 0.28 - t.press * 0.18 : 0
      // spring with a touch of bounce on the drop-in
      const k = 120
      const damping = 11
      t.vy += (-(t.y - targetY) * k - t.vy * damping) * dt
      t.y += t.vy * dt
      if (t.y < 0 && !active) {
        t.y = 0
        t.vy = -t.vy * 0.28
      }
      t.press = Math.max(0, t.press - dt * 4)

      const targetColor = active ? t.maxColor : 0
      t.color += (targetColor - t.color) * (1 - Math.pow(0.0008, dt))
      const targetTilt = active ? 0.16 : 0
      t.tilt += (targetTilt - t.tilt) * (1 - Math.pow(0.002, dt))

      t.group.position.y = t.y
      t.group.rotation.x = -t.tilt * (wide ? 1 : 0.6)
      t.layers.forEach((l) => l.material.color.lerpColors(l.plaster, l.real, t.color))

      if (Math.abs(t.vy) > 1e-3 || Math.abs(t.y - targetY) > 1e-3 || Math.abs(t.color - targetColor) > 1e-3 || Math.abs(t.tilt - targetTilt) > 1e-3) {
        moving = true
      }
    }

    if (moving) {
      renderer.render(scene, camera)
      dirty = false
    }
    raf = requestAnimationFrame(tick)
  }
  let raf = requestAnimationFrame(tick)

  return {
    highlight(index) {
      external = index ?? -1
      setHovered(external, false)
    },
    press(index) {
      if (tiles[index]) tiles[index].press = 1
      invalidate()
    },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('pointermove', onMove)
      renderer.dispose()
    }
  }
}
