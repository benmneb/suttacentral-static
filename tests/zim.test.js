/**
 * The ZIM's changes to `_site`.
 *
 * Kiwix readers serve a ZIM under a prefix of their own, so a URL that misses
 * here only shows up in a reader, after a full build.
 */

import assert from 'node:assert/strict'
import fs from 'node:fs'
import { describe, it } from 'node:test'
import { minifyHtmlCode } from '../src/helpers/minifyAssets.js'
import { imageStem, isDroppedImage, keepText } from '../zim/licences.js'
import {
  entryPath,
  patchPagefind,
  relativeUrl,
  rewriteHtml,
  rewriteScript,
} from '../zim/rewrite.js'
import { isSearchOutput } from '../zim/search.js'

describe('ZIM paths', () => {
  it('stores pages at their web URL', () => {
    assert.equal(entryPath('mn1/en/sujato/index.html'), 'mn1/en/sujato')
    assert.equal(entryPath('d/index.html'), 'd')
  })

  it('keeps the home page and other files as they are', () => {
    assert.equal(entryPath('index.html'), 'index.html')
    assert.equal(
      entryPath('styles/styles.1fb90037.css'),
      'styles/styles.1fb90037.css'
    )
  })

  it('leaves out what only a web server uses', () => {
    for (const file of [
      '404.html',
      'scripts/404.85885d32.js',
      'robots.txt',
      'sitemap-1.xml',
    ]) {
      assert.equal(entryPath(file), null)
    }
  })
})

describe('ZIM links', () => {
  it('go from the page to a sibling, cousin or asset', () => {
    assert.equal(relativeUrl('mn1/en/sujato', '/mn1/en/bodhi'), 'bodhi')
    assert.equal(relativeUrl('mn1/en/sujato', '/mn1/pli/ms'), '../pli/ms')
    assert.equal(
      relativeUrl('mn1/en/sujato', '/styles/a.css'),
      '../../styles/a.css'
    )
    assert.equal(relativeUrl('mn1/en/sujato', '/mn1'), '../../mn1')
  })

  it('go from a top-level page', () => {
    assert.equal(relativeUrl('mn', '/mn1/en/sujato'), 'mn1/en/sujato')
    assert.equal(relativeUrl('index.html', '/sutta'), 'sutta')
  })

  it('go home to index.html', () => {
    assert.equal(relativeUrl('mn1/en/sujato', '/'), '../../index.html')
    assert.equal(relativeUrl('sutta', '/'), 'index.html')
  })

  it('keep a query and fragment', () => {
    assert.equal(
      relativeUrl('mn1/en/sujato', '/sn56.11/en/sujato#4.4'),
      '../../sn56.11/en/sujato#4.4'
    )
    assert.equal(
      relativeUrl('search', '/search?query=by:sujato'),
      'search?query=by:sujato'
    )
  })

  it('drop a trailing slash, as pages have none', () => {
    assert.equal(
      relativeUrl('sutta', '/an2.265/en/sujato/'),
      'an2.265/en/sujato'
    )
  })

  it("don't start with what reads as a scheme", () => {
    assert.equal(relativeUrl('index.html', '/a:b'), './a:b')
  })

  it('resolve in a browser to where the web URL goes', () => {
    for (const [from, url] of [
      ['mn1/en/sujato', '/mn1/pli/ms#1.1'],
      ['define/aggāḷave cetiye', '/define/aggāḷave%20cetiye'],
      ['mn', '/map/base.svg#base'],
    ]) {
      const base = new URL(encodeURI(from), 'http://zim/content/book/')
      assert.equal(
        new URL(relativeUrl(from, url), base).href,
        new URL(url.slice(1), 'http://zim/content/book/').href
      )
    }
  })
})

const layout = await minifyHtmlCode(
  fs
    .readFileSync(
      new URL('../src/layouts/base.liquid', import.meta.url),
      'utf8'
    )
    // The analytics script is all Liquid, so stands in as a plain remote script
    .replace(
      /<script[^>]*_siteMetaData\.analytics\.src[\s\S]*?<\/script>/,
      '<script src="https://stats.invalid/script.js" async></script>'
    )
    .replace(/{%[\s\S]*?%}|{{[\s\S]*?}}/g, '')
)

describe('ZIM pages', () => {
  const page = layout.replace(
    '<body></body>',
    '<body><a href="/mn1/pli/ms">MN</a><img src="/images/a.png" alt=""><a href="https://suttacentral.net/mn1">.net</a><a href="#top">Top</a><a href="//example.com">x</a></body>'
  )
  const { html, links } = rewriteHtml(page, 'mn1/en/sujato')
  const outside = /<script[^>]*\ssrc="https?:/

  it('make root-absolute links relative', () => {
    assert.match(html, /href="\.\.\/pli\/ms"/)
    assert.match(html, /src="\.\.\/\.\.\/images\/a\.png"/)
    assert.ok(links.every(({ original }) => /^\/(?!\/)/.test(original)))
  })

  it('leave other links alone', () => {
    assert.match(html, /href="https:\/\/suttacentral\.net\/mn1"/)
    assert.match(html, /href="#top"/)
    assert.match(html, /href="\/\/example\.com"/)
  })

  it('drop the layout’s outside scripts, ie analytics', t => {
    if (!outside.test(layout)) return t.skip('the layout has none')
    assert.doesNotMatch(html, outside)
  })

  it('load the ZIM script first', () => {
    assert.match(
      html,
      /<meta charset="utf-8"><script src="\.\.\/\.\.\/scripts\/zim\.js"><\/script>/
    )
  })

  it('load the ZIM stylesheet last', () => {
    assert.match(
      html,
      /<link rel="stylesheet" href="\.\.\/\.\.\/styles\/zim\.css"><\/head>/
    )
  })
})

describe('ZIM scripts', () => {
  it('find files from the ZIM root', () => {
    assert.equal(
      rewriteScript(
        'fetch("/hans.json");import(`/pagefind-${a}/pagefind.js`)',
        'a.js'
      ),
      'fetch(scxZimRoot+"hans.json");import(`${scxZimRoot}pagefind-${a}/pagefind.js`)'
    )
  })

  it('build links from the ZIM root', () => {
    assert.equal(
      rewriteScript('`<a href="/map#${t}">`;e.src="/scripts/x.js"', 'a.js'),
      '`<a href="${scxZimRoot}map#${t}">`;e.src=scxZimRoot+"scripts/x.js"'
    )
  })

  it('keep the search page’s own URL checks working', () => {
    assert.equal(
      rewriteScript(
        'e.pathname.includes("/search")&&1;e.pathname="/search";t.closest(\'a[href^="/search?"]\')',
        'a.js'
      ),
      'e.pathname.includes("/search")&&1;e.pathname=new URL(scxZimRoot+"search").pathname;t.closest(\'a[href*="search?"]\')'
    )
  })

  it('leave plain slashes alone', () => {
    const code = 'e.split("/");`/`;a/b;"</a>"'
    assert.equal(rewriteScript(code, 'a.js'), code)
  })

  it('stop the build on a URL no rule covers', () => {
    assert.throws(() => rewriteScript('location.replace("/404")', 'a.js'))
  })

  // Pagefind's own fullUrl, as 1.5 has it
  const FULL_URL =
    'fullUrl(raw){return(this.baseUrl+"/"+raw).replace(/\\/+/g,"/")}'
  const pagefind = baseUrl =>
    Object.assign(
      new Function(`return {${patchPagefind(FULL_URL, 'p.js')}}`)(),
      { baseUrl }
    )

  it('make Pagefind results the ZIM paths of pages', () => {
    assert.equal(
      pagefind('/content/book/').fullUrl('/mn1/en/sujato/'),
      '/content/book/mn1/en/sujato'
    )
    assert.equal(pagefind('/').fullUrl('/sutta/'), '/sutta')
  })

  it('keep them root-absolute on zim://, which Pagefind would mangle', () => {
    assert.equal(
      pagefind('/zim://ABC-123/').fullUrl('/mn1/en/sujato/'),
      '/mn1/en/sujato'
    )
  })

  it('stop the build when Pagefind changes', () => {
    assert.throws(() => patchPagefind('fullUrl(url){return url}', 'p.js'))
  })
})

describe('ZIM licences', () => {
  const translation = (info, extra = '') =>
    `<script type="application/ld+json">{"translationOfWork":{}${extra}}</script><main></main><article id="info" popover><p>${info}</p></article>`
  const root = info =>
    `<script type="application/ld+json">{"exampleOfWork":{}}</script><article id="info" popover><p>${info}</p></article>`

  it('keep a text with a licence in its data', () => {
    const html = translation(
      '',
      ',"license":"http://creativecommons.org/licenses/by-nc/3.0/"'
    )
    assert.equal(keepText('en/horner', html).keep, true)
  })

  it('keep a text that states its licence or that it’s public domain', () => {
    for (const info of [
      'These translations are in the public domain.',
      'Released under Creative Commons Attribution-NonCommercial 3.0.',
      'For free distribution only, as a gift of Dhamma.',
      'Terms of use: You may copy, reformat, reprint, republish, and redistribute this work',
    ]) {
      assert.equal(keepText('en/x', translation(info)).keep, true, info)
    }
  })

  it('keep a segmented translation, as bilara-data is CC0', () => {
    const html = translation('').replace(
      '<main></main>',
      '<span class="segment"></span>'
    )
    assert.equal(keepText('en/sujato', html).keep, true)
  })

  it('leave out a translation only here by permission or with no licence', () => {
    for (const info of [
      'Used with kind permission of the translator.',
      '© 2005 Buddha’s Light Publishing. All rights reserved.',
      'Translated by Bhikkhu Anālayo. Originally published in a journal.',
    ]) {
      assert.equal(keepText('en/x', translation(info)).keep, false, info)
    }
  })

  it('keep an old translation that’s public domain by age', () => {
    assert.equal(keepText('en/beal', translation('Published 1878.')).keep, true)
  })

  it('keep root texts, as /licensing has them public domain', () => {
    assert.deepEqual(keepText('san/roth', root('Edited by Gustav Roth.')), {
      keep: true,
    })
  })

  it('leave out a root text only here by permission', () => {
    assert.equal(
      keepText('pra/pts', root('Reproduced with consent.')).keep,
      false
    )
  })

  it('warn of a root text that mentions permission', () => {
    const { keep, warning } = keepText('san/x', root('Used by permission.'))
    assert.equal(keep, true)
    assert.match(warning, /PERMISSION_ROOTS/)
  })

  it('name images before their hash', () => {
    assert.equal(imageStem('images/site-pages/dn20-Uwo6591X4G.avif'), 'dn20')
    assert.equal(
      imageStem('images/site-pages/pli-tv-vi-book-3IuxuSU-_Z.avif'),
      'pli-tv-vi-book'
    )
    assert.equal(imageStem('images/favicon-32x32.png'), 'favicon-32x32')
    assert.equal(
      isDroppedImage(
        'images/site-pages/pirivena-monks-walking-Pv_wKHMBXJ.avif'
      ),
      true
    )
    assert.equal(
      isDroppedImage('images/site-pages/dn20-Uwo6591X4G.avif'),
      false
    )
  })
})

describe('ZIM pages left out', () => {
  const dropped = new Set(['sa139/en/analayo', 'an-introduction-bodhi'])
  const page = links =>
    layout.replace('<body></body>', `<body><h1>Licensing</h1>${links}</body>`)

  it('link to SuttaCentral.net instead', () => {
    const { html, links } = rewriteHtml(
      page(
        '<a href="/sa139/en/analayo" hreflang="en">A</a><a id="next" href="/sa139/en/analayo/#1.1" rel="next">B</a><a href="/an-introduction-bodhi" rel="external">C</a><a href="/sa139/en/patton">D</a>'
      ),
      'sa139',
      dropped
    )
    assert.match(
      html,
      /<a rel="external" href="https:\/\/suttacentral\.net\/sa139\/en\/analayo" hreflang="en">/
    )
    assert.match(
      html,
      /href="https:\/\/suttacentral\.net\/sa139\/en\/analayo\/#1\.1" rel="next external"/
    )
    assert.match(
      html,
      /href="https:\/\/suttacentral\.net\/an-introduction-bodhi" rel="external"/
    )
    assert.match(html, /href="sa139\/en\/patton"/)
    assert.deepEqual(
      links
        .map(({ original }) => original)
        .filter(url => url.includes('sa139')),
      ['/sa139/en/patton']
    )
  })

  it('drop the figures of images it leaves out', () => {
    const { html } = rewriteHtml(
      page(
        '<figure><img src="/images/site-pages/pirivena-monks-walking-Pv_wKHMBXJ.avif" alt=""><figcaption>Photo by <span>X</span></figcaption></figure><p>Kept</p><figure><img src="/images/site-pages/dn20-Uwo6591X4G.avif" alt=""></figure><span class="segment"><span class="illustration" role="figure"><img src="/images/illustrations/birchbark_w400-bra02BfeG0.avif" alt=""> <span class="caption">Y</span> </span></span>'
      ),
      'pirivena-project'
    )
    assert.doesNotMatch(html, /pirivena-monks|birchbark|Photo by|illustration/)
    assert.match(
      html,
      /<p>Kept<\/p><figure><img src="images\/site-pages\/dn20-Uwo6591X4G\.avif" alt=""><\/figure><span class="segment"><\/span>/
    )
  })

  it('say so on the licensing page', () => {
    const { html } = rewriteHtml(page(''), 'licensing')
    assert.match(html, /<h1>Licensing<\/h1><p>This offline ZIM copy leaves out/)
  })

  it('take the search files from the ZIM’s own build', () => {
    for (const file of [
      'pagefind/pagefind-entry.json',
      'pagefind-notes/fragment/a.pf_fragment',
      'search/refs/0.json',
      'search/texts/index.json',
      'search/collections.json',
      'search/hant.json',
      'hans.json',
    ]) {
      assert.equal(isSearchOutput(file), true, file)
    }
    for (const file of [
      'search/index.html',
      'search-filter/index.html',
      'mn1/index.html',
    ]) {
      assert.equal(isSearchOutput(file), false, file)
    }
  })
})
