/**
 * Copyright 2026 Mike Odnis
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * @file firestore.rules, run by the Firestore emulator: no client, signed in or not, may read or
 * write the guestbook, the poster records, another app's guestbook or any other path. The site
 * reads and writes only on the server, with the Admin SDK, which bypasses rules.
 *
 * Run with `bun run test:rules`: firebase-tools starts the emulator (it needs Java 21), runs this
 * file with vitest.rules.config.ts, and stops it. The project id is a `demo-` one, so nothing
 * here can reach a real Firebase project; the documents are synthetic.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const PROJECT_ID = 'demo-portfolio';
const APP_ID = 'test-app';
const MESSAGES = `artifacts/${APP_ID}/public/data/message`;
const POSTERS = `artifacts/${APP_ID}/private/data/messagePoster`;
const OTHER_APP_MESSAGES = 'artifacts/another-app/public/data/message';
const MESSAGE_ID = 'message-1';
const POSTER_UID = 'uid-poster';

const MESSAGE = {
  authorName: 'Visitor',
  message: 'Hello from the guestbook',
  createdAt: '2026-11-01T12:00:00.000Z',
  plainText: true,
} as const;

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8') },
  });
  await testEnv.clearFirestore();
  // What the Admin SDK stores: a message and, apart, who posted it.
  await testEnv.withSecurityRulesDisabled(async (server) => {
    const db = server.firestore();
    await db.doc(`${MESSAGES}/${MESSAGE_ID}`).set(MESSAGE);
    await db.doc(`${POSTERS}/${MESSAGE_ID}`).set({ uid: POSTER_UID, createdAt: MESSAGE.createdAt });
    await db.doc(`${OTHER_APP_MESSAGES}/${MESSAGE_ID}`).set(MESSAGE);
    await db.doc(`messages/${MESSAGE_ID}`).set(MESSAGE);
    await db.doc(`users/${POSTER_UID}`).set({ name: 'Visitor' });
  });
});

afterAll(async () => {
  if (!testEnv) return;
  await testEnv.clearFirestore();
  await testEnv.cleanup();
});

const CLIENTS: ReadonlyArray<readonly [string, () => RulesTestContext]> = [
  ['a visitor who is not signed in', () => testEnv.unauthenticatedContext()],
  [
    'a guest (anonymous sign-in)',
    () =>
      testEnv.authenticatedContext('uid-guest', { firebase: { sign_in_provider: 'anonymous' } }),
  ],
  [
    "the message's own poster (Google sign-in)",
    () =>
      testEnv.authenticatedContext(POSTER_UID, {
        name: 'Visitor',
        firebase: { sign_in_provider: 'google.com' },
      }),
  ],
];

describe('the seeded documents', () => {
  it('exist, so every denial below comes from the rules, not a missing document', async () => {
    await testEnv.withSecurityRulesDisabled(async (server) => {
      const db = server.firestore();
      const messages = await assertSucceeds(db.collection(MESSAGES).get());
      const poster = await assertSucceeds(db.doc(`${POSTERS}/${MESSAGE_ID}`).get());

      expect(messages.docs.map((doc) => doc.id)).toEqual([MESSAGE_ID]);
      expect(poster.get('uid')).toBe(POSTER_UID);
    });
  });
});

describe.each(CLIENTS)('%s', (_client, contextFor) => {
  const db = () => contextFor().firestore();

  it('cannot get a guestbook message', async () => {
    await assertFails(db().doc(`${MESSAGES}/${MESSAGE_ID}`).get());
  });

  it('cannot list the guestbook, with or without a small limit', async () => {
    await assertFails(db().collection(MESSAGES).get());
    await assertFails(db().collection(MESSAGES).limit(1).get());
    await assertFails(db().collection(MESSAGES).orderBy('createdAt', 'desc').limit(50).get());
  });

  it('cannot query the messages of every app at once (collection group)', async () => {
    await assertFails(db().collectionGroup('message').limit(1).get());
  });

  it('cannot create, update or delete a guestbook message', async () => {
    await assertFails(db().doc(`${MESSAGES}/new-message`).set(MESSAGE));
    await assertFails(db().collection(MESSAGES).add(MESSAGE));
    await assertFails(db().doc(`${MESSAGES}/${MESSAGE_ID}`).update({ message: 'Edited' }));
    await assertFails(db().doc(`${MESSAGES}/${MESSAGE_ID}`).delete());
  });

  it('cannot read or write who posted a message', async () => {
    await assertFails(db().doc(`${POSTERS}/${MESSAGE_ID}`).get());
    await assertFails(db().collection(POSTERS).limit(1).get());
    await assertFails(db().doc(`${POSTERS}/new-message`).set({ uid: 'uid-forged' }));
  });

  it("cannot read or write another app's guestbook", async () => {
    await assertFails(db().doc(`${OTHER_APP_MESSAGES}/${MESSAGE_ID}`).get());
    await assertFails(db().collection(OTHER_APP_MESSAGES).limit(1).get());
    await assertFails(db().doc(`${OTHER_APP_MESSAGES}/new-message`).set(MESSAGE));
  });

  it('cannot read or write any other path', async () => {
    await assertFails(db().doc(`messages/${MESSAGE_ID}`).get());
    await assertFails(db().collection('messages').limit(1).get());
    await assertFails(db().doc(`users/${POSTER_UID}`).get());
    await assertFails(db().doc('users/uid-new').set({ name: 'Someone' }));
    await assertFails(db().doc('anything/at-all').set({ value: 1 }));
  });
});
