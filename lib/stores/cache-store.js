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
   * Retrieves the cache store instance.
   * @returns {Promise<any>} A promise that resolves to the cache store instance.
   */
  async getStore() {
    if (!this.store) {
      this.store = await this.sails.getDatastore(this.datastore)
    }
    return this.store
  }

  /**
   * Decrements the integer stored at the specified key. See `increment()`.
   * @param {string} key - The key of the counter.
   * @param {number} [by] - Optional. The integer to subtract, 1 by default.
   * @param {number} [ttlInSeconds] - Optional. Time to live in seconds, applied only if the counter is created.
   * @returns {Promise<number>} A promise that resolves to the new value of the counter.
   */
  async decrement(key, by = 1, ttlInSeconds) {
    return this.increment(key, -by, ttlInSeconds)
  }

  /**
   * Throws unless the amount to increment a counter by is an integer.
   * @param {any} by - The amount to check.
   */
  assertInteger(by) {
    if (!Number.isSafeInteger(by)) {
      throw new TypeError(`Expected an integer, but got: ${by}`)
    }
  }
}

module.exports = CacheStore
