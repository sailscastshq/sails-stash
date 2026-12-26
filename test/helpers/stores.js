const RedisStore = require('../../lib/stores/redis-store')
const MemoryStore = require('../../lib/stores/memory-store')
const SQLiteStore = require('../../lib/stores/sqlite-store')

/**
 * Minimal in-memory stand-in for the callback-style client that sails-redis
 * leases, covering the commands the store uses. Like a real server, it answers
 * asynchronously and one command at a time.
 */
class FakeRedisClient {
  constructor() {
    this.data = new Map()
  }

  #reply(callback, command) {
    setImmediate(() => {
      try {
        callback(null, command())
      } catch (err) {
        callback(err)
      }
    })
  }

  read(key) {
    const entry = this.data.get(key)
    if (entry && entry.expiresAt && entry.expiresAt <= Date.now()) {
      this.data.delete(key)
      return undefined
    }
    return entry
  }

  write(key, value, ttlInSeconds) {
    if (value === undefined) {
      throw new Error('invalid argument type of "undefined"')
    }
    const expiresAt = ttlInSeconds ? Date.now() + ttlInSeconds * 1000 : null
    this.data.set(key, { value: String(value), expiresAt })
    return 'OK'
  }

  get(key, callback) {
    this.#reply(callback, () => {
      const entry = this.read(key)
      return entry ? entry.value : null
    })
  }

  set(key, value, ...options) {
    const callback = options.pop()
    this.#reply(callback, () => {
      if (options.includes('NX') && this.read(key)) return null
      const px = options.indexOf('PX')
      return this.write(key, value, px === -1 ? null : options[px + 1] / 1000)
    })
  }

  setex(key, ttlInSeconds, value, callback) {
    this.#reply(callback, () => this.write(key, value, ttlInSeconds))
  }

  del(keys, callback) {
    this.#reply(callback, () => {
      const list = [].concat(keys)
      if (list.length === 0) {
        throw new Error("ERR wrong number of arguments for 'del' command")
      }
      return list.filter((key) => this.data.delete(key)).length
    })
  }
}

function openSQLite() {
  try {
    const { DatabaseSync } = require('node:sqlite')
    return new DatabaseSync(':memory:')
  } catch (err) {
    return null // node:sqlite needs a newer Node.js, so those tests are skipped
  }
}

function fakeSails(datastore) {
  return {
    config: {
      stash: { cachestore: 'default' },
      cachestores: { default: { datastore: 'cache' } },
    },
    getDatastore: () => datastore,
  }
}

function createRedisStore(client = new FakeRedisClient()) {
  return new RedisStore(
    fakeSails({ leaseConnection: async (during) => during(client) }),
  )
}

function createSQLiteStore() {
  const db = openSQLite()
  if (!db) return null
  return new SQLiteStore(
    fakeSails({
      leaseConnection: async (during) => during(db),
      // Same result shape as sails-sqlite
      sendNativeQuery: async (sql, bindings = []) => {
        const statement = db.prepare(sql)
        if (/^\s*SELECT/i.test(sql)) {
          return { rows: statement.all(...bindings), changes: 0 }
        }
        const { changes } = statement.run(...bindings)
        return { rows: [], changes }
      },
    }),
  )
}

function createMemoryStore() {
  return new MemoryStore(fakeSails())
}

module.exports = {
  FakeRedisClient,
  createRedisStore,
  stores: {
    memory: createMemoryStore,
    redis: createRedisStore,
    sqlite: createSQLiteStore,
  },
}
