const { describe, it } = require('node:test')
const assert = require('node:assert')
const { setTimeout: sleep } = require('node:timers/promises')
const {
  FakeRedisClient,
  createRedisStore,
  stores,
} = require('./helpers/stores')

class FakeRedisClientWithMulti extends FakeRedisClient {
  multi() {
    const commands = []
    return {
      set: (key, value, ...[, ttlInMs]) => {
        commands.push(() =>
          this.read(key) ? null : this.write(key, value, ttlInMs / 1000),
        )
      },
      incrby: (key, by) => {
        commands.push(() => {
          const entry = this.read(key) || { value: '0', expiresAt: null }
          if (!/^-?\d+$/.test(entry.value)) {
            return new Error('ERR value is not an integer or out of range')
          }
          entry.value = String(Number(entry.value) + by)
          this.data.set(key, entry)
          return Number(entry.value)
        })
      },
      exec: (callback) => {
        setImmediate(() =>
          callback(
            null,
            commands.map((command) => command()),
          ),
        )
      },
    }
  }
}

const createStores = {
  ...stores,
  redis: () => createRedisStore(new FakeRedisClientWithMulti()),
}

for (const [name, createStore] of Object.entries(createStores)) {
  const store = createStore()

  describe(`${name} store increment()`, { skip: !store }, () => {
    it('counts up and down from 0', async () => {
      assert.strictEqual(await store.increment('n'), 1)
      assert.strictEqual(await store.increment('n', 5), 6)
      assert.strictEqual(await store.decrement('n'), 5)
      assert.strictEqual(await store.decrement('n', 7), -2)
      assert.strictEqual(await store.get('n'), -2)
      assert.strictEqual(await store.decrement('m', 3), -3)
    })

    it('continues from a value stored with set()', async () => {
      await store.set('stored', 41)
      assert.strictEqual(await store.increment('stored'), 42)
    })

    it('does not lose concurrent updates', async () => {
      const results = await Promise.all(
        Array.from({ length: 50 }, () => store.increment('busy', 1, 60)),
      )
      assert.strictEqual(new Set(results).size, 50)
      assert.strictEqual(await store.get('busy'), 50)
    })

    it('applies the time to live only on creation', async () => {
      await store.increment('window', 1, 0.2)
      await sleep(120)
      assert.strictEqual(await store.increment('window', 1, 0.2), 2)
      await sleep(120)
      assert.strictEqual(await store.get('window'), undefined)
      assert.strictEqual(await store.increment('window', 1, 60), 1)
    })

    it('rejects values and amounts that are not integers', async () => {
      for (const value of ['text', '5', 1.5, null, { n: 1 }]) {
        await store.set('other', value)
        await assert.rejects(store.increment('other', 1, 60), /not an integer/)
        assert.deepStrictEqual(await store.get('other'), value)
      }
      await assert.rejects(store.increment('n', 0.5), TypeError)
      await assert.rejects(store.increment('n', '1'), TypeError)
    })
  })
}
