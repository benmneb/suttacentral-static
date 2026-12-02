#!/usr/bin/env node

/**
 * Deploy the site build to each host that's configured, Vercel and/or bunny.net
 *
 * Environment Variables:
 *   VERCEL_TOKEN       - Authentication token for Vercel CLI
 *   VERCEL_ORG_ID      - Vercel organization/user ID
 *   VERCEL_PROJECT_ID  - Vercel project ID
 *   BUNNYNET_API_KEY   - bunny.net account API key, read by the bunny CLI
 *   BUNNY_SITE         - bunny.net production site (name or storage zone ID)
 *   BUNNY_STAGING_SITE - bunny.net staging site, for previews
 *
 * Each bunny.net deploy first applies `bunny-zone.json` to the site's pull zone: its pull zone
 * settings, and its redirects and header rules as Edge Rules. Rules it made before that the file no longer
 * has are deleted, so the file is the whole list.
 *
 * Usage:
 *   `pnpm deploy:prod` - production
 *   `pnpm deploy:dev`  - Vercel preview and bunny.net staging
 *   `node tools/deploy.js <prod|dev> [vercel|bunny|all] [deploy ID]` - one host or each, as CI does; a named host that isn't configured is skipped
 */
import { execFileSync, execSync } from 'child_process'
import { appendFileSync, readFileSync } from 'fs'
import { join } from 'path'
import { fileURLToPath } from 'url'

const VERCEL_TOKEN = process.env.VERCEL_TOKEN

export const hasVercel = () =>
  Boolean(
    VERCEL_TOKEN && process.env.VERCEL_ORG_ID && process.env.VERCEL_PROJECT_ID
  )

const bunnySite = prod =>
  prod ? process.env.BUNNY_SITE : process.env.BUNNY_STAGING_SITE

export const hasBunny = prod =>
  Boolean(process.env.BUNNYNET_API_KEY && bunnySite(prod))

/**
 * @param {boolean} prod - Production, rather than a preview
 * @returns {string | null} The deployment's URL
 */
export function deployToVercel(prod) {
  console.log(`Deploying to Vercel ${prod ? 'Production' : 'Preview'}...`)

  const prodFlag = prod ? '--prod' : ''
  const command = `npx vercel deploy --archive=tgz --cwd=_site ${prodFlag} -A "${join(process.cwd(), 'vercel.json')}" --token="${VERCEL_TOKEN}"`

  try {
    const output = execSync(command, { encoding: 'utf-8', stdio: 'pipe' })
    // Vercel outputs the URL on a line by itself
    return output.match(/https:\/\/[^\s]+/)?.[0] ?? null
  } catch (error) {
    throw new Error(`Vercel deployment failed: ${error.message}`)
  }
}

// Edge Rule codes, as the bunny CLI has them
const REDIRECT = 1
const SET_RESPONSE_HEADER = 5
const REQUEST_URL = 0
const MATCH_ANY = 0
const RULE_PREFIX = 'bunny-zone.json: '

async function bunnyApi(method, path, body) {
  const response = await fetch(`https://api.bunny.net${path}`, {
    method,
    headers: {
      AccessKey: process.env.BUNNYNET_API_KEY,
      Accept: 'application/json',
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  })
  const text = await response.text()
  if (!response.ok) {
    throw new Error(
      `bunny.net API ${method} ${path}: HTTP ${response.status} ${text}`
    )
  }
  return text ? JSON.parse(text) : null
}

function bunnyCli(args, options) {
  return execFileSync('pnpm', ['exec', 'bunny', ...args], options)
}

/**
 * Apply `bunny-zone.json` to a site's pull zone
 * @param {string} site - Name or storage zone ID
 */
export async function applyBunnyZone(site) {
  const show = bunnyCli(
    ['sites', 'show', site, '--output', 'json', '--no-link'],
    { encoding: 'utf-8' }
  )
  const { pullZoneId } = JSON.parse(
    show.slice(show.indexOf('{'), show.lastIndexOf('}') + 1)
  )
  if (!pullZoneId) throw new Error(`No pull zone found for site ${site}`)

  const zone = JSON.parse(readFileSync('bunny-zone.json', 'utf-8'))
  await bunnyApi('POST', `/pullzone/${pullZoneId}`, zone.pullZone)

  const { EdgeRules = [] } = await bunnyApi('GET', `/pullzone/${pullZoneId}`)
  const ours = EdgeRules.filter(rule =>
    rule.Description?.startsWith(RULE_PREFIX)
  )
  const rules = [
    ...Object.entries(zone.redirects ?? {}).map(([from, to]) => ({
      name: `Redirect ${from}`,
      urls: [`*://${from}/*`],
      actions: [
        {
          ActionType: REDIRECT,
          ActionParameter1: `https://${to}{{path}}`,
          ActionParameter2: '301',
        },
      ],
    })),
    ...(zone.headerRules ?? []).map(({ name, urls, headers }) => ({
      name,
      urls,
      actions: Object.entries(headers).map(([key, value]) => ({
        ActionType: SET_RESPONSE_HEADER,
        ActionParameter1: key,
        ActionParameter2: value,
      })),
    })),
  ]
  const names = new Set()

  for (const { name, urls, actions } of rules) {
    const description = RULE_PREFIX + name
    names.add(description)
    const [first, ...rest] = actions
    const existing = ours.find(rule => rule.Description === description)
    await bunnyApi('POST', `/pullzone/${pullZoneId}/edgerules/addOrUpdate`, {
      ...(existing && { Guid: existing.Guid }),
      Description: description,
      Enabled: true,
      ...first,
      ExtraActions: rest,
      TriggerMatchingType: MATCH_ANY,
      // The API takes at most 5 patterns per trigger
      Triggers: Array.from({ length: Math.ceil(urls.length / 5) }, (_, i) => ({
        Type: REQUEST_URL,
        PatternMatches: urls.slice(i * 5, i * 5 + 5),
        PatternMatchingType: MATCH_ANY,
      })),
    })
  }

  for (const rule of ours) {
    if (!names.has(rule.Description)) {
      await bunnyApi('DELETE', `/pullzone/${pullZoneId}/edgerules/${rule.Guid}`)
    }
  }
  console.log(`✓ Applied bunny-zone.json to pull zone ${pullZoneId}`)
}

/**
 * @param {boolean} prod - The production site, rather than staging
 * @param {string} [deployId] - Names the deploy, as the bunny CLI otherwise uses the git sha or a content hash
 * @returns {Promise<string | null>} The site's URL
 */
export async function deployToBunny(prod, deployId) {
  const site = bunnySite(prod)
  console.log(`Deploying to bunny.net site ${site}...`)

  await applyBunnyZone(site)

  const idArgs = deployId ? ['--deploy-id', deployId] : []
  // Replaces a deploy of the same ID without asking, as CI can't answer
  const forceArgs = process.env.CI ? ['--force'] : []
  try {
    bunnyCli(
      ['sites', 'deploy', '--site', site, ...idArgs, ...forceArgs, '--no-link'],
      { stdio: 'inherit' }
    )
  } catch (error) {
    throw new Error(`bunny.net deployment failed: ${error.message}`)
  }

  const output = bunnyCli(['sites', 'open', site, '--print'], {
    encoding: 'utf-8',
  })
  return output.match(/https:\/\/\S+/)?.[0] ?? null
}

/** In GitHub Actions, the step's `preview_url` output */
function setOutputUrl(url) {
  if (url && process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `preview_url=${url}\n`)
  }
}

async function main() {
  const [mode, only, deployId] = process.argv.slice(2)
  const prod = mode === 'prod'
  const vercel = only !== 'bunny' && hasVercel()
  const bunny = only !== 'vercel' && hasBunny(prod)

  if ((only === 'vercel' && !vercel) || (only === 'bunny' && !bunny)) {
    console.log(
      `⊘ ${only === 'vercel' ? 'Vercel' : 'bunny.net'} not configured (skipping)`
    )
    return
  }

  if (!vercel && !bunny) {
    console.error('Error: Neither Vercel nor bunny.net is configured.')
    process.exit(1)
  }

  try {
    if (vercel) {
      const url = deployToVercel(prod)
      setOutputUrl(url)
      console.log(`✓ Deployed to Vercel${url ? `: ${url}` : ''}`)
    } else if (only !== 'bunny')
      console.log('⊘ Vercel not configured (skipping)')

    if (bunny) {
      const url = await deployToBunny(prod, deployId)
      setOutputUrl(url)
      console.log(`✓ Deployed to bunny.net${url ? `: ${url}` : ''}`)
    } else if (only !== 'vercel')
      console.log('⊘ bunny.net not configured (skipping)')
  } catch (error) {
    console.error('\n✗ Error:', error.message)
    process.exit(1)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
