// Tests must never contact live AI providers or other remote HTTP services.
globalThis.fetch = async () => { throw new Error('Network access is disabled in tests'); };
