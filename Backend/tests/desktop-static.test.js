const assert = require('node:assert/strict')
const { once } = require('node:events')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const { createApp } = require('../Server')

test('serves the desktop frontend for direct navigation to React routes', async () => {
  const frontendDist = fs.mkdtempSync(path.join(os.tmpdir(), 'store-management-ui-'))
  fs.writeFileSync(path.join(frontendDist, 'index.html'), '<main>desktop-ui</main>')
  const previousFrontendDist = process.env.FRONTEND_DIST_DIR
  process.env.FRONTEND_DIST_DIR = frontendDist

  const server = createApp(undefined, undefined, undefined, undefined, {
    requireAuth: false
  }).listen(0)
  await once(server, 'listening')

  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/dashboard/stock`
    )
    assert.equal(response.status, 200)
    assert.match(await response.text(), /desktop-ui/)

    const missingApi = await fetch(
      `http://127.0.0.1:${server.address().port}/api/not-found`
    )
    assert.equal(missingApi.status, 404)
    assert.deepEqual(await missingApi.json(), { message: 'API endpoint was not found.' })
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
    if (previousFrontendDist === undefined) delete process.env.FRONTEND_DIST_DIR
    else process.env.FRONTEND_DIST_DIR = previousFrontendDist
    fs.rmSync(frontendDist, { recursive: true, force: true })
  }
})
