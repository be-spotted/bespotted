const items = new Map();

export default {
  async getItem(key) {
    return items.has(key) ? items.get(key) : null;
  },
  async setItem(key, value) {
    items.set(key, String(value));
  },
  async removeItem(key) {
    items.delete(key);
  },
  async multiRemove(keys) {
    for (const key of keys) items.delete(key);
  },
  clear() {
    items.clear();
  },
};
