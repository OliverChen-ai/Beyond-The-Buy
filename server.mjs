import 'dotenv/config';
import mongoose from 'mongoose';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createApp } from './src/app.mjs';
import { LocalPurchaseStore, MongoPurchaseStore } from './src/purchases.mjs';
import { readConfig } from './src/config.mjs';
import { createAuthenticationMiddleware } from './src/auth.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
let connection;
let store;
let server;

async function start() {
  const config = readConfig(process.env, root);
  if (config.mongoUri) {
    connection = await mongoose.createConnection(config.mongoUri, {
      dbName: config.databaseName,
      serverSelectionTimeoutMS: 10000,
    }).asPromise();
    store = new MongoPurchaseStore({ connection });
  } else {
    store = new LocalPurchaseStore({ filePath: config.localFile });
  }
  await store.initialize();
  const app = createApp({
    store,
    authenticationMiddleware: createAuthenticationMiddleware(config),
    baseUrl: config.baseUrl,
    publicDir: path.join(root, 'public'),
    logger: console,
  });
  if (config.trustProxy) app.set('trust proxy', 1);
  server = app.listen(config.port, config.host, () => {
    console.log(`Beyond the Buy: ${config.baseUrl}`);
    console.log(`My journal: ${config.baseUrl}/after-you-buy/`);
    console.log(`Storage: ${store.kind === 'mongodb' ? 'MongoDB / ' + config.databaseName : 'local development file (not MongoDB)'}`);
    console.log('Personal records require Auth0 sign in in both storage modes.');
  });
  server.on('error', () => {
    console.error('The server could not listen. Check that the configured port is free.');
    void stop(1);
  });
}

let stopping = false;
async function stop(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  if (server) await new Promise(resolve => server.close(resolve));
  try {
    await store?.close();
    if (connection?.readyState) await connection.close();
  } finally {
    process.exitCode = exitCode;
  }
}

process.once('SIGINT', () => void stop());
process.once('SIGTERM', () => void stop());
start().catch(async error => {
  if (error.name === 'ConfigurationError') console.error(error.message);
  else console.error('Could not start. Check the private Auth0 settings and MongoDB connection in .env. See START_HERE.md.');
  await stop(1);
});
