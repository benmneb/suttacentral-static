/**
 * Build Stats
 *
 * Prints the stats from `src/helpers/buildStats.js` after a build, plus `_site`'s file counts,
 * and adds them to `$GITHUB_OUTPUT` in CI as one `stats` JSON value.
 * Never throws or exits non-zero, so stats can't break a build.
 */

import fs from 'fs'
import { collect } from '../src/helpers/buildStats.js'

function fileCounts() {
  const files = fs
    .readdirSync('_site', { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
  const parent = entry => entry.parentPath.replaceAll('\\', '/')
  return {
    html_count: files.filter(entry => entry.name.endsWith('.html')).length,
    search_count: files.filter(entry => /^_site\/pagefind/.test(parent(entry)))
      .length,
    total_count: files.length,
  }
}

try {
  const stats = { ...collect(), ...fileCounts() }
  console.log(
    Object.entries(stats)
      .map(([key, value]) => `${key}=${value}`)
      .join('\n')
  )
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `stats=${JSON.stringify(stats)}\n`
    )
  }
} catch (e) {
  console.warn('Could not collect build stats:', e.message)
}
