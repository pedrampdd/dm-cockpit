import { useEffect, useRef } from 'react'

export function useSse(onChanged: () => void): void {
  const cb = useRef(onChanged)
  cb.current = onChanged
  useEffect(() => {
    const es = new EventSource('/api/events')
    const handler = () => cb.current()
    es.addEventListener('changed', handler)
    return () => es.close()
  }, [])
}
