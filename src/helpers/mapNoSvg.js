/**
 * Map Without SVG
 *
 * Where SVG is off, as in Tor Browser's Safest level, each `<svg>` and `<use>` is a plain element, so /map and
 * the mini maps would show only their labels. These draw them anyway:
 *
 * - `_site/map/<layer>.<hash>.png`: a mask of each of base.svg's land, rivers, borders and outlines, cut to its
 *   own box, which the page colours with the SVG's variables
 * - `mapNoSvgCss` and `miniMapNoSvgCss`: the rules that place and colour them, and show the markers as emoji,
 *   inline in the head of the pages with a map
 *
 * Each map `<svg>` sets `--if-svg: none` in its style attribute, which a plain element ignores, so only where
 * SVG is off do the masks load and the layers take a colour.
 *
 * Lives here, not in `data/`, as every file in there becomes global data.
 */

import path from 'node:path'
import sharp from 'sharp'
import { markerEmoji } from './mapMarkers.js'
import { assetUrl, minifyCssCode, writeHashedAssets } from './minifyAssets.js'
import { outputDir } from './outputDir.js'

// Pixels per map unit, about what /map's first view and the mini maps show
const SCALE = 5

// Line widths in map units, as base.svg draws them in pixels
const THIN = 0.75 / SCALE
const JOURNEY = 2.5 / SCALE

// Each mask's box in map units and its URL, by its name in base.svg
let masks = new Map()

// The masks last drawn, as `pnpm dev` writes the map again on each change
let drawn = { key: '', files: [] }

const shapeName = id => id.replace('place', 'shape')

const fill = 'fill:#000'
const line = width =>
  `fill:none;stroke:#000;stroke-width:${width};stroke-linejoin:round;stroke-linecap:round`

/** The [left, top, right, bottom] of base.svg path data, whose parts are an absolute M and relative l steps */
function pathBounds(d) {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity]
  for (const part of d.split('M').slice(1)) {
    const numbers = part.match(/-?(?:\d+\.?\d*|\.\d+)/g).map(Number)
    let [x, y] = [0, 0]
    for (let i = 0; i < numbers.length; i += 2) {
      x = i ? x + numbers[i] : numbers[i]
      y = i ? y + numbers[i + 1] : numbers[i + 1]
      bounds[0] = Math.min(bounds[0], x)
      bounds[1] = Math.min(bounds[1], y)
      bounds[2] = Math.max(bounds[2], x)
      bounds[3] = Math.max(bounds[3], y)
    }
  }
  return bounds
}

/** A [left, top, right, bottom] as an [x, y, width, height] on whole pixels, so its mask fills it exactly */
function pixelBox([left, top, right, bottom]) {
  const x = Math.floor(left * SCALE) / SCALE
  const y = Math.floor(top * SCALE) / SCALE
  return [
    x,
    y,
    Math.ceil((right - x) * SCALE) / SCALE,
    Math.ceil((bottom - y) * SCALE) / SCALE,
  ].map(n => Math.round(n * 100) / 100)
}

/** A path's mask, black at the opacity it's drawn with */
function maskPng({ d, box: [x, y, width, height], style }) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(width * SCALE)}" height="${Math.round(height * SCALE)}" viewBox="${x} ${y} ${width} ${height}"><path style="${style}" d="${d}"/></svg>`
  return sharp(Buffer.from(svg))
    .png({ compressionLevel: 9, palette: true })
    .toBuffer()
}

/**
 * Writes the masks of the map from `mapPlaces.js`'s `mapData()`. The land, rivers and borders are cut to what
 * /map first shows and the mini maps' views, each in the same box
 */
export async function writeMapMasks({ base, layers, places }) {
  const views = [base.viewBox, ...Object.values(places).map(p => p.view)].map(
    view => view.split(' ').map(Number)
  )
  const clip = [
    Math.min(...views.map(([x]) => x)),
    Math.min(...views.map(([, y]) => y)),
    Math.max(...views.map(([x, , width]) => x + width)),
    Math.max(...views.map(([, y, , height]) => y + height)),
  ]
  const shapeBox = (d, pad) => {
    const [left, top, right, bottom] = pathBounds(d)
    const box = [
      Math.max(left - pad, clip[0]),
      Math.max(top - pad, clip[1]),
      Math.min(right + pad, clip[2]),
      Math.min(bottom + pad, clip[3]),
    ]
    return box[2] > box[0] && box[3] > box[1] ? pixelBox(box) : null
  }
  const baseBox = pixelBox(clip)
  const toDraw = [
    { name: 'land', d: base.land, box: baseBox, style: fill },
    { name: 'rivers', d: base.rivers, box: baseBox, style: line(THIN) },
    {
      name: 'borders',
      d: base.borders,
      box: baseBox,
      style: `${line(THIN)};stroke-dasharray:${4 / SCALE} ${3 / SCALE}`,
    },
    ...layers
      .flatMap(layer => layer.places.filter(place => place.shape?.d))
      .map(({ id, shape }) => ({
        name: shapeName(id),
        d: shape.d,
        box: shapeBox(shape.d, shape.type === 'line' ? JOURNEY / 2 : 0),
        style: shape.type === 'line' ? line(JOURNEY) : fill,
      })),
  ].filter(({ d, box }) => d && box)

  const key = JSON.stringify(toDraw)
  if (drawn.key !== key) {
    drawn = {
      key,
      files: await Promise.all(
        toDraw.map(async layer => ({
          file: `${layer.name}.png`,
          content: await maskPng(layer),
        }))
      ),
    }
  }
  writeHashedAssets(path.join(outputDir, 'map'), '/map', drawn.files)
  masks = new Map(
    toDraw.map(({ name, box }) => [name, { box, url: assetUrl(`${name}.png`) }])
  )
  console.log(
    `🗺️  Wrote ${toDraw.length} masks of the map, for where SVG is off`
  )
}

// No prefixes or fallbacks, as only Tor Browser turns SVG off
const css = code => minifyCssCode('mapNoSvg.css', code, {})

// Each layer in its box of map units (--l --t --w --h), in the view's (--x0 --y0 --width --height). Not by
// width and height, which a real <use> of a marker takes
const layerRule = scope => `
  ${scope} use {
    position: absolute;
    left: calc((var(--l) - var(--x0)) / var(--width) * 100%);
    top: calc((var(--t) - var(--y0)) / var(--height) * 100%);
    right: calc((var(--x0) + var(--width) - var(--l) - var(--w)) / var(--width) * 100%);
    bottom: calc((var(--y0) + var(--height) - var(--t) - var(--h)) / var(--height) * 100%);
    background-color: var(--if-svg, var(--c));
    mask: var(--if-svg, var(--m)) 0 0 / 100% 100% no-repeat;
  }
`

const centred = `
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
`

// By href, not class, as a plain element's class may not count
const MAP = css(`
  ${layerRule('.map-frame > svg')}

  .interactive-map:not(:has(#map-layer-today:checked)) use[href$='#borders'] {
    display: none;
  }

  .map-places use[href*='#marker-']::before {
    ${centred}
  }
`)

// The base under a mini map's place is the land with the rivers on it, and a point is in the middle
const MINI_MAP = css(`
  ${layerRule('.mini-map svg')}

  .mini-map use[href$='#base']::before {
    content: '';
    position: absolute;
    inset: 0;
    background-color: var(--if-svg, var(--map-river));
    mask: var(--if-svg, var(--rivers)) 0 0 / 100% 100% no-repeat;
  }
`)

const MINI_MAP_POINT = css(`
  .mini-map use[href*='#marker-'] {
    --l: calc(var(--x0) + var(--width) / 2 - 3);
    --t: calc(var(--y0) + var(--height) / 2 - 3);
    --w: 6;
    --h: 6;
    font-size: 1.5rem;
  }

  .mini-map use[href*='#marker-']::before {
    ${centred}
  }
`)

const boxVars = ([l, t, w, h]) => `--l:${l};--t:${t};--w:${w};--h:${h}`
const url = name => `url(${masks.get(name).url})`
const emoji = icon =>
  `use[href$="#marker-${icon}"]::before{content:"${markerEmoji[icon] ?? '📍'}"/""}`

/** /map's rules, from `mapPlaces.js`'s `mapData()`, or none without the masks */
export function mapNoSvgCss({ layers }) {
  if (!masks.has('land')) return ''
  const shapes = layers.flatMap((layer, i) => {
    const drawn = layer.places.filter(({ id }) => masks.has(shapeName(id)))
    return [
      drawn.length > 0 &&
        `.interactive-map:has(#map-layer-${i + 1}:not(:checked)) use[href*="#shape-${i + 1}-"]{display:none}`,
      ...drawn.map(({ id, shape }) => {
        const name = shapeName(id)
        const colour =
          shape.type === 'area'
            ? `color-mix(in srgb,${shape.fill} ${Math.round(shape.fillOpacity * 1000) / 10}%,transparent)`
            : 'var(--fg-alt-3)'
        return `use[href$="#${name}"]{${boxVars(masks.get(name).box)};--m:${url(name)};--c:${colour}}`
      }),
    ]
  })
  return [
    MAP,
    `.map-frame>svg{${boxVars(masks.get('land').box)}}`,
    `use[href$="#land"]{--m:${url('land')};--c:var(--map-land)}`,
    `use[href$="#rivers"]{--m:${url('rivers')};--c:var(--map-river)}`,
    `use[href$="#borders"]{--m:${url('borders')};--c:var(--map-coast)}`,
    ...shapes.filter(Boolean),
    ...Object.keys(markerEmoji).map(emoji),
  ].join('')
}

/** The rules for a /define page's mini maps, of its dictionary entries' places, or none if it has none */
export function miniMapNoSvgCss(entries, { places }) {
  const onMap = [
    ...new Set(
      entries
        .filter(entry => entry.mapTag)
        .map(entry => places[entry.mapView])
        .filter(Boolean)
    ),
  ]
  if (!masks.has('land') || !onMap.length) return ''
  const points = onMap.filter(({ type }) => type === 'point')
  return [
    MINI_MAP,
    points.length > 0 && MINI_MAP_POINT,
    `.mini-map svg{position:relative;overflow:hidden;${boxVars(masks.get('land').box)}}`,
    `.mini-map use[href$="#base"]{--m:${url('land')};--c:var(--map-land);--rivers:${url('rivers')}}`,
    ...onMap.map(({ id, view }) => {
      const [x0, y0, width, height] = view.split(' ')
      const scope =
        onMap.length > 1 ? `.mini-map:has([href$="#${id}"])` : '.mini-map'
      return `${scope}{--x0:${x0};--y0:${y0};--width:${width};--height:${height}}`
    }),
    ...onMap
      .filter(({ id }) => masks.has(shapeName(id)))
      .map(({ id, type }) => {
        const name = shapeName(id)
        const colour =
          type === 'area'
            ? 'color-mix(in srgb,var(--primary-color) 25%,transparent)'
            : 'var(--primary-color)'
        return `use[href$="#${name}"]{${boxVars(masks.get(name).box)};--m:${url(name)};--c:${colour}}`
      }),
    ...new Set(points.map(({ icon }) => emoji(icon))),
  ]
    .filter(Boolean)
    .join('')
}
