// SPDX-FileCopyrightText: (c) 2024 Robert Tucker
// SPDX-License-Identifier: MIT

// Baseline screenshot + text capture for the Astro migration (Task 1, re-run after each port task).
// playwright-core is not a project dep: install it in a scratch dir and run from there:
//   cd <scratch> && npm i playwright-core@1 && node <repo>/docs/migration/capture.mjs <outDir> [baseUrl] [only,names]
// Uses the system Chrome (channel: 'chrome'). Writes <name>--<viewport>.png (full page) and,
// on the desktop pass, <name>.txt (the rendered text of <main>) for diffing wording.
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
const require = createRequire(process.cwd() + '/')
const { chromium } = require('playwright-core')

const outDir = process.argv[2]
const base = (process.argv[3] ?? 'https://kfinderapp.com').replace(/\/$/, '')
const only = process.argv[4]?.split(',')
mkdirSync(outDir, { recursive: true })

const pages = {
  home: '/',
  support: '/support',
  privacy: '/legal/privacy',
  terms: '/legal/terms',
  disclaimer: '/legal/disclaimer',
  404: '/this-page-does-not-exist',
}

const viewports = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  mobile: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
}

const settle = async (page) => {
  await page.evaluate(() => document.fonts.ready)
  // Scroll through so loading="lazy" images load, then return to top
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      window.scrollTo({ top: y, behavior: 'instant' })
      await new Promise((r) => setTimeout(r, 50))
    }
    window.scrollTo({ top: 0, behavior: 'instant' })
  })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(500)
}

const browser = await chromium.launch({ channel: 'chrome' })
for (const [vpName, vp] of Object.entries(viewports)) {
  const ctx = await browser.newContext(vp)
  const page = await ctx.newPage()
  for (const [name, path] of Object.entries(pages)) {
    if (only && !only.includes(name)) continue
    const res = await page.goto(base + path, { waitUntil: 'networkidle' })
    await settle(page)
    await page.screenshot({ path: `${outDir}/${name}--${vpName}.png`, fullPage: true })
    if (vpName === 'desktop') {
      const text = await page.evaluate(
        () => (document.querySelector('main') ?? document.body).innerText
      )
      writeFileSync(`${outDir}/${name}.txt`, text.trim() + '\n')
    }
    console.log(res.status(), `${name}--${vpName}`)

    if (name === 'support') {
      // Radix renders a <button> trigger; the Astro port renders <summary>.
      await page.locator('main button, main summary').first().click()
      await page.waitForTimeout(400)
      await page.screenshot({ path: `${outDir}/support-open--${vpName}.png`, fullPage: true })
      console.log(res.status(), `support-open--${vpName}`)
    }
  }
  await ctx.close()
}
await browser.close()
