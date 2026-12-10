import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { VERSION } from '../src/service/runner.js'

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  version: string
  scripts: Record<string, string>
}

describe('package manifest', () => {
  it('reports the published version from /health', () => {
    expect(VERSION).toBe(pkg.version)
  })

  it('loads .env for the scripts the README and INTEGRATION.md tell people to copy .env.example for', () => {
    // The service reads process.env only. Without --env-file-if-exists a copied
    // .env is silently ignored and the service starts with every default.
    expect(pkg.scripts['start']).toContain('--env-file-if-exists=.env')
    expect(pkg.scripts['dev']).toContain('--env-file-if-exists=.env')
  })
})
