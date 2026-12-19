// Generates fixtures/golden/thin-slice.json from the upstream Coach oracle.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

async function main(): Promise<void> {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const oracleDir = path.resolve(process.env.COACH_ORACLE_DIR || '/tmp/opencode/ai-engineering-coach');

  const { parseOpenCodeSessions } = await import(
    pathToFileURL(path.join(oracleDir, 'src/core/parser-opencode.ts')).href
  );
  const { Analyzer } = await import(
    pathToFileURL(path.join(oracleDir, 'src/core/analyzer.ts')).href
  );

  const fixtureDir = path.join(root, 'fixtures', 'opencode');
  const sessions = [
    ...parseOpenCodeSessions(path.join(fixtureDir, 'opencode.db')),
    ...parseOpenCodeSessions(path.join(fixtureDir, 'storage')),
  ];
  const analyzer = new Analyzer(sessions);

  const golden = {
    stats: analyzer.getStats(),
    workspaces: analyzer.getWorkspaces(),
    harnesses: analyzer.getHarnesses(),
  };

  const outPath = path.join(root, 'fixtures', 'golden', 'thin-slice.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(golden, null, 2) + '\n');
  console.log(`Wrote ${path.relative(root, outPath)}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
