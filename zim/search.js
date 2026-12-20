/**
 * The ZIM's own search bundles, as `pnpm build:search` makes the site's but without
 * the pages the ZIM leaves out, as Pagefind's fragments hold each page's text.
 *
 * The main bundle comes from Pagefind's Node API with `pagefind.yml`'s settings, the
 * others from `tools/searchExtras.js` and `tools/cleanupPagefind.js`, all written to
 * `outDir` and never `_site`.
 */
import { execFileSync } from 'child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { dirname, join, resolve } from 'path'
import * as pagefind from 'pagefind'
import { fileURLToPath } from 'url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const READ_CONCURRENCY = 64

/** Files `build:search` writes into `_site`, which the ZIM takes from its own instead */
export function isSearchOutput(file) {
  return (
    /^pagefind[^/]*\//.test(file) ||
    /^search\/(refs|texts)\//.test(file) ||
    ['search/collections.json', 'search/hant.json', 'hans.json'].includes(file)
  )
}

/** `pagefind.yml`'s settings as `createIndex` takes them */
function pagefindConfig() {
  const config = { excludeSelectors: [] }
  let list = null
  for (const line of readFileSync(join(root, 'pagefind.yml'), 'utf8').split(
    '\n'
  )) {
    const text = line.replace(/\s+#.*$/, '').trimEnd()
    if (!text.trim()) continue
    const item = text.match(/^\s+-\s+'(.*)'$/)
    if (item && list) {
      list.push(item[1])
      continue
    }
    const [, key, value] = text.match(/^(\w+):\s*(?:'(.*)')?$/) ?? []
    list = null
    if (key === 'site') continue
    else if (key === 'force_language') config.forceLanguage = value
    else if (key === 'exclude_selectors') list = config.excludeSelectors
    else
      throw new Error(`pagefind.yml's "${line}" needs adding to zim/search.js`)
  }
  return config
}

/**
 * Writes the search bundles of `pages` into `outDir`
 * @param {string} siteDir
 * @param {string} outDir
 * @param {string[]} pages - the HTML files in `siteDir` to index
 * @param {string[]} skipped - its text and site pages to leave out of the other bundles
 */
export async function buildSearch(siteDir, outDir, pages, skipped) {
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })
  const started = Date.now()

  const { index, errors } = await pagefind.createIndex(pagefindConfig())
  if (errors.length) throw new Error(errors.join(', '))
  for (let i = 0; i < pages.length; i += READ_CONCURRENCY) {
    await Promise.all(
      pages.slice(i, i + READ_CONCURRENCY).map(async sourcePath => {
        const { errors } = await index.addHTMLFile({
          sourcePath,
          content: readFileSync(join(siteDir, sourcePath), 'utf8'),
        })
        if (errors.length)
          throw new Error(`${sourcePath}: ${errors.join(', ')}`)
      })
    )
  }
  const written = await index.writeFiles({
    outputPath: join(outDir, 'pagefind'),
  })
  if (written.errors.length) throw new Error(written.errors.join(', '))
  await pagefind.close()
  console.log(`  Indexed ${pages.length} pages for search`)

  const skipFile = join(outDir, 'skipped.json')
  writeFileSync(skipFile, JSON.stringify(skipped))
  const env = {
    ...process.env,
    SEARCH_SITE_DIR: resolve(siteDir),
    SEARCH_OUT_DIR: resolve(outDir),
    SEARCH_SKIP: resolve(skipFile),
    PAGEFIND_DIR: resolve(outDir),
  }
  for (const script of ['tools/searchExtras.js', 'tools/cleanupPagefind.js']) {
    execFileSync(process.execPath, [script], {
      cwd: root,
      env,
      stdio: 'inherit',
    })
  }
  rmSync(skipFile)
  const seconds = Math.round((Date.now() - started) / 1000)
  console.log(`  Search built (${seconds}s)`)
}
