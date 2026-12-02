# Deploying and releasing

The final build is 138,000+ HTML files at about 3.4gb uncompressed. This is pretty big for a static site, and the only free-tier I know for sure that can handle it is Vercel. But, to get around their free-tier [limits](https://vercel.com/docs/limits) of build time (45 mins), static file count (15,000), and total files size (100mb), the trick is to first build it somewhere other than their servers, then compress the result and upload it to Vercel for hosting

It can also deploy to [bunny.net](https://bunny.net), instead or as well. Its Edge Storage keeps a copy of the site in each region you pick, so a page nobody has opened lately still loads from nearby rather than from another continent. For this site that costs about $1-3 a month

Following are two options to do that. The first builds locally on your machine, and the second builds on GitHub Actions. They both then deploy to a free [Vercel account](https://vercel.com/signup) and/or bunny.net, whichever has its environment variables/secrets set (see each section below)

If you have set the additional environment variables, it can also upload a gzipped archive of the site build and a [Kiwix](https://kiwix.org) ZIM file of it to GitHub and/or Codeberg releases based on versioned git tags, with PGP-signed checksums

When using Github Actions, these releases also automatically include native apps for macOS (ARM64 + Intel), Windows, Linux, and Android, for easier use of the offline archive

1. After it's [running locally](DEVELOPMENT.md#running-locally), edit [`src/data/_siteMetaData.js`](src/data/_siteMetaData.js) for your instance
1. [Create a project](https://vercel.com/new) to host it on Vercel (and add any custom domains)
1. And/or set up two sites on [bunny.net](https://bunny.net), one for production and one for staging (pull request previews), with the bunny CLI from `pnpm install`:
   - `pnpm exec bunny login`, then `pnpm exec bunny sites create <name>` for each. This makes the storage zone, the pull zone and the edge rules that serve the live deploy
   - In the dashboard, add replication regions to the production site's storage zone, one per continent you want covered. They can be added later, but not removed
   - Add any custom domains with `pnpm exec bunny sites domains`, and point their DNS at the pull zone's `b-cdn.net` hostname
   - Each deploy applies [`bunny-zone.json`](bunny-zone.json) to the site's pull zone, so its caching settings and Edge Rules come from there (see [Caching](#caching)) rather than the dashboard. Its `redirects` send one domain to another, keeping the path, so change them to your own domains (or remove them)
1. Choose your own destiny:

## 1. Locally

_Build Locally, Deploy Globally™_

### Environment variables

You need a `.env` file with these: (any missing vars will just skip that provider)

- `VERCEL_TOKEN` - Authentication token from Vercel dashboard (Account Settings → Tokens)
- `VERCEL_ORG_ID` - From `.vercel/project.json` or Vercel dashboard
- `VERCEL_PROJECT_ID` - From `.vercel/project.json` or Vercel dashboard
- `BUNNYNET_API_KEY` - API key from the bunny.net dashboard (Account settings)
- `BUNNY_SITE` - Name of the production site
- `BUNNY_STAGING_SITE` - Name of the staging site
- `GITHUB_TOKEN` - Personal access token from GitHub
- `GITHUB_REPO` - Format: "owner/repo"
- `CODEBERG_TOKEN` - Personal access token from Codeberg
- `CODEBERG_REPO` - Format: "owner/repo"

### Local workflow

1. **Create and push a git tag**

   ```bash
   git tag -a v1.0.0 -m "Release v1.0.0" -m "About the update..."
   git push origin v1.0.0
   ```

2. **Release it**

   ```bash
   pnpm release:upload
   ```

   - Script finds the git tag, creates archive and ZIM, and uploads them to GitHub/Codeberg releases
   - It also uploads `SHA256SUMS.txt` for them, signed as `SHA256SUMS.txt.asc` if gpg has the release key (otherwise unsigned, with a warning)
   - Script deploys to Vercel production and/or the bunny.net production site, under the tag's name

   **Or, use Dry Run mode** (for testing without uploads):

   ```bash
   pnpm release:dry
   ```

   - Creates archive and ZIM but skips signing, uploads and deployments
   - Uses test tag if no git tag exists
   - `pnpm release:dry nozim` skips the ZIM, as PR previews do

   **Or, just build the ZIM** (into `.dist`, from `_site` as it is):

   ```bash
   pnpm build:zim                      # scx_archive-0.0.0-test.zim
   ONLY_UIDS=mn1,dn33 pnpm build:zim   # just those texts' pages, for a quick test
   ```

   - Its dependencies are in `zim/`, installed by this command rather than `pnpm i`

   **Or, just deploy** (without creating a release):

   ```bash
   pnpm deploy:prod  # production
   pnpm deploy:dev   # Vercel preview, bunny.net staging
   ```

   **And/or, build your own offline native app for your device** (without creating a release):

   ```bash
   pnpm tauri:dev    # development preview
   pnpm tauri:build  # standalone app
   ```

### Note

- Version tags must start with lowercase `v` (e.g., `v1.0.0`)
- The local Eleventy cache of fetched data from SuttaCentral APIs will persist until manually deleted or you run `pnpm build:refetch`
- Builds other than CI or refetch ones save the data tree they make from that cache to `.tree-cache` (about 800MB), so later ones read it in seconds rather than ~45. It's made again once the data code or `.cache` changes. Delete `.tree-cache` after editing a file in `.cache` by hand

## 2. Via Github Actions

The `.github/workflows/` handle everything: building, archiving, building desktop apps, uploading releases to Codeberg/GitHub, and deploying to Vercel and/or bunny.net. Every build is checked by [the tests](DEVELOPMENT.md#tests), and a release that passes them publishes and deploys to production itself. One that fails waits for you to review it (its Vercel preview, or else its archive served locally), then promote it to production by simply publishing the Github release

### GitHub Secrets

Configure these in the repo settings (Settings → Secrets and variables → Actions - any missing vars will just skip that feature):

- `VERCEL_TOKEN` - Token from Vercel dashboard (Account Settings → Tokens)
- `VERCEL_ORG_ID` - From `.vercel/project.json` or Vercel dashboard
- `VERCEL_PROJECT_ID` - From `.vercel/project.json` or Vercel dashboard
- `BUNNYNET_API_KEY` - API key from the bunny.net dashboard (Account settings)
- `CODEBERG_TOKEN` - Personal access token from Codeberg (optional)
- `CODEBERG_REPO` - Format: "owner/repo" (optional)
- `PGP_PRIVATE_KEY` - Private key to sign release checksums (export with `gpg --armor --export-secret-keys YOUR_KEY_ID`)
- `PGP_PASSPHRASE` - Passphrase for the private key
- `ANDROID_KEYSTORE_BASE64` - Keystore to sign Android apps (create with `keytool -genkeypair`, then `base64 -i release.jks`)
- `ANDROID_KEYSTORE_PASSWORD` - Password for the keystore
- `ANDROID_KEY_ALIAS` - Alias of the key in the keystore

Note: `GITHUB_TOKEN` is automatically provided by GitHub Actions. Codeberg is optional - workflows will skip it if not configured.

### GitHub Variables

- `BUNNY_SITE` - Name of the bunny.net production site
- `BUNNY_STAGING_SITE` - Name of the bunny.net staging site, for pull request previews
- `AUTO_DEPLOY` - Set to `false` (Settings → Secrets and variables → Actions → Variables) to stop releases deploying themselves when they pass the tests and every build succeeds, so every release waits for you to publish it. Anything else, or not set, leaves auto-deploy on

### The workflow triggers when

1. **Pull request to main** (opened/updated/reopened)
   - Runs `pr-preview` job
   - Builds site with `pnpm predeploy`
   - Creates archive for preview deployment
   - Deploys to Vercel preview and/or bunny.net staging and adds the links to a PR comment
   - Runs the tests, failing the PR's checks if they fail

2. **Tag `v*.*.*` is pushed to main**
   - Runs `check-tag` job to verify tag is on main branch
   - If tag is on main → runs `release-draft` job:
     - Builds site with `pnpm predeploy`, then runs the tests
     - Creates archive named: `scx_archive-{version}.tar.gz`, holding a `scx_{version}` folder and a `README.txt`
     - Deploys to Vercel preview
     - Creates **draft** GitHub release with preview URL (initially shows "builds in progress" warning)
   - Runs `build-tauri` jobs in parallel (macOS ARM64, macOS Intel, Windows, Linux, Android ARM64, Android ARMv7):
     - Builds apps for each platform
     - Attaches `.dmg`, `.exe`, `.AppImage`, `.apk` to the draft release
   - Runs `build-zim` job in parallel, attaching `scx_archive-{version}.zim` to the draft release
   - Runs `sign-release` job to attach `SHA256SUMS.txt` for the archives and apps, PGP-signed
   - Runs `finalize-release` job when all builds complete to update release body with which platforms built, and whether the tests passed
   - If the tests passed and every app and the ZIM built → runs `auto-deploy` (see below), which publishes the release once the site is deployed
   - **Next step** otherwise: Review the preview URL (Vercel only) or the archive, and publish when release shows all builds complete
   - If tag is NOT on main → skips draft release creation

3. **Manual trigger** (click button in GitHub Actions UI)
   - Runs `content-refresh` job
   - Builds site with `pnpm predeploy`, then runs the tests
   - Creates a unique tag (e.g., `v1.3.0-content-refresh-20251218-143022`)
   - Pushes tag to GitHub and Codeberg automatically
   - Creates archive: `scx_archive-{version}-content-refresh-{date}.tar.gz`
   - Deploys to Vercel preview
   - Creates **pre-release** GitHub release with preview URL (initially shows "builds in progress" warning)
   - Runs build-tauri jobs in parallel (macOS ARM64, macOS Intel, Windows, Linux, Android ARM64, Android ARMv7):
     - Builds apps for each platform
     - Attaches `.dmg`, `.exe`, `.AppImage`, `.apk` to the pre-release
   - Runs `build-zim-content-refresh` job in parallel, attaching `scx_archive-{version}-content-refresh-{date}.zim`
   - When all builds complete it updates release body with which platforms built, and whether the tests passed
   - If the tests passed and every app and the ZIM built → runs `auto-deploy-content-refresh` (see below), which promotes the pre-release to a release once the site is deployed
   - **Next step** otherwise: Review the preview URL (Vercel only) or the archive, and uncheck "Set as a pre-release" when release shows all builds complete
     - Publishing will automatically deploy to production and upload all assets to Codeberg releases
     - Deleting the pre-release instead deletes its tag from all remotes

4. **Monthly schedule** (1st of month at 04:20 UTC)
   - Same as manual trigger (runs `content-refresh` job)
   - Automatically builds with fresh content from SuttaCentral APIs monthly
   - Creates pre-release, promoted to production if it passes the tests and every build succeeds, or for review before manual promotion if not

bunny.net staging holds one preview at a time, so its preview link shows whichever pull request deployed there last. Releases skip it, as each bunny.net deploy uploads every file and production follows soon after

**All the above (tag push, manual, or scheduled) automatically trigger releases and preview deployments. Those that pass the tests, with every app and the ZIM built, go on to production by themselves, and the rest wait for review.**

Then, when a release passes the tests and builds, or you publish a draft release or pre-release in GitHub UI, it deploys to production (`deploy-release.yml`):

- Downloads all release assets (archives + apps)
- Deploys to Vercel production and/or the bunny.net production site, under the release's tag name
- Publishes the release, if it's still a draft or pre-release. If the deploy fails, or neither host is configured, the job fails and the release stays unpublished
- Uploads all assets to Codeberg releases (if the secrets exist, otherwise skips). A re-run of the job reuses the Codeberg release and uploads only the assets it lacks

**Note on data fetching:** Each PR, and each release tag, fetches from SuttaCentral APIs only on its first successful build of the day (UTC). Its later runs that day reuse that data, including a tag deleted and pushed again under the same name. A build that fails saves what it fetched, so its re-run or the next push that day fetches only what's missing. Content refreshes always fetch fresh. Fresh fetches usually complete in ~4-5 minutes on GitHub's servers

### Example release workflows

**Code release (with code changes):**

1. Make changes on a feature branch
1. Create PR to main → automatic preview deployment (fetches fresh data) with link in PR comment
1. Merge PR to main
1. Checkout main: `git checkout main && git pull`
1. Create annotated tag: `git tag -a v1.0.0 -m "Release v1.0.0" -m "About the update..."`
1. Push tag: `git push origin v1.0.0`
1. Wait for GitHub Actions to build and create draft release (archive + desktop apps for all platforms)
1. If the tests passed, it publishes and deploys to production by itself. Done ✨
1. If not, review the draft, the failed tests, the preview URL (Vercel only) and assets
1. If satisfied, click "Publish release" in Github UI
1. Production deployment and Codeberg upload happens automatically

**Content refresh (update data from SuttaCentral APIs only):**

1. Go to Actions tab in GitHub
1. Click "Build & Release" workflow
1. Click "Run workflow" → "Run workflow" button
1. Wait for build to complete (~30 minutes total)
1. If the tests passed, it publishes and deploys to production by itself. Done ✨
1. If not, review the pre-release, the failed tests, the preview URL (Vercel only) and assets
1. If satisfied, edit the release and uncheck "Set as a pre-release" to publish
1. Publishing automatically deploys to production and uploads to Codeberg ✨

### Tag format

- Must start with lowercase `v` (e.g., `v1.3.0`, `v2.0.1`)
- Expects semantic versioning
- Tag must be on main branch to trigger workflow

### App builds

Releases include apps built with [Tauri](https://tauri.app/) for:

- **macOS ARM64** (Apple Silicon M1+) - `.dmg`
- **macOS Intel** (x86_64) - `.dmg`
- **Windows** - `.exe`
- **Linux** - `.AppImage`
- **Android ARM64** (most devices) - `.apk`
- **Android ARMv7** (older 32-bit devices) - `.apk`

App builds run in parallel with the main release workflow. The release is created immediately with a preview URL and "builds in progress" warning, then updated to "✅ All platforms ready" when all builds complete. Desktop apps use [tauri-action](https://github.com/tauri-apps/tauri-action), and all builds use Rust caching for faster subsequent builds. App builds are only triggered for releases (tag push + content-refresh), not for PR previews

CI generates the Android project (`tauri/gen/android`) on each build with `tauri android init`, copies in the app icons and `tauri/android/MainActivity.kt`, builds it with the Tauri CLI, then signs the APK. Generating it in CI means no Android SDK is needed locally, and using the CLI rather than tauri-action leaves room for the steps between. Each ABI is a separate APK as the whole site is embedded per ABI, so a universal APK would be several times larger. The `versionCode` is the workflow run number, so every release installs over the previous one as an update

**Kiwix ZIM:** `zim/build.js` writes `_site` into a ZIM without changing it, so the web and app builds stay as they are. It fails if a link that works on the web doesn't in the ZIM, or if a site script or Pagefind update adds a URL its rewriting doesn't cover. Some readers can't run everything, so the ZIM hides what can't work there:

- **Listen** shows only where the reader has the Web Speech API, so not in Kiwix for Android or Kiwix Desktop
- **Search, word lookup and simplified Chinese** need to fetch files, which Kiwix Desktop 2.5.1 and older can't, so they're hidden there, and its own full-text search (in every ZIM) stands in
- **Settings** don't last between sessions in Kiwix Desktop, and start afresh with each new ZIM in the iOS and macOS apps
- Kiwix Desktop's contents list has the headings of menus and popovers too, as it reads the page from outside its scripts' reach
- Kiwix Desktop from Linux distros' own repositories is on a browser engine too old for the site's CSS

**Note on "Listen"**: The Android app's webview doesn't support the Web Speech API, so the "Listen" button is hidden there (as in any browser without it). The Linux app's WebKitGTK may have no voices available, in which case Listen shows its "No voices found" message. You can always use the website in a browser for the "Listen" feature

### Handling partial builds and build failures

The workflow is designed to gracefully handle situations where some platform builds fail (e.g., Windows build fails but macOS/Linux succeed):

**Automatic graceful degradation:**

- If any Tauri build fails, the workflow continues (doesn't stop)
- `sign-release` job runs and signs whatever artifacts exist (skips if all builds failed)
- `finalize-release` job runs and updates the release body to show which platforms succeeded
- Release is marked with a warning showing available vs. missing platforms

**Example scenarios:**

1. **All builds succeed** - Release shows "✅ All platforms ready" as normal
2. **Windows build fails** - Release shows "⚠️ Partial Build" with list of available platforms (macOS, Linux)
3. **All builds fail** - Release shows "⚠️ Build Failure" warning with link to Actions tab for debugging

**Recovering from failed builds:**

If a build fails, can try again to add it to the existing release:

1. Go to the workflow run in GitHub Actions
2. Click "Re-run failed jobs" to rebuild only the failed platform(s)
3. Wait for the failed build(s) to complete (artifacts upload to the same release)
4. Find the `sign-release` job and click ⋮ → "Re-run job" (one click)
5. The `finalize-release` job automatically reruns as well
6. Checksums regenerate to include all current artifacts
7. Release body updates to show the newly available platforms

**Important notes:**

- You only need to click "Re-run job" once (on `sign-release`)
- The release body automatically updates - old warnings are replaced, not appended
- No need to rerun the expensive 1+ hour site build
- This works for both tag-based releases and content-refresh releases

### Release signing and verification

These builds are not code-signed to avoid $200-500 USD/year in certificate costs. The apps are safe and built from public source code, but your OS may require manual approval on first launch

The exception is the Android APKs, which are signed in CI with this project's own key so new versions install over old ones as updates.

**macOS:**

- Download and open the `.dmg` file appropriate for your machine
- You'll see _"cannot be opened because it is from an unidentified developer"_
- Go to **System Settings → Privacy & Security**
- Click **"Open Anyway"** next to the blocked app message
- Click **"Open"** in the confirmation dialog

**Windows:**

- Download and extract the `.exe` file
- You'll see _"Windows protected your PC"_
- Click **"More info"**
- Click **"Run anyway"**

**Linux:**

- No security warnings - just download and run.

**Android:**

- Download the `android_arm64` APK, or `android_armv7` for older 32-bit devices
- Open it, and allow your browser or file manager to _"Install unknown apps"_ when asked
- If Play Protect warns about an unknown developer, tap **"More details"** then **"Install anyway"**

**All releases include PGP-signed SHA256 checksums for verification of the archives and apps:**

- `SHA256SUMS.txt` - checksums for all artifacts
- `SHA256SUMS.txt.asc` - PGP signature

Verify checksum matches

```bash
sha256sum -c --ignore-missing SHA256SUMS.txt
```

Import my public key

```bash
gpg --keyserver keys.openpgp.org --recv-keys AECABD60A4CB5BE900864AF2C8DAB4CE409C4AB8
```

Verify signature

```bash
gpg --verify SHA256SUMS.txt.asc SHA256SUMS.txt
```

**Android APKs can also be verified on-device** (with any app verifier app) against the following signing certificate's SHA-256 fingerprint. CI refuses to publish an APK that doesn't match it (`ANDROID_CERT_SHA256` in the workflow):

```text
4A:4C:B7:86:C3:4C:CE:76:7D:C6:B8:D1:7B:BC:3F:F1:91:31:30:D2:59:16:E6:B8:61:AD:DF:C8:AB:9F:C0:AB
```

## Caching

The host needs these `Cache-Control` headers, for the site to load fast on repeat visits. Everything else, HTML included, keeps the host's default, so a new deploy shows at once

- `public, max-age=31536000, immutable` for the files named by a hash of their content, which change name when they change:
  - `/styles/<name>.<8 hex>.css` and `/scripts/<name>.<8 hex>.js`
  - `/map/base.<8 hex>.svg`
  - In `/pagefind/` and each `/pagefind-<letters>/` bundle: `fragment/*.pf_fragment`, `index/*.pf_index`, `filter/*.pf_filter` and `pagefind.<hash>.pf_meta`
- `public, max-age=86400, stale-while-revalidate=604800` for `/images/*`

On Vercel, add them as a `headers` list in `vercel.json` at the repo root, which every `vercel deploy` reads. It's kept out of `_site`, which the apps and release archives bundle

On bunny.net, they're the `headerRules` in `bunny-zone.json`, which each deploy makes into Edge Rules on the site's pull zone. The bunny CLI's own rules have browsers keep every `.js` file for a day, so a third rule sets `public, max-age=0, must-revalidate` for `pagefind.js` and `pagefind-worker.js`, which aren't hashed and must match their bundle after a Pagefind update. Its `pullZone` settings turn off Smart Cache, which never caches HTML, and leave query strings out of the cache key, as no page changes with its query string
