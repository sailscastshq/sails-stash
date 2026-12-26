const { randomUUID } = require('crypto')

class CacheStore {
  constructor(sails) {
    if (new.target === CacheStore) {
      throw new Error(
        'CacheStore is an abstract class and cannot be instantiated directly',
      )
    }

    this.sails = sails
    this.datastore =
      sails.config.cachestores[sails.config.stash.cachestore].datastore || null
    this.store = null
  }

  /**
   * Tries once to take a lock, without waiting for it.
   * The lock is a regular key in the cache store, so it must not be shared with a cached value.
   * @param {string} key - The key of the lock.
   * @param {number} ttlInSeconds - Seconds until the lock expires if it isn't released before.
   * @returns {Promise<{acquired: boolean, release: () => Promise<boolean>}>} Whether the lock was acquired, and a function to release it. Releasing does nothing and resolves to false if this caller doesn't hold the lock (anymore).
   */
  async lock(key, ttlInSeconds) {
    if (!(ttlInSeconds > 0)) {
      throw new TypeError('A lock needs a time to live in seconds.')
    }
    const owner = randomUUID()
    const acquired = await this.add(key, owner, ttlInSeconds)
    return {
      acquired,
      release: async () => acquired && (await this.deleteIfEqual(key, owner)),
    }
  }

  /**
   * Retrieves the cache store instance.
   * @returns {Promise<any>} A promise that resolves to the cache store instance.
   */
  async getStore() {
    if (!this.store) {
      this.store = await this.sails.getDatastore(this.datastore)
    }
    return this.store
  }
}

module.exports = CacheStore
