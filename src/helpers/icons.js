/**
 * Icons
 *
 * Each icon is an empty `<i>` drawn by a CSS mask. Its `--emoji` in src/styles shows instead where there are no
 * masks, or where SVG images don't load, as in Tor Browser's Safest level.
 */

import fs from 'node:fs'

const STYLES_DIR = new URL('../styles/', import.meta.url)

/** Each icon's name, from the rules in src/styles that give it an emoji */
export const iconNames = new Set(
  fs
    .readdirSync(STYLES_DIR)
    .filter(file => file.endsWith('.css'))
    .flatMap(file => [
      ...fs
        .readFileSync(new URL(file, STYLES_DIR), 'utf8')
        .matchAll(/([^{}]*)\{[^{}]*--emoji: '[^']+';[^{}]*\}/g),
    ])
    .flatMap(([, selector]) =>
      [...selector.matchAll(/\.i-(\w+)/g)].map(([, name]) => name)
    )
)

/** An icon's `<i>`, with `size` as an extra class, ie "mini" */
export function iconHtml(name, size) {
  if (!iconNames.has(name)) throw new Error(`No icon called "${name}"`)
  return `<i class="icon${size ? ` ${size}` : ''} i-${name}"></i>`
}
