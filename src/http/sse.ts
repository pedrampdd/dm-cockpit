import type { EventEmitter } from 'node:events'
import type { Request, RequestHandler, Response } from 'express'

export function sseHandler(bus: EventEmitter): RequestHandler {
  return (req: Request, res: Response) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    })
    res.write('retry: 2000\n\n')
    const send = () => res.write('event: changed\ndata: {}\n\n')
    bus.on('changed', send)
    const heartbeat = setInterval(() => res.write(': hb\n\n'), 25000)
    req.on('close', () => {
      bus.off('changed', send)
      clearInterval(heartbeat)
    })
  }
}
