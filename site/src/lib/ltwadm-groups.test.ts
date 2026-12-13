import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { entityLabel } from './display.ts';
import { alsoPaysNote, suDistrictLines, tableGroups, type GroupDistrict, type GroupTown } from './ltwadm-groups.ts';

const name = (s: string) => s;
const town = (entity: string, su: string, districts: string[]): GroupTown => ({
  entity,
  su,
  districts,
  published_billed: 1,
  change: 0.01,
  rebuild_off: false,
  blended: districts.length > 1,
  billed_gap: 0,
});
const dist = (entity: string, su: string): GroupDistrict => ({ entity, su, pct_change: 1, reason: null });

describe('tableGroups', () => {
  const towns = [town('t/a', 'su/1', ['d/a', 'd/b']), town('t/utg', 'su/1', [])];
  const districts = [dist('d/a', 'su/1'), dist('d/b', 'su/1'), dist('d/c', 'su/2')];

  it('gives every district a header, even one with no town listed under it or in a SU with no towns', () => {
    const g = tableGroups(towns, districts, name);
    expect(g.map((x) => x.su)).toEqual(['su/1', 'su/2']);
    expect(g[0]!.districts.map((x) => x.slug)).toEqual(['', 'd/a', 'd/b']);
    expect(g[1]!.districts.map((x) => x.slug)).toEqual(['d/c']);
    expect(g[0]!.districts.find((x) => x.slug === 'd/b')!.towns).toEqual([]);
  });

  it('a town sits once, under its first district', () => {
    const g = tableGroups(towns, districts, name);
    const placed = g.flatMap((x) => x.districts.flatMap((y) => y.towns.map((t) => t.entity)));
    expect(placed.sort()).toEqual(['t/a', 't/utg']);
    expect(g[0]!.districts.find((x) => x.slug === 'd/a')!.towns.map((t) => t.entity)).toEqual(['t/a']);
  });
});

describe('suDistrictLines', () => {
  const towns = [town('t/a', 'su/1', ['d/a', 'd/b']), town('t/b', 'su/1', ['d/a'])];
  const districts = [dist('d/b', 'su/1'), dist('d/a', 'su/1'), dist('d/c', 'su/2')];
  it('lists every district in the SU, sorted, with the towns that pay into it and the others they also pay into', () => {
    const lines = suDistrictLines('su/1', towns, districts, name);
    expect(lines.map((l) => l.district.entity)).toEqual(['d/a', 'd/b']);
    expect(lines[0]!.towns.map((t) => t.entity)).toEqual(['t/a', 't/b']);
    expect(lines[0]!.alsoIn).toEqual(['d/b']);
    expect(lines[1]!.towns.map((t) => t.entity)).toEqual(['t/a']);
    expect(lines[1]!.alsoIn).toEqual(['d/a']);
  });
  it('says so when towns also pay into other districts, and nothing when none do', () => {
    expect(alsoPaysNote(['Mount Anthony'])).toBe('Includes towns that also pay into Mount Anthony.');
    expect(alsoPaysNote([])).toBeNull();
  });
});

const file = new URL('../generated/ltwadm-correction.json', import.meta.url);
const reg = new URL('../generated/registry.json', import.meta.url);
describe.skipIf(!existsSync(file) || !existsSync(reg))('against the generated data', () => {
  const data = JSON.parse(readFileSync(file, 'utf8')) as { towns: GroupTown[]; districts: GroupDistrict[] };
  const entities = (JSON.parse(readFileSync(reg, 'utf8')) as { entities: { slug: string; name: string }[] }).entities;
  const label = (s: string) => entityLabel(s, entities);

  it('all 122 districts appear exactly once as a header, including Southwest Vermont UESD #87 and Athens-Grafton', () => {
    const headers = tableGroups(data.towns, data.districts, label).flatMap((g) => g.districts.map((x) => x.slug).filter(Boolean));
    expect(data.districts).toHaveLength(122);
    expect(headers).toHaveLength(122);
    expect(new Set(headers).size).toBe(122);
    expect([...headers].sort()).toEqual(data.districts.map((d) => d.entity).sort());
    expect(headers).toContain('ud/southwest-vermont-union-elementary-87');
    expect(headers).toContain('ud/athens-grafton');
  });

  it('every town is placed exactly once (259), and every header has its info', () => {
    const groups = tableGroups(data.towns, data.districts, label);
    const placed = groups.flatMap((g) => g.districts.flatMap((x) => x.towns.map((t) => t.entity)));
    expect(placed).toHaveLength(259);
    expect(new Set(placed).size).toBe(259);
    for (const g of groups) for (const x of g.districts) if (x.slug) expect(x.info, x.slug).not.toBeNull();
  });

  it('the Southwest Vermont SU line lists Mount Anthony and #87, each saying it shares towns with the other', () => {
    const lines = suDistrictLines('su/southwest-vermont', data.towns, data.districts, label);
    const names = lines.map((l) => l.district.entity);
    expect(names).toContain('ud/mount-anthony-union-high-14');
    expect(names).toContain('ud/southwest-vermont-union-elementary-87');
    const u87 = lines.find((l) => l.district.entity === 'ud/southwest-vermont-union-elementary-87')!;
    expect(u87.towns.length).toBeGreaterThan(0);
    expect(u87.alsoIn).toContain('ud/mount-anthony-union-high-14');
    const ma = lines.find((l) => l.district.entity === 'ud/mount-anthony-union-high-14')!;
    expect(ma.alsoIn).toContain('ud/southwest-vermont-union-elementary-87');
  });
});
