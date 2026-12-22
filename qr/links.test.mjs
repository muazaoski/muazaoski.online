import test from 'node:test'
import assert from 'node:assert/strict'
import { expiry, handleQR } from './links.mjs'

const origin = 'https://www.muazaoski.site'
const now = new Date('2024-01-31T12:00:00Z')
const create = (months, url = 'https://example.com/') => new Request(origin + '/api/qr', {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
  body: JSON.stringify({ months, url })
})

test('calendar expiry clamps to the last day of the target month', () => {
  for (const [months, expected] of [[1,'2024-02-29'],[3,'2024-04-30'],[9,'2024-10-31'],[12,'2025-01-31']])
    assert.equal(expiry(now, months), expected + 'T12:00:00.000Z')
})

test('only valid web links and supported durations are stored', async () => {
  for (const req of [create(2), create(1,'javascript:alert(1)'), create(3,'https://a:b@example.com'), create(9,'broken')])
    assert.equal((await handleQR(req, {}, now)).status,400)
})

test('a saved QR stops redirecting at the exact expiry time', async () => {
  const links = new Map()
  const store = links
  const { id, expires } = await (await handleQR(create(1), store, now)).json()
  const scan = new Request(origin + '/q/' + id)
  const active = await handleQR(scan, store, new Date(Date.parse(expires)-1))
  assert.equal(active.status,302)
  assert.equal(active.headers.get('location'),'https://example.com/')
  assert.match(active.headers.get('cache-control'),/no-store/)
  assert.equal((await handleQR(scan, store, new Date(expires))).status,410)
  links.clear()
  assert.equal((await handleQR(scan, store, now)).status,410)
})

test('SQLite keeps live links across restarts and purges expired links', async t => {
  const { openLinks } = await import('./sqlite.mjs')
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = mkdtempSync(join(tmpdir(), 'qr-test-'))
  const path = join(dir, 'links.sqlite')
  let store = openLinks(path)
  t.after(() => {
    store.close()
    rmSync(dir, { recursive:true })
  })
  const short = await (await handleQR(create(1), store, now)).json()
  const long = await (await handleQR(create(12), store, now)).json()
  store.close()
  store = openLinks(path)
  assert.ok(store.get(short.id))
  store.purge(new Date(short.expires))
  assert.equal(store.get(short.id), undefined)
  assert.equal(store.get(long.id).url, 'https://example.com/')
})
