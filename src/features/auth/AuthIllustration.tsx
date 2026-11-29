import { Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import backMask from '../../brand/marks/interlock-back.svg?no-inline'
import frontMask from '../../brand/marks/interlock-front.svg?no-inline'
import { useMediaQuery } from '../../ui/useMediaQuery'

// A fictional workspace. The positions and relationships have no application data inputs.
const nodes = {
  workspace: [318, 223, 'workspace'],
  operations: [168, 120, 'person'],
  programs: [172, 329, 'person'],
  laptop: [373, 88, 'device'],
  tablet: [464, 210, 'device'],
  loaner: [351, 355, 'device'],
  review: [520, 89, 'follow-up'],
  backup: [505, 336, 'follow-up'],
  left: [65, 192, 'dot'],
  top: [101, 71, 'dot'],
  bottomLeft: [92, 359, 'dot'],
  bottom: [249, 389, 'dot'],
  farRight: [577, 230, 'dot'],
  farTop: [570, 52, 'dot'],
  farBottom: [563, 378, 'dot'],
} as const

type NodeId = keyof typeof nodes
const ids = Object.keys(nodes) as NodeId[]
const relationships: NodeId[][] = [
  ['operations', 'laptop', 'review'],
  ['programs', 'loaner', 'backup'],
]
const branches: NodeId[][] = [
  ...relationships,
  ['operations', 'workspace', 'programs'],
  ['operations', 'tablet', 'programs'],
]
const secondary: NodeId[][] = [
  ['top', 'operations', 'left', 'programs', 'bottomLeft'],
  ['programs', 'bottom', 'loaner'],
  ['farTop', 'review', 'farRight', 'tablet'],
  ['farRight', 'backup', 'farBottom'],
]

const highlightInterval = 8000
const highlightDelay = 1400
const highlightDuration = 3200
const frameInterval = 1000 / 24
const maxPixels = 850_000
let illustrationPaused = false

async function paintMark(mark: HTMLCanvasElement, style: CSSStyleDeclaration) {
  const layers = await Promise.all([backMask, frontMask].map(async (url) => {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  }))
  const layer = document.createElement('canvas')
  layer.width = layer.height = mark.width
  const ctx = layer.getContext('2d')!
  const composite = mark.getContext('2d')!
  for (const [index, color] of ['back', 'front'].entries()) {
    ctx.globalCompositeOperation = 'source-over'
    ctx.clearRect(0, 0, layer.width, layer.height)
    ctx.drawImage(layers[index], 0, 0, layer.width, layer.height)
    ctx.globalCompositeOperation = 'source-in'
    ctx.fillStyle = style.getPropertyValue('--illustration-brand-' + color).trim()
    ctx.fillRect(0, 0, layer.width, layer.height)
    composite.drawImage(layer, 0, 0)
  }
}

function createScene(ctx: CanvasRenderingContext2D, surface: HTMLCanvasElement, mark: HTMLCanvasElement) {
  const style = getComputedStyle(surface)
  const color = (name: string) => style.getPropertyValue('--illustration-' + name).trim()
  const palette = {
    rim: color('muted'), line: color('line'), ink: color('ink'), text: color('text'),
    plate: color('plate'), base: color('bg'), top: color('light'),
  }
  const paths = {
    person: new Path2D('M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M5 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2'),
    device: new Path2D('M4 17V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v11 M4 17h16l2 3H2z'),
    'follow-up': new Path2D('M3 7l2 2 3-4 M12 7h9 M3 16l2 2 3-4 M12 16h9'),
  }
  const positions = ids.map(() => ({ x: 0, y: 0 }))
  const index = Object.fromEntries(ids.map((id, offset) => [id, offset])) as Record<NodeId, number>

  function trace(branch: NodeId[]) {
    const first = positions[index[branch[0]]]
    ctx.moveTo(first.x, first.y)
    for (let i = 1; i < branch.length; i++) {
      const { x, y } = positions[index[branch[i]]]
      ctx.lineTo(x, y)
    }
  }

  function roundTile(size: number, radius: number, offsetY: number, fill: string, stroke: string) {
    ctx.beginPath()
    ctx.roundRect(-size / 2, -size / 2 + offsetY, size, size, radius)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.strokeStyle = stroke
    ctx.stroke()
  }

  return function draw(time: number) {
    const portrait = surface.width < surface.height
    const sceneWidth = portrait ? 392 : 640
    const sceneHeight = portrait ? 460 : 440
    const scale = Math.min(surface.width / sceneWidth, surface.height / sceneHeight)
    if (!scale) return
    ctx.resetTransform()
    ctx.clearRect(0, 0, surface.width, surface.height)
    ctx.setTransform(scale, 0, 0, scale, (surface.width - sceneWidth * scale) / 2, (surface.height - sceneHeight * scale) / 2)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ids.forEach((id, i) => {
      const [x, y, kind] = nodes[id]
      const drift = kind === 'workspace' ? 0 : kind === 'dot' ? 2 : 3
      positions[i].x = (portrait ? x * .62 - 2 : x) + drift * Math.sin(time / 4100 + i * 0.9)
      positions[i].y = (portrait ? y * 1.04 : y) + drift * Math.sin(time / 4900 + i * 1.4)
    })

    const active = relationships[Math.floor(time / highlightInterval) % relationships.length]
    // Fade the whole relationship together, with a quiet interval between highlights.
    const progress = (time % highlightInterval - highlightDelay) / highlightDuration
    const emphasis = progress > 0 && progress < 1 ? Math.sin(Math.PI * progress) ** 2 : 0
    ctx.beginPath()
    secondary.forEach(trace)
    ctx.strokeStyle = palette.line
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.beginPath()
    branches.forEach(trace)
    ctx.strokeStyle = palette.rim
    ctx.globalAlpha = .62
    ctx.lineWidth = 1.25
    ctx.stroke()

    if (emphasis > 0) {
      ctx.beginPath()
      trace(active)
      ctx.strokeStyle = palette.ink
      ctx.globalAlpha = .64 * emphasis
      ctx.lineWidth = 1.6
      ctx.stroke()
    }
    ctx.globalAlpha = 1

    ids.forEach((id, i) => {
      const [, , kind] = nodes[id]
      const { x, y } = positions[i]
      ctx.save()
      ctx.translate(x, y)
      ctx.lineWidth = 1
      if (kind === 'dot') {
        ctx.beginPath()
        ctx.arc(0, 0, 2.6, 0, Math.PI * 2)
        ctx.fillStyle = palette.rim
        ctx.fill()
      } else if (kind === 'workspace') {
        roundTile(108, 25, 0, palette.base, palette.line)
        roundTile(78, 19, 5, palette.base, palette.rim)
        roundTile(78, 19, 0, palette.top, palette.rim)
        ctx.drawImage(mark, -24, -24, 48, 48)
      } else {
        const radius = kind === 'follow-up' ? 20 : 25
        ctx.beginPath()
        ctx.arc(0, 0, radius + 6, 0, Math.PI * 2)
        ctx.strokeStyle = palette.line
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(0, 0, radius, 0, Math.PI * 2)
        ctx.fillStyle = palette.plate
        ctx.fill()
        ctx.strokeStyle = palette.rim
        ctx.stroke()
        if (emphasis > 0 && active.includes(id)) {
          ctx.globalAlpha = .72 * emphasis
          ctx.strokeStyle = palette.ink
          ctx.stroke()
          ctx.globalAlpha = 1
        }
        const iconScale = kind === 'follow-up' ? .72 : .92
        ctx.scale(iconScale, iconScale)
        ctx.translate(-12, -12)
        ctx.lineWidth = 1.6
        ctx.strokeStyle = kind === 'follow-up' ? palette.ink : palette.text
        ctx.stroke(paths[kind])
      }
      ctx.restore()
    })
  }
}

export function AuthIllustration() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [paused, setPaused] = useState(illustrationPaused)
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const split = useMediaQuery('(min-width: 768px)')
  const elapsed = useRef(0)

  useEffect(() => {
    const surface = canvas.current
    const ctx = surface?.getContext('2d')
    if (!surface || !ctx) return
    const mark = document.createElement('canvas')
    mark.width = mark.height = 128
    const draw = createScene(ctx, surface, mark)
    let mounted = true
    paintMark(mark, getComputedStyle(surface)).then(() => {
      if (mounted) draw(reduced ? 0 : elapsed.current)
    }, () => { /* The decorative scene can still render if an image fails to load. */ })
    let inView = false
    let frame = 0
    let last = 0
    let nextPaint = 0

    const resize = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = surface
      if (!width || !height) return
      const density = Math.min(window.devicePixelRatio, 2, Math.sqrt(maxPixels / (width * height)))
      surface.width = Math.floor(width * density)
      surface.height = Math.floor(height * density)
      draw(reduced ? 0 : elapsed.current)
    })
    resize.observe(surface)

    function paint(now: number) {
      if (!last) nextPaint = now
      elapsed.current += last ? Math.min(now - last, 80) : 0
      last = now
      if (now >= nextPaint) {
        draw(elapsed.current)
        nextPaint = Math.max(now, nextPaint + frameInterval)
      }
      frame = requestAnimationFrame(paint)
    }

    function updateMotion() {
      cancelAnimationFrame(frame)
      last = 0
      if (!paused && !reduced && inView && document.visibilityState === 'visible') frame = requestAnimationFrame(paint)
    }

    const intersection = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      updateMotion()
    })
    intersection.observe(surface)
    document.addEventListener('visibilitychange', updateMotion)
    return () => {
      mounted = false
      resize.disconnect()
      intersection.disconnect()
      document.removeEventListener('visibilitychange', updateMotion)
      cancelAnimationFrame(frame)
    }
  }, [paused, reduced, split])

  return <figure className="auth-scene">
    <div className="auth-scene-stage">
      {split && <canvas ref={canvas} className="auth-illustration" aria-hidden="true" />}
    </div>
    <figcaption className="auth-scene-caption">
      <span>Illustrative workspace map</span>
      {split && !reduced && <button type="button" className="auth-motion"
        onClick={() => { illustrationPaused = !paused; setPaused(illustrationPaused) }}>
        {paused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
        {paused ? 'Play illustration' : 'Pause illustration'}
      </button>}
    </figcaption>
  </figure>
}
