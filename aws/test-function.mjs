// SPDX-FileCopyrightText: (c) 2024 Robert Tucker
// SPDX-License-Identifier: MIT

// Runs aws/viewer-request.tests.json against aws/viewer-request.js.
//   node aws/test-function.mjs         evaluate locally in a node:vm context
//   node aws/test-function.mjs --aws   run each case through `aws cloudfront test-function`
//                                      against the DEVELOPMENT stage of kfinderapp-viewer-request
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vm from 'node:vm'

const FUNCTION_NAME = 'kfinderapp-viewer-request'
const dir = new URL('.', import.meta.url).pathname
const cases = JSON.parse(readFileSync(join(dir, 'viewer-request.tests.json'), 'utf8'))
const useAws = process.argv.includes('--aws')

const eventFor = (c) => ({
  version: '1.0',
  context: { eventType: 'viewer-request' },
  viewer: { ip: '1.2.3.4' },
  request: {
    method: 'GET',
    uri: c.uri,
    querystring: c.querystring ?? {},
    headers: { host: { value: c.host } },
    cookies: {},
  },
})

const runLocal = () => {
  const code = readFileSync(join(dir, 'viewer-request.js'), 'utf8')
  const handler = vm.runInNewContext(`${code}\n;handler`, {})
  // Round-trip through JSON so results look like the AWS output (plain objects only).
  return (event) => JSON.parse(JSON.stringify(handler(event)))
}

const runAws = () => {
  const etag = execFileSync(
    'aws',
    ['cloudfront', 'describe-function', '--name', FUNCTION_NAME, '--stage', 'DEVELOPMENT'],
    { encoding: 'utf8' }
  )
  const ifMatch = JSON.parse(etag).ETag
  const tmp = mkdtempSync(join(tmpdir(), 'cf-test-'))
  return (event, i) => {
    const file = join(tmp, `event-${i}.json`)
    writeFileSync(file, JSON.stringify(event))
    const out = JSON.parse(
      execFileSync(
        'aws',
        [
          'cloudfront',
          'test-function',
          '--name',
          FUNCTION_NAME,
          '--if-match',
          ifMatch,
          '--stage',
          'DEVELOPMENT',
          '--event-object',
          `fileb://${file}`,
        ],
        { encoding: 'utf8' }
      )
    ).TestResult
    if (out.FunctionErrorMessage) throw new Error(out.FunctionErrorMessage)
    const result = JSON.parse(out.FunctionOutput)
    // test-function wraps the return value as { request } or { response }.
    return result.response ?? result.request
  }
}

const verdict = (expect, result) => {
  if (expect.redirect !== undefined) {
    const got = `${result.statusCode} ${result.headers?.location?.value}`
    return [got === `308 ${expect.redirect}`, got]
  }
  const got = result.statusCode ? `${result.statusCode} (redirect)` : result.uri
  return [got === expect.uri, got]
}

const run = useAws ? runAws() : runLocal()
let failed = 0
cases.forEach((c, i) => {
  let ok, got
  try {
    ;[ok, got] = verdict(c.expect, run(eventFor(c), i))
  } catch (e) {
    ok = false
    got = `error: ${e.message}`
  }
  if (!ok) failed++
  const want = c.expect.redirect !== undefined ? `308 ${c.expect.redirect}` : c.expect.uri
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${c.name}${ok ? '' : `\n     want ${want}\n     got  ${got}`}`
  )
})
console.log(`${cases.length - failed}/${cases.length} passed (${useAws ? 'aws' : 'local'})`)
process.exit(failed ? 1 : 0)
