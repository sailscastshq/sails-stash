const { describe, it } = require('node:test')
const assert = require('node:assert')
const { stores } = require('./helpers/stores')

for (const [name, createStore] of Object.entries(stores)) {
  const store = createStore()

  describe(`${name} store`, { skip: !store }, () => {
    it('delete() resolves to 0 for an empty list of keys', async () => {
      assert.strictEqual(await store.delete([]), 0)
    })

    it('delete() still removes one or many keys', async () => {
      await store.set('a', 1)
      await store.set('b', 2)
      await store.set('c', 3)
      assert.strictEqual(await store.delete(['a', 'b', 'missing']), 2)
      assert.strictEqual(await store.delete('c'), 1)
    })

    it('set() with undefined leaves the key missing', async () => {
      await store.set('user', undefined, 60)
      assert.strictEqual(await store.has('user'), false)
      assert.strictEqual(await store.get('user'), undefined)
      assert.strictEqual(await store.get('user', 'default'), 'default')
    })

    it('set() with undefined does not leave the old value behind', async () => {
      await store.set('user', { id: 1 })
      await store.set('user', undefined)
      assert.strictEqual(await store.get('user'), undefined)
    })

    it('fetch() returns undefined without caching it', async () => {
      const miss = await store.fetch('post', async () => undefined, 60)
      assert.strictEqual(miss, undefined)
      assert.strictEqual(await store.has('post'), false)
      const hit = await store.fetch('post', async () => ({ id: 1 }), 60)
      assert.deepStrictEqual(hit, { id: 1 })
    })

    it('null can still be stored', async () => {
      await store.set('nothing', null)
      assert.strictEqual(await store.get('nothing', 'default'), null)
    })
  })
}
