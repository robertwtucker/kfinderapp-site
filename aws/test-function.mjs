// SPDX-FileCopyrightText: (c) 2024 Robert Tucker
// SPDX-License-Identifier: MIT

// Runs aws/functions.tests.json against the CloudFront Functions in aws/.
// Each case's `event` (default viewer-request) picks aws/<event>.js, deployed as kfinderapp-<event>.
//   node aws/test-function.mjs         evaluate locally in a node:vm context
//   node aws/test-function.mjs --aws   run each case through `aws cloudfront test-function`
//                                      against the function's DEVELOPMENT stage
// test-function gives request.rawQueryString() no query string (it returns undefined for any
// test event), so --aws skips cases with a `rawQuery`. Check those live with curl after publishing.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vm from 'node:vm'

const dir = new URL('.', import.meta.url).pathname
const cases = JSON.parse(readFileSync(join(dir, 'functions.tests.json'), 'utf8'))
const useAws = process.argv.includes('--aws')
const eventType = (c) => c.event ?? 'viewer-request'

// A case's `rawQuery` is the query string as sent, without the `?` (absent: no `?` at all).
// Parse it the way CloudFront does for the event's `querystring`: first value in `value`,
// and every value in `multiValue` when a key repeats.
const parseQuery = (raw) => {
  const qs = {}
  if (!raw) return qs
  for (const part of raw.split('&')) {
    const i = part.indexOf('=')
    const key = i === -1 ? part : part.slice(0, i)
    const value = i === -1 ? '' : part.slice(i + 1)
    if (!qs[key]) qs[key] = { value }
    else (qs[key].multiValue ??= [{ value: qs[key].value }]).push({ value })
  }
  return qs
}

const eventFor = (c) => ({
  version: '1.0',
  context: { eventType: eventType(c) },
  viewer: { ip: '1.2.3.4' },
  request: {
    method: 'GET',
    uri: c.uri,
    querystring: parseQuery(c.rawQuery),
    headers: { host: { value: c.host } },
    cookies: {},
  },
  ...(eventType(c) === 'viewer-response' && {
    response: {
      statusCode: c.status ?? 200,
      statusDescription: 'OK',
      headers: c.responseHeaders ?? {},
      cookies: {},
    },
  }),
})

const localRunner = () => {
  const handlers = {}
  return (c) => {
    const type = eventType(c)
    handlers[type] ??= vm.runInNewContext(
      `${readFileSync(join(dir, `${type}.js`), 'utf8')}\n;handler`,
      {}
    )
    const event = eventFor(c)
    // The cloudfront-js-2.0 runtime provides this helper on the request; node:vm doesn't.
    event.request.rawQueryString = () => c.rawQuery
    // Round-trip through JSON so results look like the AWS output (plain objects only).
    return JSON.parse(JSON.stringify(handlers[type](event)))
  }
}

const awsRunner = () => {
  const etags = {}
  const tmp = mkdtempSync(join(tmpdir(), 'cf-test-'))
  const aws = (...args) => JSON.parse(execFileSync('aws', args, { encoding: 'utf8' }))
  return (c, i) => {
    const name = `kfinderapp-${eventType(c)}`
    etags[name] ??= aws(
      'cloudfront',
      'describe-function',
      '--name',
      name,
      '--stage',
      'DEVELOPMENT'
    ).ETag
    const file = join(tmp, `event-${i}.json`)
    writeFileSync(file, JSON.stringify(eventFor(c)))
    const out = aws(
      'cloudfront',
      'test-function',
      '--name',
      name,
      '--if-match',
      etags[name],
      '--stage',
      'DEVELOPMENT',
      '--event-object',
      `fileb://${file}`
    ).TestResult
    if (out.FunctionErrorMessage) throw new Error(out.FunctionErrorMessage)
    const result = JSON.parse(out.FunctionOutput)
    // test-function wraps the return value as { request } or { response }.
    return result.response ?? result.request
  }
}

const describe = (expect) => {
  if (expect.redirect !== undefined) return `308 ${expect.redirect}`
  if (expect.headers !== undefined) return JSON.stringify(expect.headers)
  return expect.uri
}

const actual = (expect, result) => {
  if (expect.redirect !== undefined)
    return `${result.statusCode} ${result.headers?.location?.value}`
  if (expect.headers !== undefined) {
    const picked = {}
    for (const k of Object.keys(expect.headers)) picked[k] = result.headers?.[k]?.value
    return JSON.stringify(picked)
  }
  return result.statusCode ? `${result.statusCode} (redirect)` : result.uri
}

const run = useAws ? awsRunner() : localRunner()
let failed = 0
let skipped = 0
cases.forEach((c, i) => {
  if (useAws && c.rawQuery !== undefined) {
    skipped++
    console.log(`skip ${c.name} (no raw query string in test-function)`)
    return
  }
  const want = describe(c.expect)
  let got
  try {
    got = actual(c.expect, run(c, i))
  } catch (e) {
    got = `error: ${e.message}`
  }
  const ok = got === want
  if (!ok) failed++
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${c.name}${ok ? '' : `\n     want ${want}\n     got  ${got}`}`
  )
})
const ran = cases.length - skipped
console.log(
  `${ran - failed}/${ran} passed (${useAws ? 'aws' : 'local'})${skipped ? `, ${skipped} skipped` : ''}`
)
process.exit(failed ? 1 : 0)
