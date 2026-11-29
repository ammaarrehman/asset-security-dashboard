import { useLayoutEffect, useRef } from 'react'

/** Let the remaining rows settle when a record change removes a recommendation. */
export function useRecommendationMotion(count: number, scope: string, layoutKey: string) {
  const list = useRef<HTMLOListElement>(null)
  const counter = useRef<HTMLParagraphElement>(null)
  const previous = useRef<{ count: number; scope: string; tops: Map<string, number> }>(undefined)
  useLayoutEffect(() => {
    const items = Array.from(list.current?.querySelectorAll<HTMLElement>('[data-recommendation]') ?? [])
    const tops = new Map(items.map((row) => [row.dataset.recommendation!, row.offsetTop]))
    const before = previous.current
    previous.current = { count, scope, tops }
    if (!before || before.scope !== scope || count >= before.count || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const animations = items.flatMap((row) => {
      const id = row.dataset.recommendation!
      const top = before.tops.get(id)
      const delta = top === undefined ? 0 : top - (tops.get(id) ?? top)
      return delta ? [row.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], {
        duration: 240, easing: 'ease-out',
      })] : []
    })
    const step = counter.current?.animate([{ transform: 'translateY(3px)', opacity: 0.7 }, {
      transform: 'none', opacity: 1,
    }], { duration: 200, easing: 'ease-out' })
    return () => { animations.forEach((animation) => animation.cancel()); step?.cancel() }
  }, [count, scope, layoutKey])
  return { list, counter }
}
