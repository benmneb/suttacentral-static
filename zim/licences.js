/**
 * What the ZIM leaves out, so Kiwix can list it: texts SuttaCentral has only by
 * permission, under "all rights reserved", or with no licence stated, and images
 * credited to others with no licence. Anything under a public licence that lets
 * it be shared stays, non-commercial and no-derivatives ones included.
 */
import { readFileSync } from 'fs'
import { join } from 'path'

/** Root-language editions that say they're here by permission, though /licensing calls the roots public domain */
const PERMISSION_ROOTS = new Set(['pra/pts', 'san/bernhard'])

/** Translators whose texts say nothing of a licence but are public domain by age */
const PUBLIC_DOMAIN_BY_AGE = new Set(['en/beal', 'en/rockhill'])

/** Site pages from others with no licence, ie Wisdom's introduction to the AN */
export const DROPPED_PAGES = new Set(['an-introduction-bodhi'])

/** Images under `images/` by name before their hash, left out with the figure that shows them */
export const DROPPED_IMAGES = new Set([
  'pirivena-monks-walking',
  'birchbark_w400',
  'Life_of_Buddha_Burmese_Manuscript_22_Volume_1_Wellcom',
])

/** Images under `images/` already checked as SuttaCentral's own or free to share */
const REVIEWED_IMAGES = new Set([
  'favicon-250x250',
  'favicon-32x32',
  'favicon-64x64',
  'og-image',
  'og-image2',
  'an-book',
  'dhp-book',
  'dn-book',
  'iti-book',
  'mn-book',
  'pli-tv-vi-book',
  'sn-book',
  'snp-book',
  'thag-book',
  'thig-book',
  'ud-book',
  'editions-kn-wet',
  'dn20',
  'jambudipa_map',
  'brahmali',
  'sujato',
  'cc-zero',
  'bodhisatta-entering-womb',
  'bodhisatta-mata',
  'bodhisatta-mata-vision',
  'bodhisatta-received',
  'bodhisatta-stands',
  'bodhisatta-tusita',
  'buddha-ananda-final-lesson',
])

const STATEMENT =
  /public domain|creative commons|\bCC0\b|\bCC BY|free distribution|you may copy, reformat/i
const PERMISSION = /permission|consent/i

/** An image's name before the 10-character hash the build gives it, ie "dn20" for "dn20-Uwo6591X4G.avif" */
export function imageStem(file) {
  const name = file.split('/').pop()
  return name.replace(/-[\w-]{10}(\.\w+)$/, '$1').replace(/\.\w+$/, '')
}

/** A page's info popover as text */
function infoText(html) {
  const info = html.match(/<article id="info" popover>([\s\S]*?)<\/article>/)
  return info?.[1].replace(/<[^>]+>/g, ' ') ?? ''
}

/**
 * Whether a text page may go in the ZIM, and a warning where that needs a person's eye
 * @param {string} key - its language and author, ie "en/sujato"
 * @param {string} html
 * @returns {{ keep: boolean, warning?: string }}
 */
export function keepText(key, html) {
  if (PERMISSION_ROOTS.has(key)) return { keep: false }
  const info = infoText(html)
  const isRoot = html.includes('"exampleOfWork"')
  if (html.includes('"license":') || STATEMENT.test(info)) return { keep: true }
  // Every translation in bilara-data is CC0
  if (!isRoot && html.includes('class="segment"')) return { keep: true }
  if (isRoot) {
    return PERMISSION.test(info)
      ? {
          keep: true,
          warning: `${key}'s root text mentions permission: add it to PERMISSION_ROOTS in zim/licences.js if it's only here by that`,
        }
      : { keep: true }
  }
  return { keep: PUBLIC_DOMAIN_BY_AGE.has(key) }
}

/** Whether a page in `_site` is a text, ie "mn1/en/sujato/index.html" */
export function isText(html) {
  return (
    html.includes('"translationOfWork"') || html.includes('"exampleOfWork"')
  )
}

/**
 * The ZIM paths of the pages to leave out, with how many of each language and author
 * @param {string} siteDir
 * @param {string[]} files - every file in it
 * @returns {{ pages: Set<string>, counts: Map<string, number>, warnings: string[] }}
 */
export function droppedPages(siteDir, files) {
  const pages = new Set(DROPPED_PAGES)
  const counts = new Map()
  const warnings = new Set()
  for (const file of files) {
    const parts = file.split('/')
    if (parts[0] === 'images') {
      const stem = imageStem(file)
      if (!DROPPED_IMAGES.has(stem) && !REVIEWED_IMAGES.has(stem)) {
        warnings.add(
          `${file} hasn't had its licence checked: add "${stem}" to REVIEWED_IMAGES or DROPPED_IMAGES in zim/licences.js`
        )
      }
      continue
    }
    if (parts.length !== 4 || parts[3] !== 'index.html') continue
    const html = readFileSync(join(siteDir, file), 'utf8')
    if (!isText(html)) continue
    const key = `${parts[1]}/${parts[2]}`
    const { keep, warning } = keepText(key, html)
    if (warning) warnings.add(warning)
    if (keep) continue
    pages.add(parts.slice(0, 3).join('/'))
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return { pages, counts, warnings: [...warnings] }
}

/** Whether a file in `_site` is an image the ZIM leaves out */
export function isDroppedImage(file) {
  return file.startsWith('images/') && DROPPED_IMAGES.has(imageStem(file))
}
