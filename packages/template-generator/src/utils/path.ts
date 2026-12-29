type SplitRoot = {
  drive: string;
  absolute: boolean;
  body: string;
};

function splitRoot(input: string): SplitRoot {
  const normalized = input.replaceAll("\\", "/");
  const driveMatch = /^[A-Za-z]:/.exec(normalized);
  const drive = driveMatch?.[0] ?? "";
  const body = drive ? normalized.slice(drive.length) : normalized;
  return { drive, absolute: body.startsWith("/"), body };
}

export function normalize(input: string): string {
  if (!input) return ".";
  const { drive, absolute, body } = splitRoot(input);
  const parts: string[] = [];
  for (const part of body.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (parts.length > 0 && parts[parts.length - 1] !== "..") parts.pop();
      else if (!absolute) parts.push("..");
      continue;
    }
    parts.push(part);
  }
  const joined = parts.join("/");
  if (drive) return `${drive}/${joined}`;
  if (absolute) return joined ? `/${joined}` : "/";
  return joined || ".";
}

export function join(...parts: string[]): string {
  const filtered = parts.filter((part) => part.length > 0);
  if (filtered.length === 0) return ".";
  return normalize(filtered.join("/"));
}

export function dirname(input: string): string {
  const normalized = normalize(input);
  const lastSlash = normalized.lastIndexOf("/");
  if (lastSlash === -1) return ".";
  if (lastSlash === 0) return "/";
  const parent = normalized.slice(0, lastSlash);
  if (/^[A-Za-z]:$/.test(parent)) return `${parent}/`;
  return parent;
}

export function extname(input: string): string {
  const normalized = normalize(input);
  const name = normalized.slice(normalized.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot) : "";
}

export function relative(from: string, to: string): string {
  const fromParts = normalize(from).split("/").filter(Boolean);
  const toParts = normalize(to).split("/").filter(Boolean);
  let common = 0;
  while (
    common < fromParts.length &&
    common < toParts.length &&
    fromParts[common] === toParts[common]
  ) {
    common++;
  }
  const up = Array.from({ length: fromParts.length - common }, () => "..");
  const down = toParts.slice(common);
  return [...up, ...down].join("/");
}
