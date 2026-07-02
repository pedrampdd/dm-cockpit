import type { EventEmitter } from 'node:events'
import type { Request, Response } from 'express'

export function sseHandler(bus: EventEmitter) {
  void bus
  return (req: Request, res: Response) => {
    res.status(501).json({ error: 'not implemented' })
  }
}
