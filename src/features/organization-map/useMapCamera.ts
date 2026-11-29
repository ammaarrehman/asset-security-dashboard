import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent, RefObject } from 'react'
import type { Point } from './mapModel'

type Camera = Point & { zoom: number }
type Bounds = { left: number; right: number; top: number; bottom: number }
const fitted: Camera = { x: 0, y: 0, zoom: 1 }
export const cameraLimits = { min: 0.8, max: 3, step: 1.25 } as const

/**
 * Pan, zoom and Fit for the organization views: drag or arrow keys to pan, +/− to zoom, Home to fit.
 * World coordinates are fitted to the measured frame, then the camera offsets and zooms that fit.
 */
export function useMapCamera(region: RefObject<HTMLDivElement | null>, bounds: Bounds, margin: { x: number; y: number }, remeasure?: unknown) {
  const input = useRef<{ id: number; x: number; y: number; from: Camera; moved: boolean }>(null)
  const suppressClick = useRef(false)
  const [camera, setCamera] = useState(fitted)
  const [dragging, setDragging] = useState(false)
  const [size, setSize] = useState({ width: 900, height: 560 })

  useLayoutEffect(() => {
    const target = region.current!
    const measure = () => {
      const { width, height } = target.getBoundingClientRect()
      if (width && height) setSize((previous) => previous.width === width && previous.height === height ? previous : { width, height })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(target)
    return () => observer.disconnect()
  }, [region, remeasure])

  const fit = Math.min(1.35, (size.width - margin.x) / (bounds.right - bounds.left || 1),
    (size.height - margin.y) / (bounds.bottom - bounds.top || 1))
  const scale = fit * camera.zoom
  const centerX = (bounds.left + bounds.right) / 2
  const centerY = (bounds.top + bounds.bottom) / 2
  const x = size.width / 2 - centerX * scale + camera.x
  const y = size.height / 2 - centerY * scale + camera.y
  const position = (at: Point) => ({ left: x + at.x * scale, top: y + at.y * scale })
  const inView = (at: Point, inset = 18) => {
    const { left, top } = position(at)
    return left >= inset && left <= size.width - inset && top >= inset && top <= size.height - inset
  }
  const halfWidth = (size.width / 2 - 8) / scale
  const halfHeight = (size.height / 2 - 8) / scale
  /** The world-space frame labels must stay inside while the view is fitted. */
  const isCentered = camera.zoom <= 1 && camera.x === 0 && camera.y === 0
  const frame = useMemo(() => isCentered ? {
    left: centerX - halfWidth, right: centerX + halfWidth, top: centerY - halfHeight, bottom: centerY + halfHeight,
  } : undefined, [isCentered, centerX, centerY, halfWidth, halfHeight])

  function bound(next: Camera): Camera {
    const limit = (offset: number, extent: number) => {
      const max = extent * (0.45 + Math.max(0, next.zoom - 1) / 2)
      return Math.max(-max, Math.min(max, offset))
    }
    return { x: limit(next.x, size.width), y: limit(next.y, size.height), zoom: next.zoom }
  }

  const zoom = (factor: number, anchor = { x: size.width / 2, y: size.height / 2 }) => setCamera(({ x, y, zoom }) => {
    const next = Math.min(cameraLimits.max, Math.max(cameraLimits.min, zoom * factor))
    const ratio = next / zoom
    return bound({ x: x * ratio + (anchor.x - size.width / 2) * (1 - ratio),
      y: y * ratio + (anchor.y - size.height / 2) * (1 - ratio), zoom: next })
  })
  const reset = () => setCamera(fitted)

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const shifts: Record<string, Point> = {
      ArrowLeft: { x: 44, y: 0 }, ArrowRight: { x: -44, y: 0 },
      ArrowUp: { x: 0, y: 44 }, ArrowDown: { x: 0, y: -44 },
    }
    const shift = shifts[event.key]
    if (shift) {
      if (event.target !== event.currentTarget) return
      setCamera((current) => bound({ ...current, x: current.x + shift.x, y: current.y + shift.y }))
    } else if (event.key === '+' || event.key === '=' || event.key === '-') {
      const { left, top } = event.currentTarget.getBoundingClientRect()
      const target = event.target instanceof HTMLButtonElement ? event.target.getBoundingClientRect() : undefined
      zoom(event.key === '-' ? 1 / cameraLimits.step : cameraLimits.step, target && {
        x: target.left + target.width / 2 - left, y: target.top + target.height / 2 - top,
      })
    } else if (event.key === 'Home') reset()
    else return
    event.preventDefault()
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary) return
    suppressClick.current = false
    if (event.pointerType === 'touch') return
    input.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from: camera, moved: false }
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = input.current
    if (!drag || drag.id !== event.pointerId) return
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    if (!drag.moved && Math.hypot(dx, dy) < 5) return
    if (!drag.moved) {
      drag.moved = true
      event.currentTarget.setPointerCapture(event.pointerId)
      setDragging(true)
    }
    suppressClick.current = true
    setCamera(bound({ x: drag.from.x + dx, y: drag.from.y + dy, zoom: drag.from.zoom }))
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (input.current?.id !== event.pointerId) return
    input.current = null
    setDragging(false)
  }

  return {
    camera, scale, x, y, size, frame, dragging, position, inView, zoom, reset,
    handlers: {
      onKeyDown, onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp,
      onPointerLeave: onPointerUp, onLostPointerCapture: onPointerUp,
      onClickCapture: (event: { detail: number; preventDefault: () => void; stopPropagation: () => void }) => {
        if (suppressClick.current && event.detail > 0) { event.preventDefault(); event.stopPropagation() }
      },
    },
  }
}
