export const BRANCH_PREFIX = 'trackers/weekly-';

/** The weekly job may push only to branches it owns. */
export function isAllowedBranch(name: string): boolean {
  return name.startsWith(BRANCH_PREFIX) && name.length > BRANCH_PREFIX.length;
}

export interface OpenPr {
  number: number;
  headRefName: string;
  updatedAt: string;
}

/**
 * Where this run's commits go. The newest open weekly PR is added to (the others are only
 * reported); with none open, a dated branch, suffixed `-2`, `-3`... if the name is already taken.
 */
export function chooseBranch(i: { runDate: string; openPrs: OpenPr[]; remoteBranches: string[] }): {
  branch: string;
  reusePr: number | null;
  otherOpenPrs: number[];
} {
  const weekly = i.openPrs
    .filter((p) => isAllowedBranch(p.headRefName))
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const [newest, ...rest] = weekly;
  if (newest) return { branch: newest.headRefName, reusePr: newest.number, otherOpenPrs: rest.map((p) => p.number) };

  const base = `${BRANCH_PREFIX}${i.runDate}`;
  let branch = base;
  for (let n = 2; i.remoteBranches.includes(branch); n += 1) branch = `${base}-${n}`;
  return { branch, reusePr: null, otherOpenPrs: [] };
}
