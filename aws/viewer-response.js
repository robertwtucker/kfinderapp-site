// SPDX-FileCopyrightText: (c) 2024 Robert Tucker
// SPDX-License-Identifier: MIT

// CloudFront Function (cloudfront-js-2.0), viewer response, distribution E1NQG4IMLEUMVY.
// Adds HSTS exactly as Vercel sent it. A function rather than a response headers policy because
// the distribution's Free pricing plan doesn't allow custom response headers policies.

function handler(event) {
  var response = event.response
  response.headers['strict-transport-security'] = { value: 'max-age=63072000' }
  return response
}
