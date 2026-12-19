// Generates deterministic OpenCode SQLite and legacy JSON fixtures.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixtureDir = path.join(root, 'fixtures', 'opencode');
const dbPath = path.join(fixtureDir, 'opencode.db');
const storageDir = path.join(fixtureDir, 'storage');

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2) + '\n');
}

fs.rmSync(dbPath, { force: true });
fs.rmSync(storageDir, { recursive: true, force: true });
fs.mkdirSync(fixtureDir, { recursive: true });

const db = new DatabaseSync(dbPath);
db.exec(`
  CREATE TABLE session (
    id TEXT PRIMARY KEY,
    project_id TEXT,
    parent_id TEXT,
    directory TEXT,
    title TEXT,
    slug TEXT,
    time_created INTEGER,
    time_updated INTEGER
  );
  CREATE TABLE message (
    id TEXT PRIMARY KEY,
    session_id TEXT,
    time_created INTEGER,
    time_updated INTEGER,
    data TEXT
  );
  CREATE TABLE part (
    id TEXT PRIMARY KEY,
    session_id TEXT,
    message_id TEXT,
    time_created INTEGER,
    time_updated INTEGER,
    data TEXT
  );
`);

const insertSession = db.prepare(
  'INSERT INTO session (id, project_id, parent_id, directory, title, slug, time_created, time_updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
);
const insertMessage = db.prepare(
  'INSERT INTO message (id, session_id, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?)',
);
const insertPart = db.prepare(
  'INSERT INTO part (id, session_id, message_id, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?, ?)',
);

insertSession.run(
  'ses-a', 'proj-a', null, '/work/alpha', 'Alpha task', 'alpha-task',
  1767225600000, 1767225620000,
);
insertMessage.run(
  'm-u1', 'ses-a', 1767225600000, 1767225600000,
  JSON.stringify({ role: 'user', agent: 'build', time: { created: 1767225600000 } }),
);
insertPart.run(
  'p-u1', 'ses-a', 'm-u1', 1767225600000, 1767225600000,
  JSON.stringify({ id: 'p-u1', sessionID: 'ses-a', messageID: 'm-u1', type: 'text', text: 'Explain the parser' }),
);
insertMessage.run(
  'm-a1', 'ses-a', 1767225610000, 1767225620000,
  JSON.stringify({
    role: 'assistant',
    parentID: 'm-u1',
    agent: 'build',
    modelID: 'claude-sonnet-4',
    model: { providerID: 'anthropic', modelID: 'claude-sonnet-4' },
    tokens: { input: 100, output: 50, cache: { read: 20, write: 10 } },
    time: { created: 1767225610000, completed: 1767225620000 },
  }),
);
insertPart.run(
  'p-a1', 'ses-a', 'm-a1', 1767225610000, 1767225610000,
  JSON.stringify({ id: 'p-a1', sessionID: 'ses-a', messageID: 'm-a1', type: 'text', text: 'Here is the answer' }),
);
db.close();

writeJson(path.join(storageDir, 'session', 'global', 'ses-b.json'), {
  id: 'ses-b',
  directory: '/work/beta',
  title: 'Beta task',
  time: { created: 1767225700000, updated: 1767225780000 },
});
writeJson(path.join(storageDir, 'message', 'ses-b', 'm-u2.json'), {
  id: 'm-u2',
  sessionID: 'ses-b',
  role: 'user',
  time: { created: 1767225700000 },
});
writeJson(path.join(storageDir, 'message', 'ses-b', 'm-a2.json'), {
  id: 'm-a2',
  sessionID: 'ses-b',
  role: 'assistant',
  parentID: 'm-u2',
  modelID: 'gpt-5.4-mini',
  tokens: { input: 10, output: 5 },
  time: { created: 1767225710000, completed: 1767225780000 },
});
writeJson(path.join(storageDir, 'part', 'm-u2', 'p-u2.json'), {
  id: 'p-u2',
  sessionID: 'ses-b',
  messageID: 'm-u2',
  type: 'text',
  text: 'Legacy prompt',
});
writeJson(path.join(storageDir, 'part', 'm-a2', 'p-a2.json'), {
  id: 'p-a2',
  sessionID: 'ses-b',
  messageID: 'm-a2',
  type: 'text',
  text: 'Legacy answer',
});

const v2Dir = path.join(root, 'fixtures', 'opencode-v2');
const v2Path = path.join(v2Dir, 'opencode.db');
fs.rmSync(v2Dir, { recursive: true, force: true });
fs.mkdirSync(v2Dir, { recursive: true });
const v2 = new DatabaseSync(v2Path);
v2.exec(`
  CREATE TABLE session_v2 (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL, workspace_id TEXT, parent_id TEXT,
    slug TEXT NOT NULL, directory TEXT NOT NULL, title TEXT, agent TEXT, model TEXT,
    time_created INTEGER NOT NULL, time_updated INTEGER NOT NULL
  );
  CREATE TABLE session_message (
    id TEXT PRIMARY KEY, session_id TEXT NOT NULL, type TEXT NOT NULL, seq INTEGER NOT NULL,
    time_created INTEGER NOT NULL, time_updated INTEGER NOT NULL, data TEXT NOT NULL
  );
  CREATE TABLE session_part (
    message_id TEXT NOT NULL, session_id TEXT NOT NULL, ordinal INTEGER NOT NULL,
    type TEXT NOT NULL, call_id TEXT, time_created INTEGER NOT NULL, time_updated INTEGER NOT NULL,
    data TEXT NOT NULL, PRIMARY KEY (message_id, ordinal)
  );
`);
v2.prepare(
  'INSERT INTO session_v2 (id, project_id, workspace_id, parent_id, slug, directory, title, time_created, time_updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
).run('ses-v2', 'proj-v2', null, null, 'v2-task', '/work/gamma', 'V2 task', 1767225800000, 1767225820000);
v2.prepare(
  'INSERT INTO session_message (id, session_id, type, seq, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?, ?, ?)',
).run(
  'm-v2u', 'ses-v2', 'user', 1, 1767225800000, 1767225800001,
  JSON.stringify({
    metadata: { agent: 'build', model: { providerID: 'opencode-go', modelID: 'gpt-5.4-mini' } },
    time: { created: 1767225800000 },
    text: 'V2 prompt',
  }),
);
v2.prepare(
  'INSERT INTO session_message (id, session_id, type, seq, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?, ?, ?)',
).run(
  'm-v2a', 'ses-v2', 'assistant', 2, 1767225810000, 1767225820000,
  JSON.stringify({
    time: { created: 1767225810000, completed: 1767225820000 },
    agent: 'build',
    model: { id: 'gpt-5.4-mini', providerID: 'opencode-go' },
    tokens: { input: 10, output: 5, reasoning: 2, cache: { read: 3, write: 1 } },
    finish: 'stop',
  }),
);
v2.prepare(
  'INSERT INTO session_part (message_id, session_id, ordinal, type, call_id, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
).run(
  'm-v2a', 'ses-v2', 0, 'text', null, 1767225810000, 1767225810001,
  JSON.stringify({ type: 'text', text: 'V2 answer' }),
);
v2.close();

console.log(
  `Wrote ${path.relative(root, dbPath)}, ${path.relative(root, storageDir)}/, and ${path.relative(root, v2Path)}`,
);
