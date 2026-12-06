import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { checkTrackerSet, parseTracker } from './tracker.ts';
import { publishedCommittees, type Reassignment } from './groupings.ts';

// Reads the real tracker files, not fixtures. It never skips: with no files it fails, because
// every published committee must have a tracker.
const dir = new URL('../content/trackers/', import.meta.url);
const registry = new URL('../../../registry/groupings.yaml', import.meta.url);

interface TrackerFile {
  id: string;
  frontmatter: Record<string, unknown>;
  body: string;
}

function readTrackers(): TrackerFile[] {
  let names: string[] = [];
  try {
    names = readdirSync(dir).filter((n) => n.endsWith('.md'));
  } catch {
    names = [];
  }
  return names.map((name) => {
    const text = readFileSync(new URL(name, dir), 'utf8').replace(/\r\n?/g, '\n');
    const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
    if (!m) throw new Error(`${name}: no frontmatter`);
    return { id: name.replace(/\.md$/, ''), frontmatter: parse(m[1] as string) as Record<string, unknown>, body: m[2] as string };
  });
}

const files = readTrackers();
const committeeNumbers = publishedCommittees((parse(readFileSync(registry, 'utf8')) as { reassignment?: Reassignment }).reassignment).map(
  (c) => c.number,
);

describe('tracker files', () => {
  it('every tracker file parses', () => {
    for (const f of files) {
      try {
        parseTracker(f.body);
      } catch (e) {
        throw new Error(`${f.id}.md: ${(e as Error).message}`);
      }
    }
  });

  it('match the published committees, one each', () => {
    expect(committeeNumbers.length).toBeGreaterThan(0);
    expect(checkTrackerSet(files.map((f) => ({ id: f.id, group: Number(f.frontmatter.group) })), committeeNumbers)).toEqual([]);
  });

  it('frontmatter has only group and last_updated', () => {
    for (const f of files) expect(Object.keys(f.frontmatter).sort(), `${f.id}.md`).toEqual(['group', 'last_updated']);
  });
});
