const asyncStorage = {
  async getItem(key: string): Promise<string | null> {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    window.localStorage.setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    try {
      window.localStorage.removeItem(key);
    } catch {}
  },
  async multiRemove(keys: string[]): Promise<void> {
    for (const key of keys) {
      try {
        window.localStorage.removeItem(key);
      } catch {}
    }
  },
};

export default asyncStorage;
