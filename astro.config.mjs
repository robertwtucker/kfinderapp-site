// SPDX-FileCopyrightText: (c) 2024 Robert Tucker
// SPDX-License-Identifier: MIT

// @ts-check
import { defineConfig } from 'astro/config'
import tailwindcss from '@tailwindcss/vite'

// URLs have no trailing slash, as under Next: the iOS app and App Store Connect link
// /legal/* and /support directly. build.format 'file' emits legal/privacy.html, which
// Vercel serves at /legal/privacy (cleanUrls) and 308s /legal/privacy/ to (trailingSlash: false).
export default defineConfig({
  site: 'https://kfinderapp.com',
  output: 'static',
  trailingSlash: 'never',
  build: { format: 'file' },
  vite: { plugins: [tailwindcss()] },
})
