// SPDX-FileCopyrightText: (c) 2024 Robert Tucker
// SPDX-License-Identifier: MIT

// CloudFront Function (cloudfront-js-2.0), viewer request, distribution E1NQG4IMLEUMVY.
// Source of truth for kfinderapp.com's URL rules; apply with the AWS CLI, test with
// `node aws/test-function.mjs [--aws]`. No `export`: CloudFront calls the global `handler`.
//
// The iOS app and App Store Connect link slashless URLs (/support, /legal/privacy), so:
// - www.kfinderapp.com, a trailing slash, or a .html suffix → one 308 to the canonical URL
// - an extensionless path → served from <path>.html (internal rewrite, not a redirect)

var CANONICAL_HOST = 'kfinderapp.com'

function queryString(qs) {
  var parts = []
  Object.keys(qs).forEach(function (key) {
    var entry = qs[key]
    var values = entry.multiValue ? entry.multiValue : [entry]
    values.forEach(function (v) {
      parts.push(v.value === '' ? key : key + '=' + v.value)
    })
  })
  return parts.length ? '?' + parts.join('&') : ''
}

function handler(event) {
  var request = event.request
  var host = request.headers.host ? request.headers.host.value : CANONICAL_HOST
  var uri = request.uri

  // /support/ → /support, /legal/terms.html → /legal/terms, /index.html → /
  var path =
    uri
      .replace(/\/+$/, '')
      .replace(/\.html$/, '')
      .replace(/(^|\/)index$/, '$1')
      .replace(/\/+$/, '') || '/'
  var canonicalHost = host === 'www.' + CANONICAL_HOST ? CANONICAL_HOST : host

  if (path !== uri || canonicalHost !== host) {
    return {
      statusCode: 308,
      statusDescription: 'Permanent Redirect',
      headers: {
        location: { value: 'https://' + canonicalHost + path + queryString(request.querystring) },
        // Viewer-response functions don't run on responses generated here; keep in sync with
        // viewer-response.js.
        'strict-transport-security': { value: 'max-age=63072000' },
      },
    }
  }

  var lastSegment = path.slice(path.lastIndexOf('/') + 1)
  if (path !== '/' && lastSegment.indexOf('.') === -1) {
    request.uri = path + '.html'
  }
  return request
}
