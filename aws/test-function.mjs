// SPDX-FileCopyrightText: (c) 2024 Robert Tucker
// SPDX-License-Identifier: MIT

// Runs aws/functions.tests.json against the CloudFront Functions in aws/.
// Each case's `event` (default viewer-request) picks aws/<event>.js, deployed as kfinderapp-<event>.
//   node aws/test-function.mjs         evaluate locally in a node:vm context
//   node aws/test-function.mjs --aws   run each case through `aws cloudfront test-function`
//                                      against the function's DEVELOPMENT stage
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vm from 'node:vm'

const dir = new URL('.', import.meta.url).pathname
const cases = JSON.parse(readFileSync(join(dir, 'functions.tests.json'), 'utf8'))
const useAws = process.argv.includes('--aws')
const eventType = (c) => c.event ?? 'viewer-request'

const eventFor = (c) => ({
  version: '1.0',
  context: { eventType: eventType(c) },
  viewer: { ip: '1.2.3.4' },
  request: {
    method: 'GET',
    uri: c.uri,
    querystring: c.querystring ?? {},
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
    // Round-trip through JSON so results look like the AWS output (plain objects only).
    return JSON.parse(JSON.stringify(handlers[type](eventFor(c))))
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
cases.forEach((c, i) => {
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
console.log(`${cases.length - failed}/${cases.length} passed (${useAws ? 'aws' : 'local'})`)
process.exit(failed ? 1 : 0)
