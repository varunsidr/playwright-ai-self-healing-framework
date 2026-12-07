'use strict';

const origin = require('../config/ecommerce-staging.preview.json').deployment.origin;

async function previewCookie(secret, request = fetch) {
  if (typeof secret !== 'string' || !secret.trim())
    throw new Error('Vercel Preview credential is missing');
  const url = new URL('/api/health', origin);
  let response;
  try {
    response = await request(url.href, {
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
      headers: {
        'x-vercel-protection-bypass': secret,
        'x-vercel-set-bypass-cookie': 'true',
      },
    });
    const location = response.headers.get('location');
    if (location && [302, 307].includes(response.status)) {
      const target = new URL(location, url);
      if (target.origin === url.origin && target.pathname === url.pathname) {
        for (const header of response.headers.getSetCookie()) {
          const match = /^_vercel_jwt=([A-Za-z0-9._~-]+);/i.exec(header);
          if (match) return { name: '_vercel_jwt', value: match[1] };
        }
      }
    }
  } catch {
    // Do not propagate a transport error that could include credential material.
  }
  throw new Error('Vercel did not issue an access cookie for the pinned Preview');
}

module.exports = { previewCookie };
