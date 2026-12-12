// Ported from the core's src/routes/shell-guard.spec.ts ("every official module's page titles itself
// through docTitle too", plan/phase-module-releases.md §9): drive's pages are checked here now.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const routesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'routes')

/** Every route directory (relative to `dir`) that holds a +page.svelte. */
function pageRoutes(dir: string, rel = ''): string[] {
  const out: string[] = []
  for (const name of readdirSync(path.join(dir, rel))) {
    const r = rel ? `${rel}/${name}` : name
    if (statSync(path.join(dir, r)).isDirectory()) out.push(...pageRoutes(dir, r))
    else if (name === '+page.svelte') out.push(rel)
  }
  return out
}

describe('drive pages', () => {
  it('every page titles itself "<Page> · <Section> · eigenEnterprise" through docTitle', () => {
    const pages = pageRoutes(routesDir)
    expect(pages.length).toBeGreaterThan(0)
    const untitled = pages.filter((r) => !/<title>\{docTitle\(/.test(readFileSync(path.join(routesDir, r, '+page.svelte'), 'utf8'))).map((r) => `routes/${r}`)
    expect(untitled).toEqual([])
  })
})
