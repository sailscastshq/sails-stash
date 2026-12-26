const { describe, it } = require('node:test')
const assert = require('node:assert')
const { setTimeout: sleep } = require('node:timers/promises')
const { stores } = require('./helpers/stores')

for (const [name, createStore] of Object.entries(stores)) {
  const store = createStore()

  describe(`${name} store add()`, { skip: !store }, () => {
    it('stores the value only if the key is missing', async () => {
      assert.strictEqual(await store.add('a', { n: 1 }), true)
      assert.strictEqual(await store.add('a', { n: 2 }), false)
      assert.deepStrictEqual(await store.get('a'), { n: 1 })
    })

    it('lets exactly one of many concurrent callers win', async () => {
      const results = await Promise.all(
        Array.from({ length: 20 }, (_, i) => store.add('race', i, 60)),
      )
      assert.strictEqual(results.filter(Boolean).length, 1)
      assert.strictEqual(await store.get('race'), results.indexOf(true))
    })

    it('treats a stored falsy value as existing', async () => {
      await store.set('zero', 0)
      assert.strictEqual(await store.add('zero', 1), false)
      assert.strictEqual(await store.get('zero'), 0)
    })

    it('lets exactly one caller win after the key expired', async () => {
      await store.add('expiring', 'old', 0.02)
      assert.strictEqual(await store.add('expiring', 'new', 60), false)
      await sleep(40)
      const results = await Promise.all(
        Array.from({ length: 20 }, async (_, i) => {
          if (i % 2) await store.get('expiring')
          return store.add('expiring', i, 60)
        }),
      )
      assert.strictEqual(results.filter(Boolean).length, 1)
    })

    it('adds nothing for undefined', async () => {
      assert.strictEqual(await store.add('undefined', undefined), false)
      assert.strictEqual(await store.get('undefined'), undefined)
    })
  })
}
