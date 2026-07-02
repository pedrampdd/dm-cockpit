import { watch, type FSWatcher } from 'chokidar'

export function watchCampaign(dir: string, onChange: () => void): FSWatcher {
  const watcher = watch(dir, { ignoreInitial: true, ignored: /(^|[\\/])\./ })
  let timer: NodeJS.Timeout | null = null
  const fire = () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(onChange, 200)
  }
  watcher.on('add', fire).on('change', fire).on('unlink', fire)
  return watcher
}
