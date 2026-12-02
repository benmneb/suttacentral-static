#!/usr/bin/env node

/**
 * Release Notes
 *
 * Prints a CI release's body once its builds are done, from the assets in `artifacts/`,
 * and in GitHub Actions sets the `auto_deploy` output: whether the release deploys itself.
 *
 * Environment Variables:
 *   TAG, VERSION, DATE      - The release's tag, version and build date
 *   TRIGGER                 - What started the build
 *   REFRESH                 - `true` for a content refresh, a pre-release under a tag of its own
 *   RUN_URL, PREVIEW_URL    - The workflow run, and the Vercel preview if one was made
 *   CHECKS_PASSED           - `true` if `pnpm test` passed on the build
 *   APPS_RESULT, ZIM_RESULT - The app and ZIM jobs' results
 *   AUTO_DEPLOY             - The repo variable, `false` to hold every release for review
 *   STATS                   - JSON from `tools/buildStats.js`
 *   SIGNED                  - `true` if the checksums were PGP-signed
 *   ANDROID_CERT_SHA256     - The Android signing certificate's fingerprint
 *
 * Usage: `node tools/releaseNotes.js > notes.md`
 */
import { execFileSync } from 'child_process'
import { appendFileSync, existsSync, readdirSync, statSync } from 'fs'
import siteMetaData from '../src/data/_siteMetaData.js'
import { formatBytes } from './archive.js'

const env = process.env
const refresh = env.REFRESH === 'true'
const NA = 'n/a'

function readStats() {
  try {
    return JSON.parse(env.STATS || '{}')
  } catch {
    return {}
  }
}

/** The annotated tag's message, or a stand-in for a lightweight tag */
function tagMessage(tag) {
  try {
    const raw = execFileSync('git', ['cat-file', 'tag', tag], {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    const message = raw.slice(raw.indexOf('\n\n') + 2).trim()
    if (message) return message
  } catch {}
  return `Version ${tag}`
}

const assets = existsSync('artifacts') ? readdirSync('artifacts') : []
const has = pattern => assets.some(name => pattern.test(name))
const sizeOf = pattern => {
  const name = assets.find(name => pattern.test(name))
  return name ? formatBytes(statSync(`artifacts/${name}`).size) : NA
}

const PLATFORMS = [
  [/macos_aarch64/, 'macOS (Apple Silicon)'],
  [/macos_x64/, 'macOS (Intel)'],
  [/linux/, 'Linux'],
  [/windows/, 'Windows'],
  [/android_arm64/, 'Android (64-bit)'],
  [/android_armv7/, 'Android (32-bit)'],
]
const built = PLATFORMS.filter(([pattern]) => has(pattern))

const stats = readStats()
const stat = key => stats[key] ?? NA

const checksPassed = env.CHECKS_PASSED === 'true'
const buildsPassed =
  env.APPS_RESULT === 'success' && env.ZIM_RESULT === 'success'
const autoDeploy = checksPassed && buildsPassed && env.AUTO_DEPLOY !== 'false'
const holdReason = !checksPassed
  ? 'the build checks failed'
  : !buildsPassed
    ? 'an app or ZIM build failed'
    : 'the `AUTO_DEPLOY` variable is `false`'

const runUrl = env.RUN_URL
const previewUrl = env.PREVIEW_URL
const pgpPublicKey = siteMetaData().pgpPublicKey
const fetchFailures = stats.fetch_failures
const zimAvailable = has(/\.zim$/)

const checksLine = checksPassed
  ? `**Build checks:** ✅ [Passed](${runUrl})`
  : `**Build checks:** ❌ [Failed](${runUrl}) - see the "Check build" step, and review the build before publishing`
const previewLine = previewUrl
  ? `\n\n**Preview Deployment:** ${previewUrl}`
  : ''
const reviewStep = previewUrl
  ? 'Review the preview deployment above'
  : 'Review the archive below, served locally as its README.txt says'
const fetchFailuresLine =
  fetchFailures && fetchFailures !== NA ? `\n  - ${fetchFailures}` : ''

const zimSection = zimAvailable
  ? `

<details>
<summary><strong>About the ZIM Archive</strong></summary>

The attached \`scx_archive*.zim\` file is the whole site in one file for [Kiwix](https://kiwix.org), a free offline reader for Android, iOS, macOS, Windows and Linux.

To use it:

1. [Install Kiwix](https://get.kiwix.org/en/solutions/applications/download-options/)
2. Download the \`scx_archive*.zim\` file
3. Open it in Kiwix

To read it in any browser on your network instead, serve it with \`kiwix-serve\`.

Kiwix readers differ in what they can run, so anything a reader doesn't support, such as text-to-speech or site search, is left out in that reader. Kiwix has its own full-text search, and Kiwix for Android its own "Read aloud". In readers that support all features, or a browser through \`kiwix-serve\`, every feature works as it does on the website.
</details>`
  : ''

const gpgSection =
  env.SIGNED === 'true' && pgpPublicKey
    ? `

Import my public key
\`\`\`bash
gpg --keyserver keys.openpgp.org --recv-keys ${pgpPublicKey}
\`\`\`

Verify signature
\`\`\`bash
gpg --verify SHA256SUMS.txt.asc SHA256SUMS.txt
\`\`\``
    : ''

let platformSection = ''
if (built.length === 0) {
  platformSection = `**⚠️ App Build Failure**

All platform builds failed for this release. Please check the [Actions tab](${runUrl}) for details.

---

`
} else if (built.length < PLATFORMS.length) {
  platformSection = `**⚠️ App Partial Build**

Some platform builds failed, please see logs and assets.

---

`
}

const nextSteps = refresh
  ? `2. If satisfied, edit this release and uncheck "Set as a pre-release" to promote to production
3. Publishing will automatically:
   - Deploy the exact same build to production
   - Upload assets to Codeberg releases
4. Deleting will automatically:
   - Delete its tag from all remotes`
  : `2. If satisfied, edit this release and click "Publish release" to deploy to production
3. Publishing will automatically:
   - Deploy the exact same build to production
   - Upload assets to Codeberg releases`

const holdSection = autoDeploy
  ? ''
  : `

---

${platformSection}
${checksLine}${previewLine}

**Next Steps:**
Not deployed automatically, as ${holdReason}.
1. ${reviewStep}
${nextSteps}`

const intro = refresh
  ? 'Fresh content fetched from SuttaCentral APIs'
  : tagMessage(env.TAG)

const body = `${intro}

---

<details>
<summary><strong>About the Archive</strong></summary>

The attached \`scx_archive*.tar.gz\` file is a fully-featured, offline-first, compressed archive of the whole site.

To just read the site, the apps (or the ZIM file) are easier. This archive suits self-hosting, or anyone comfortable with a terminal.

To use it locally:

1. Download the \`scx_archive*.tar.gz\` file to your device
2. Extract its contents (open it with your OS's built-in archive utility or a free unzip tool from the App Store / Play Store). You'll get a \`scx_{version}\` folder, with a \`README.txt\` beside it. Windows 10's File Explorer can't open \`.tar.gz\` files, but the free 7-Zip can
3. Serve the \`scx_{version}\` folder over a local HTTP server, then visit the server's local URL in your browser

Note: opening \`index.html\` directly (double-clicking it) will **not** work — the site uses absolute references to its other files which only resolve correctly when served over HTTP, not when loaded via the \`file://\` protocol.

A local HTTP server can be set up for free on any computer, tablet, or smartphone. For example:
- **Desktop:** run \`python3 -m http.server --bind 127.0.0.1 --directory scx_{version}\` where you extracted it (on Windows, \`py\` in place of \`python3\`), then visit the provided URL in your browser
- **Mobile or tablet:** free HTTP server apps are available on the App Store / Play Store
</details>${zimSection}

<details>
<summary><strong>App Installation Instructions</strong></summary>

The attached \`scx_app*\` builds are native wrappers around the offline archive. The desktop apps are not code-signed to avoid $200-500 USD/year in certificate costs. The Android apps are signed with this project's own key, so new versions install over old ones as updates. The apps are safe and built from public source code, but your OS will require manual approval on first install or launch.

**macOS:**

- Download and open the \`.dmg\` file appropriate for your machine
- You'll see _"cannot be opened because it is from an unidentified developer"_
- Go to **System Settings → Privacy & Security**
- Click **"Open Anyway"** next to the blocked app message
- Click **"Open"** in the confirmation dialog

**Windows:**

- Download and extract the \`.exe\` file
- You'll see _"Windows protected your PC"_
- Click **"More info"**
- Click **"Run anyway"**

**Linux:** No security warnings - just download and run.

**Android** (7.0 or newer):

- Download the \`android_arm64\` APK, which suits almost every phone and tablet made since around 2017. If it says _"App not installed"_, use the \`android_armv7\` APK instead, which is for older 32-bit devices
- Open the downloaded file, and when asked, allow your browser or file manager to _"Install unknown apps"_
- If Play Protect warns about an unknown developer, tap **"More details"** then **"Install anyway"**
- You'll need about 1 GB of free space while it installs
- Later versions install over the top as updates, keeping your place
</details>

<details>
<summary><strong>Verification Instructions (optional)</strong></summary>

Verify checksum matches
\`\`\`bash
sha256sum -c --ignore-missing SHA256SUMS.txt
\`\`\`${gpgSection}

**Android:** every APK is signed with the same certificate, so you can check one is genuine, including an APK someone shared with you directly. Its signing certificate should match:

\`\`\`
express.suttacentral
${env.ANDROID_CERT_SHA256}
\`\`\`

- On your phone: use an app verifier app (one that checks an APK's signing certificate), point it at the APK or the installed app, and compare against the text above
- On a computer: \`apksigner verify --print-certs scx_app-*.apk\` shows the same fingerprint in lowercase without colons
</details>

---

<details><summary>Build Info</summary>

- Date: ${env.DATE}
- Trigger: ${env.TRIGGER}
- Version: ${env.VERSION}
- Tag: ${env.TAG}
- Files: ${stat('html_count')} HTML files, ${stat('search_count')} search index files (${stat('total_count')} total)
- Archive size: ${sizeOf(/^scx_archive-.*\.tar\.gz$/)}
- ZIM size: ${sizeOf(/\.zim$/)}
- Build time: ${stat('build_duration')} (11ty: ${stat('eleventy_duration')}, search index: ${stat('search_duration')})
- API fetch: ${stat('fetch_summary')}${fetchFailuresLine}
- Pages written: ${stat('eleventy_files')}
- HTML: ${stat('html_summary')}
- Assets minified: ${stat('assets_summary')}
- Search index: ${stat('search_pages')} pages, ${stat('search_words')} words

</details>${holdSection}`

console.log(body)
if (env.GITHUB_OUTPUT) {
  appendFileSync(env.GITHUB_OUTPUT, `auto_deploy=${autoDeploy}\n`)
}
