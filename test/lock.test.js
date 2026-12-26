const { describe, it } = require('node:test')
const assert = require('node:assert')
const { setTimeout: sleep } = require('node:timers/promises')
const {
  FakeRedisClient,
  createRedisStore,
  stores,
} = require('./helpers/stores')

// Stands in for the only script the store runs: delete the key if it is equal.
class FakeRedisClientWithEval extends FakeRedisClient {
  eval(script, keyCount, key, value, callback) {
    setImmediate(() => {
      const entry = this.read(key)
      const isEqual = Boolean(entry) && entry.value === value
      if (isEqual) this.data.delete(key)
      callback(null, isEqual ? 1 : 0)
    })
  }
}

const createStores = {
  ...stores,
  redis: () => createRedisStore(new FakeRedisClientWithEval()),
}

for (const [name, createStore] of Object.entries(createStores)) {
  const store = createStore()

  describe(`${name} store lock()`, { skip: !store }, () => {
    it('is held by one caller until released', async () => {
      const locks = await Promise.all(
        Array.from({ length: 10 }, () => store.lock('a', 60)),
      )
      const held = locks.filter((lock) => lock.acquired)
      assert.strictEqual(held.length, 1)

      const other = locks.find((lock) => !lock.acquired)
      assert.strictEqual(await other.release(), false)
      assert.strictEqual((await store.lock('a', 60)).acquired, false)

      assert.strictEqual(await held[0].release(), true)
      assert.strictEqual(await held[0].release(), false)
      assert.strictEqual((await store.lock('a', 60)).acquired, true)
    })

    it('does not release a lock that someone else took after it expired', async () => {
      const first = await store.lock('b', 0.02)
      await sleep(40)
      const second = await store.lock('b', 60)
      assert.strictEqual(second.acquired, true)
      assert.strictEqual(await first.release(), false)
      assert.strictEqual((await store.lock('b', 60)).acquired, false)
      assert.strictEqual(await second.release(), true)
    })

    it('requires a time to live', async () => {
      await assert.rejects(store.lock('c'), TypeError)
      await assert.rejects(store.lock('c', 0), TypeError)
    })
  })
}
