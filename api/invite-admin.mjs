import { appConfig } from '../server.mjs';
import { createStore } from './store.mjs';

const email = process.argv[2];
if (!email) {
  console.error('Usage : npm run invite:admin -- adresse@example.org');
  process.exitCode = 1;
} else {
  const { origin, dbPath } = appConfig();
  const store = createStore(dbPath);
  try {
    const invitation = store.invite(email, 'admin');
    console.log(`${origin}/#invitation=${invitation.token}`);
  } catch (exception) {
    console.error(exception.message);
    process.exitCode = 1;
  } finally { store.close(); }
}
