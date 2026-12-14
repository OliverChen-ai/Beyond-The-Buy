import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';

const template = await readFile(new URL('../.env.example', import.meta.url), 'utf8');
const contents = template.replace(/^AUTH0_SESSION_SECRET=$/m, `AUTH0_SESSION_SECRET=${randomBytes(64).toString('hex')}`);
try {
  await writeFile(new URL('../.env', import.meta.url), contents, { flag: 'wx', mode: 0o600 });
  console.log('Created your private .env with a random session secret.');
  console.log('Fill the three Auth0 application settings, then run npm start. See START_HERE.md.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('Your .env already exists. It was left unchanged. See START_HERE.md.');
}
