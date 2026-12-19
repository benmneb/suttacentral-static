/**
 * View Settings
 *
 * Keeps the reading position when a view setting changes. Sidenotes rebuild each segment's layout, which loses
 * the browser's scroll anchor, and Safari has no scroll anchoring at all, so the first text below the menu is
 * put back where it was. Also keeps the References checkbox showing at least one group, and toggles the
 * settings and listen controls and opens the bar's menus and panels from the keyboard, with the same keys as .net
 * and a few more, unless they're turned off. And keeps a note's asterisk lit while the note is open, hides an open
 * note when N changes the view, lets Esc hide the menus and panels hovering shows, titles each highlighting line,
 * and loads word lookup and simplified characters once they're turned on.
 */
;(function () {
  'use strict'

  const PANELS = {
    u: 'contents-button',
    i: 'info-button',
    o: 'views-button',
    p: 'parallels-button',
    '[': 'listen-menu-button',
  }

  const VIEW_SETTINGS = {
    n: ['commenter', 'commenter-inline', 'commenter-side'],
    v: ['rooter', 'rooter-side'],
    f: ['rooter-first'],
    d: ['definer'],
    c: ['simplifier'],
    g: ['illustrator'],
    z: ['highlighter'],
    x: ['paralleler'],
    r: ['segmenter'],
    b: ['positioner'],
  }

  // One turned on turns on what it's under too, or the key would do nothing
  const SUB_SETTINGS = {
    m: 'segmenter-main',
    t: 'segmenter-pts',
  }

  const LISTEN_CONTROLS = {
    h: 'prev',
    j: 'playpause',
    k: 'stop',
    l: 'next',
    a: 'auto-scroll',
  }

  // Safari doesn't focus a button on click, so :focus alone never lit it
  document.addEventListener(
    'toggle',
    e => {
      const id = e.target.id
      if (!/^(comment|variant)-/.test(id ?? '')) return
      document
        .querySelector(`button[popovertarget="${CSS.escape(id)}"]`)
        ?.setAttribute('aria-expanded', String(e.newState === 'open'))
    },
    true
  )

  const viewsMenu = document.getElementById('views-menu')
  if (!viewsMenu) return

  // Esc hides what hovering shows (see text.css), until the pointer moves off it
  const dismissed = new Set()
  const bar = viewsMenu.closest('fieldset')
  const panels = ['info', 'parallels']
    .map(id => document.getElementById(id))
    .filter(Boolean)
  const invoker = el =>
    el.id
      ? document.querySelector(`[popovertarget="${CSS.escape(el.id)}"]`)
      : null

  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return
    const hovered = [
      ...(bar?.querySelectorAll(':scope > ul > li:is(:hover, :focus-within)') ??
        []),
      ...panels.filter(
        panel => panel.matches(':hover') || invoker(panel)?.matches(':hover')
      ),
    ]
    for (const el of hovered) {
      el.classList.add('dismissed')
      dismissed.add(el)
    }
  })

  for (const type of ['pointerover', 'focusin']) {
    document.addEventListener(type, e => {
      for (const el of dismissed) {
        if (el.contains(e.target) || invoker(el)?.contains(e.target)) continue
        el.classList.remove('dismissed')
        dismissed.delete(el)
      }
    })
  }

  let anchor = null

  // Not its box, which for a block starts half a line's leading above
  function textTop(el) {
    const range = document.createRange()
    range.selectNodeContents(el)
    return (range.getClientRects()[0] ?? el.getBoundingClientRect()).top
  }

  // Has to run before the checkbox flips, as the old layout is gone after
  function rememberAnchor() {
    const texts = document.querySelectorAll('main .translation > .text')
    if (!texts.length) return
    // The screen starts below the pinned menu, as text under it can't be seen
    const menuBottom = viewsMenu
      .closest('aside')
      ?.getBoundingClientRect().bottom
    const edge = Math.max(0, menuBottom ?? 0)
    let lo = 0
    let hi = texts.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (texts[mid].getBoundingClientRect().bottom <= edge) lo = mid + 1
      else hi = mid
    }
    // Hidden ones have an empty rect, so never count
    let el = texts[lo]
    let top = Infinity
    for (const text of el.closest('.segment').querySelectorAll('.text')) {
      const rect = text.getBoundingClientRect()
      if (rect.bottom > edge && rect.top < top) {
        el = text
        top = rect.top
      }
    }
    anchor = { el, top: textTop(el) }
  }

  function restoreAnchor() {
    if (!anchor) return
    const { el, top } = anchor
    // Not window.scrollBy, which after a change this big leaves Safari blank
    const correct = () => {
      document.scrollingElement.scrollTop += textTop(el) - top
    }
    correct()
    // Again next frame, after the browser's own correction
    requestAnimationFrame(() => {
      correct()
      anchor = null
    })
  }

  viewsMenu.addEventListener('pointerdown', rememberAnchor)
  viewsMenu.addEventListener('keydown', rememberAnchor)
  viewsMenu.addEventListener('change', restoreAnchor)

  // Reader views go by the hidden attribute, not CSS
  const rooter = document.getElementById('rooter')
  let rootsShown = false

  function syncRoots() {
    if (!(rooter instanceof HTMLInputElement) || rooter.checked === rootsShown)
      return
    rootsShown = rooter.checked
    for (const root of document.querySelectorAll('.segment > .root'))
      root.hidden = !rootsShown
  }

  syncRoots()
  viewsMenu.addEventListener('change', syncRoots)

  // References on always shows something
  const segmenter = document.getElementById('segmenter')
  const referenceGroups = [
    'segmenter-main',
    'segmenter-pts',
    'segmenter-others',
  ]
    .map(id => document.getElementById(id))
    .filter(el => el instanceof HTMLInputElement)

  function setChecked(el, checked) {
    el.checked = checked
    // Setting checked doesn't fire change, which saving prefs relies on
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }

  viewsMenu.addEventListener('change', e => {
    if (!(segmenter instanceof HTMLInputElement) || !referenceGroups.length)
      return
    if (!segmenter.checked || referenceGroups.some(el => el.checked)) return
    if (e.target === segmenter) setChecked(referenceGroups[0], true)
    else if (referenceGroups.includes(e.target)) setChecked(segmenter, false)
  })

  function parentOf(id) {
    return document.querySelector(`#views-menu input[aria-controls~="${id}"]`)
  }

  function hasRoom(el) {
    const li = el.closest('li')
    return !!li && getComputedStyle(li).display !== 'none'
  }

  function isShown(el) {
    const parent = parentOf(el.id)
    return (
      hasRoom(el) && !(parent instanceof HTMLInputElement && !parent.checked)
    )
  }

  // Each press turns on the next in order, then all off
  function cycle(ids) {
    const els = ids
      .map(id => document.getElementById(id))
      .filter(el => el instanceof HTMLInputElement && hasRoom(el))
    if (!els.length || !isShown(els[0])) return

    rememberAnchor()
    const level = els.findIndex(el => !el.checked)
    const next = ((level === -1 ? els.length : level) + 1) % (els.length + 1)
    els.forEach((el, i) => {
      if (el.checked !== i < next) setChecked(el, i < next)
    })
  }

  function toggleSub(id) {
    const el = document.getElementById(id)
    if (!(el instanceof HTMLInputElement) || !hasRoom(el)) return
    const parent = parentOf(id)

    rememberAnchor()
    setChecked(el, !el.checked)
    if (el.checked && parent instanceof HTMLInputElement && !parent.checked)
      setChecked(parent, true)
  }

  const viewsButton = document.getElementById('views-button')
  const listenMenu = document.getElementById('listen-menu')
  const ttsControls = listenMenu?.querySelector(':scope > .tts-controls')
  let rowsTimer

  function checkedStates() {
    const inputs = viewsMenu.querySelectorAll('input')
    return new Map([...inputs].map(el => [el, el.checked]))
  }

  let viewsOpen = false

  function clearShownRows() {
    if (!viewsOpen) removeEventListener('scroll', placeRows)
    viewsMenu.style.removeProperty('--past-tts')
    for (const menu of [viewsMenu, listenMenu]) {
      menu?.classList.remove('toast')
      for (const li of menu?.querySelectorAll(':scope > li.toasted') ?? [])
        li.classList.remove('toasted', 'pressed')
    }
  }

  function toast(menu) {
    menu.classList.add('toast')
    clearTimeout(rowsTimer)
    rowsTimer = setTimeout(clearShownRows, 1500)
  }

  function detach(panel, button) {
    const { top, bottom } = button.getBoundingClientRect()
    panel.classList.toggle(
      'detached',
      bottom < 0 || top > document.documentElement.clientHeight
    )
  }

  function placeRows() {
    if (viewsButton) detach(viewsMenu, viewsButton)
  }

  // Not on toggle, which comes after it has shown where the bar was
  viewsMenu.addEventListener('beforetoggle', e => {
    viewsOpen = e.newState === 'open'
    if (viewsOpen) {
      placeRows()
      addEventListener('scroll', placeRows, { passive: true })
    } else if (!viewsMenu.classList.contains('toast'))
      removeEventListener('scroll', placeRows)
  })

  const focusedBefore = new Map()

  for (const id of [
    'contents-button',
    'info-button',
    'parallels-button',
    'listen-menu-button',
  ]) {
    const button = document.getElementById(id)
    const panel = document.getElementById(
      button?.getAttribute('popovertarget') ?? ''
    )
    if (!button || !panel) continue
    const place = () => detach(panel, button)
    panel.addEventListener('beforetoggle', e => {
      if (e.newState === 'open') {
        place()
        addEventListener('scroll', place, { passive: true })
        return
      }
      removeEventListener('scroll', place)
      if (!focusedBefore.has(panel)) return
      const before = focusedBefore.get(panel)
      focusedBefore.delete(panel)
      const active = document.activeElement
      if (active !== button && !panel.contains(active)) return
      if (before instanceof HTMLElement && before !== document.body)
        before.focus()
      else if (active instanceof HTMLElement) active.blur()
    })
  }

  function togglePanel(id) {
    const button = document.getElementById(id)
    const panel = document.getElementById(
      button?.getAttribute('popovertarget') ?? ''
    )
    if (!button || !panel) return
    // Without popovers, info and parallels sit after the text, and the menus open by :focus-within
    if (!panel.showPopover) {
      if (panel.classList.contains('dropdown')) return button.focus()
      panel.tabIndex = -1
      return panel.focus()
    }
    if (panel.matches(':popover-open')) return panel.hidePopover()
    const before = document.activeElement
    // The source has Tab leave the panel for what's after the button
    panel.showPopover({ source: button })
    if (panel !== viewsMenu) focusedBefore.set(panel, before)
    // Not a link in info or parallels, as it could be far down a long panel
    const first =
      panel.classList.contains('dropdown') &&
      [
        ...panel.querySelectorAll(
          'a[href], button:enabled, input:enabled, select:enabled'
        ),
      ].find(hasRoom)
    if (first) return first.focus()
    panel.tabIndex = -1
    panel.focus()
  }

  /** N's inline view hides the button an open note is anchored to, so close it first to not leave it floating */
  function dismissNotes() {
    // Without popover support, :popover-open would throw
    if (!HTMLElement.prototype.hidePopover) return
    for (const note of document.querySelectorAll(
      'article:popover-open:is([id^="comment-"], [id^="variant-"])'
    ))
      note.hidePopover()
  }

  // Like .net's toast: the menu comes up for a moment with just the rows a key changed, and those under them
  function showChanges(ids, before) {
    const changed = new Set(
      [...before].filter(([el, was]) => el.checked !== was).map(([el]) => el)
    )
    if (!changed.size) return
    announce([...changed])

    const shown = new Set()
    for (const el of [
      ...ids.map(id => document.getElementById(id)),
      ...changed,
    ]) {
      if (!el) continue
      shown.add(el).add(parentOf(el.id))
      for (const id of el.getAttribute('aria-controls')?.split(' ') ?? []) {
        const sub = document.getElementById(id)
        if (sub instanceof HTMLInputElement && sub.checked) shown.add(sub)
      }
    }

    clearShownRows()
    for (const el of shown) {
      const li = el?.closest('li')
      if (li?.parentElement !== viewsMenu) continue
      li.classList.add('toasted')
      if (changed.has(el)) flashPressed(li)
    }
    // Measured, as with a mouse the controls have no set height
    if (ttsControls instanceof HTMLElement && ttsControls.offsetHeight)
      viewsMenu.style.setProperty('--past-tts', `${ttsControls.offsetHeight}px`)
    placeRows()
    addEventListener('scroll', placeRows, { passive: true })
    toast(viewsMenu)
  }

  // What a key changed, for screen readers, as the toast only shows it
  const status = document.getElementById('views-status')
  function announce(els) {
    if (!status) return
    status.textContent = els
      .map(el => {
        const name = el.labels?.[0]?.querySelector('.with-icon')?.textContent
        return `${name?.trim() ?? el.id} ${el.checked ? 'on' : 'off'}`
      })
      .join(', ')
  }

  function showListenRow(el) {
    const li = el.closest('li')
    if (!listenMenu || li?.parentElement !== listenMenu) return
    clearShownRows()
    li.classList.add('toasted')
    flashPressed(li)
    toast(listenMenu)
  }

  // Not on cancel, which comes after a quick second press put it back on
  for (const menu of [viewsMenu, listenMenu]) {
    menu?.addEventListener('animationend', e => {
      if (e.animationName !== 'key-press') return
      if (e.target instanceof HTMLElement && e.target.parentElement === menu)
        e.target.classList.remove('pressed')
    })
  }

  const shortcutter = document.getElementById('shortcutter')
  // Shown now, as the keys do nothing without JS
  if (shortcutter) shortcutter.closest('li').hidden = false
  const shortcutsOn = () =>
    !(shortcutter instanceof HTMLInputElement) || shortcutter.checked
  // A fine pointer is the best guess as to whether there's a keyboard too, as in text.css
  const finePointer = matchMedia('(any-pointer: fine)')

  const shortcuts = [
    ...Object.entries(PANELS),
    ...Object.entries(VIEW_SETTINGS).map(([key, ids]) => [key, ids[0]]),
    ...Object.entries(SUB_SETTINGS),
    ...Object.entries(LISTEN_CONTROLS),
  ]

  // Set here rather than in the markup so they're only announced when they work
  function syncShortcuts() {
    const on = shortcutsOn() && finePointer.matches
    for (const [key, id] of shortcuts) {
      const el = document.getElementById(id)
      if (on) el?.setAttribute('aria-keyshortcuts', key.toUpperCase())
      else el?.removeAttribute('aria-keyshortcuts')
    }
    for (const id of ['views-menu', 'listen-menu']) {
      document
        .getElementById(id)
        ?.classList.toggle('hotkeys-off', !shortcutsOn())
    }
  }

  syncShortcuts()
  shortcutter?.addEventListener('change', syncShortcuts)
  finePointer.addEventListener('change', syncShortcuts)

  document.addEventListener('keydown', e => {
    if (!shortcutsOn() || !finePointer.matches) return
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const target = e.target
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target.matches(
          'input:not([type="checkbox"], [type="range"]), textarea, select'
        ))
    )
      return
    const key = e.key.toLowerCase()
    if (PANELS[key]) togglePanel(PANELS[key])
    else if (VIEW_SETTINGS[key] || SUB_SETTINGS[key]) {
      if (key === 'n') dismissNotes()
      const before = checkedStates()
      if (VIEW_SETTINGS[key]) cycle(VIEW_SETTINGS[key])
      else toggleSub(SUB_SETTINGS[key])
      showChanges(VIEW_SETTINGS[key] ?? [SUB_SETTINGS[key]], before)
    } else if (LISTEN_CONTROLS[key]) {
      const el = document.getElementById(LISTEN_CONTROLS[key])
      if (el instanceof HTMLInputElement) {
        if (!hasRoom(el)) return
        el.click()
        showListenRow(el)
        announce([el])
        return
      }
      // Checked before the click, as stop disables itself
      const flash = el instanceof HTMLButtonElement && !el.disabled
      el?.click()
      if (flash) flashPressed(el)
    }
  })

  // The reflow between restarts the animation
  function flashPressed(el) {
    el.classList.remove('pressed')
    void el.offsetWidth
    el.classList.add('pressed')
  }

  // A cancel comes after a quick second press has already started it over
  for (const id of Object.values(LISTEN_CONTROLS)) {
    for (const type of ['animationend', 'animationcancel']) {
      document.getElementById(id)?.addEventListener(type, e => {
        const el = e.currentTarget
        if (e.animationName !== 'key-press') return
        const running = el
          .getAnimations?.()
          .some(
            a => a instanceof CSSAnimation && a.animationName === 'key-press'
          )
        if (!running) el.classList.remove('pressed')
      })
    }
  }

  // Each line's title is its --mark-label in text.css
  const highlighter = document.getElementById('highlighter')
  if (highlighter instanceof HTMLInputElement) {
    const MARKED =
      ':is(.nidana, .padabhajaniya, .cakka, .anapatti, .vinaya-vinita, .kamma, .patimokkha, .rule:not(.patimokkha *):has(.segment), .suttanta, .jataka):not(span)'
    let titled = false

    function titleLines() {
      if (titled || !highlighter.checked) return
      titled = true
      for (const el of document.querySelectorAll(`main ${MARKED}`)) {
        const label = getComputedStyle(el)
          .getPropertyValue('--mark-label')
          .trim()
          .replace(/^(['"])(.*)\1$/, '$2')
        if (!label) continue
        const line = document.createElement('span')
        line.className = 'mark-line'
        line.title = label
        line.setAttribute('aria-hidden', 'true')
        el.append(line)
      }
    }

    titleLines()
    highlighter.addEventListener('change', titleLines)
  }

  const loadScript = src =>
    new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = src
      script.onload = resolve
      script.onerror = reject
      document.head.append(script)
    })

  // The simplified characters' script and map, fetched only once it's turned on
  const simplifier = document.getElementById('simplifier')
  if (simplifier instanceof HTMLInputElement) {
    let loading = null
    simplifier.closest('li').hidden = false
    const loadSimplify = () =>
      (loading ??= loadScript('/scripts/simplify.js').catch(() => {
        loading = null
      }))
    if (simplifier.checked) loadSimplify()
    simplifier.addEventListener(
      'change',
      () => simplifier.checked && loadSimplify()
    )
  }

  // Word lookup's scripts and dictionaries, fetched only once it's turned on
  const definer = document.getElementById('definer')
  // Left hidden without popovers, which show its definitions
  if (
    definer instanceof HTMLInputElement &&
    'popover' in HTMLElement.prototype
  ) {
    let loading = null
    // Shown now, as it does nothing without JS
    definer.closest('li').hidden = false

    function loadLookup() {
      loading ??= (async () => {
        definer.disabled = true
        try {
          await loadScript('/scripts/dictionary.js')
          await loadScript('/scripts/lookup.js')
        } catch {
          // Offline and never fetched, so it can be tried again
          loading = null
        } finally {
          definer.disabled = false
        }
      })()
    }

    if (definer.checked) loadLookup()
    definer.addEventListener('change', () => definer.checked && loadLookup())
  }
})()
