import path from 'node:path';

function invalid(message) {
  const error = new Error(message);
  error.name = 'ConfigurationError';
  throw error;
}

// Never log environment values: they can contain client secrets or DB passwords.
export function readConfig(env, root) {
  const required = ['AUTH0_DOMAIN', 'AUTH0_CLIENT_ID', 'AUTH0_CLIENT_SECRET', 'AUTH0_SESSION_SECRET'];
  const missing = required.filter(key => !String(env[key] || '').trim());
  if (missing.length) invalid(`Auth0 setup is incomplete. Fill ${missing.join(', ')} in your private .env. Run npm run setup first. See START_HERE.md.`);
  const production = env.NODE_ENV === 'production' || Boolean(env.RENDER);
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) invalid('PORT must be a whole number from 1 to 65535.');
  if (production && !env.APP_BASE_URL) invalid('Set APP_BASE_URL to the HTTPS address of this Project 3 deployment.');
  let base;
  try { base = new URL(String(env.APP_BASE_URL || `http://localhost:${port}`)); }
  catch { invalid('APP_BASE_URL must be a valid full URL.'); }
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash || base.pathname !== '/') {
    invalid('APP_BASE_URL must be an HTTP(S) origin, without a path, credentials, query or fragment.');
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
  if (base.protocol !== 'https:' && (production || !loopback)) invalid('Use HTTPS for deployed apps. Plain HTTP is allowed only on localhost.');
  const domain = String(env.AUTH0_DOMAIN).trim().replace(/^https:\/\//, '').replace(/\/$/, '').toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(domain) || !domain.includes('.') || domain.includes('..')) {
    invalid('AUTH0_DOMAIN must be your Auth0 hostname, such as your-tenant.us.auth0.com.');
  }
  const sessionSecret = String(env.AUTH0_SESSION_SECRET).trim();
  if (sessionSecret.length < 32) invalid('AUTH0_SESSION_SECRET must contain at least 32 random characters. npm run setup generates one privately.');
  const mongoUri = String(env.MONGODB_URI || '').trim();
  if (mongoUri && !/^mongodb(?:\+srv)?:\/\//.test(mongoUri)) invalid('MONGODB_URI must start with mongodb:// or mongodb+srv://.');
  if (production && !mongoUri) invalid('Production requires MONGODB_URI. Local JSON storage is for development only.');
  const databaseName = String(env.MONGODB_DB || 'beyond_the_buy').trim();
  if (!/^[a-zA-Z0-9_-]{1,63}$/.test(databaseName)) invalid('MONGODB_DB must be a simple database name using letters, numbers, underscores or hyphens.');
  return {
    domain, issuer: `https://${domain}/`,
    clientId: String(env.AUTH0_CLIENT_ID).trim(),
    clientSecret: String(env.AUTH0_CLIENT_SECRET).trim(),
    sessionSecret, baseUrl: base.origin,
    port, host: production ? '0.0.0.0' : '127.0.0.1',
    trustProxy: Boolean(env.RENDER) || env.TRUST_PROXY === '1',
    mongoUri, databaseName,
    localFile: path.join(root, 'data', 'project3-purchases.json'),
  };
}
