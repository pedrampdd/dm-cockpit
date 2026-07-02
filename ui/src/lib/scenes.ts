// mirrors the server's slugify (src/lib/fsx.ts) — keep in sync
export function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

export function sceneSection(outline: string, sceneId: string): string {
  const lines = outline.split('\n')
  const out: string[] = []
  let inSection = false
  for (const line of lines) {
    if (line.startsWith('## ')) {
      if (inSection) break
      inSection = slugify(line.slice(3).trim()) === sceneId
    }
    if (inSection) out.push(line)
  }
  return out.join('\n')
}
