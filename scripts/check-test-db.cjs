const validTestDatabase = env => {
  const value = env.PHASE1_TEST_URL;
  if (!value || env.DATABASE_URL !== value || env.DIRECT_URL !== value) return false;
  try {
    const url = new URL(value);
    return ['postgresql:', 'postgres:'].includes(url.protocol) &&
      url.hostname === '127.0.0.1' && url.pathname === '/postgres' &&
      url.search === '?schema=kv_phase1' && !url.hash;
  } catch {
    return false;
  }
};

if (require.main === module && !validTestDatabase(process.env)) {
  console.error('Release checks require matching DATABASE_URL, DIRECT_URL and PHASE1_TEST_URL for disposable PostgreSQL on 127.0.0.1/postgres?schema=kv_phase1.');
  process.exitCode = 1;
}

module.exports = { validTestDatabase };
