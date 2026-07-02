import express, { type NextFunction, type Request, type Response } from 'express'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ZodError } from 'zod'
import type { AppCtx } from './ctx.js'
import { contentRoutes } from './routes/content.js'
import { combatRoutes } from './routes/combat.js'
import { sessionRoutes } from './routes/session.js'
import { aiRoutes } from './routes/ai.js'
import { sseHandler } from './sse.js'

export function createApp(ctx: AppCtx): express.Express {
  const app = express()
  app.use(express.json())
  app.get('/api/events', sseHandler(ctx.bus))
  app.use(contentRoutes(ctx))
  app.use(combatRoutes(ctx))
  app.use(sessionRoutes(ctx))
  app.use(aiRoutes(ctx))
  app.use('/api', (req: Request, res: Response) => {
    res.status(404).json({ error: 'not found' })
  })

  const uiDist = join(dirname(fileURLToPath(import.meta.url)), '../../ui/dist')
  if (existsSync(uiDist)) {
    app.use(express.static(uiDist))
    app.use((req: Request, res: Response) => {
      res.sendFile(join(uiDist, 'index.html'))
    })
  }

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    void next
    if (err instanceof ZodError) {
      res.status(422).json({ error: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') })
      return
    }
    res.status(500).json({ error: (err as Error).message })
  })
  return app
}
