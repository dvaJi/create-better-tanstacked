type ParsedVersion = {
  major: number;
  minor: number;
  patch: number;
  prerelease: PrereleasePart[];
};

type PrereleasePart = {
  numeric: boolean;
  numberValue: number;
  stringValue: string;
};

export function normalizeVersion(raw: string): string | null {
  const trimmed = raw.trim();
  const cleaned = trimmed.match(
    /^[=v\s]*(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/,
  );
  if (cleaned) {
    const [, major, minor, patch, prerelease] = cleaned;
    return prerelease ? `${major}.${minor}.${patch}-${prerelease}` : `${major}.${minor}.${patch}`;
  }

  const coerced = trimmed.match(/(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  if (!coerced) return null;
  return `${coerced[1]}.${coerced[2] ?? 0}.${coerced[3] ?? 0}`;
}

function parseVersion(input: string): ParsedVersion | null {
  const normalized = normalizeVersion(input);
  if (!normalized) return null;
  const [core, prereleasePart] = normalized.split("-", 2);
  const [major = 0, minor = 0, patch = 0] = (core ?? "0.0.0").split(".").map(Number);
  const prerelease = prereleasePart
    ? prereleasePart.split(".").map((part): PrereleasePart => {
        const numeric = /^\d+$/.test(part);
        return { numeric, numberValue: numeric ? Number(part) : 0, stringValue: part };
      })
    : [];
  return { major, minor, patch, prerelease };
}

function comparePrerelease(left: PrereleasePart[], right: PrereleasePart[]): number {
  if (left.length === 0 && right.length === 0) return 0;
  if (left.length === 0) return 1;
  if (right.length === 0) return -1;
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const a = left[index];
    const b = right[index];
    if (a === undefined) return -1;
    if (b === undefined) return 1;
    if (a.stringValue === b.stringValue) continue;
    if (a.numeric && b.numeric) return a.numberValue - b.numberValue;
    if (a.numeric) return -1;
    if (b.numeric) return 1;
    return a.stringValue < b.stringValue ? -1 : 1;
  }
  return 0;
}

function compareVersions(left: ParsedVersion, right: ParsedVersion): number {
  if (left.major !== right.major) return left.major - right.major;
  if (left.minor !== right.minor) return left.minor - right.minor;
  if (left.patch !== right.patch) return left.patch - right.patch;
  return comparePrerelease(left.prerelease, right.prerelease);
}

function satisfiesComparator(version: ParsedVersion, comparator: string): boolean {
  const match = comparator.match(/^(\^|~|>=|<=|>|<|=)?\s*(.+)$/);
  if (!match) return false;
  const operator = match[1] ?? "=";
  const target = parseVersion(match[2] ?? "");
  if (!target) return false;

  if (operator === "=") return compareVersions(version, target) === 0;
  if (operator === ">=") return compareVersions(version, target) >= 0;
  if (operator === "<=") return compareVersions(version, target) <= 0;
  if (operator === ">") return compareVersions(version, target) > 0;
  if (operator === "<") return compareVersions(version, target) < 0;

  if (operator === "~") {
    const upper = { ...target, minor: target.minor + 1, patch: 0, prerelease: [] };
    return compareVersions(version, target) >= 0 && compareVersions(version, upper) < 0;
  }

  const upper =
    target.major > 0
      ? { ...target, major: target.major + 1, minor: 0, patch: 0, prerelease: [] }
      : target.minor > 0
        ? { ...target, minor: target.minor + 1, patch: 0, prerelease: [] }
        : { ...target, patch: target.patch + 1, prerelease: [] };
  return compareVersions(version, target) >= 0 && compareVersions(version, upper) < 0;
}

export function satisfies(versionInput: string, range: string): boolean {
  const version = parseVersion(versionInput);
  if (!version) return false;

  return range.split("||").some((alternative) => {
    const comparators = alternative.trim().split(/\s+/).filter(Boolean);
    return (
      comparators.length > 0 && comparators.every((part) => satisfiesComparator(version, part))
    );
  });
}
