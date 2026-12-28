export type YamlMapping = { [key: string]: YamlValue };

export type YamlValue = string | number | boolean | null | undefined | YamlValue[] | YamlMapping;

type BunYamlApi = {
  parse(input: string): YamlValue;
  stringify(input: YamlValue, replacer?: undefined | null, space?: string | number): string;
};

type GlobalWithBunYaml = typeof globalThis & {
  Bun?: { YAML?: BunYamlApi };
};

export function isYamlMapping(value: YamlValue): value is YamlMapping {
  return (
    value !== null &&
    value !== undefined &&
    !Array.isArray(value) &&
    Object.prototype.toString.call(value) === "[object Object]"
  );
}

function getBunYaml(): BunYamlApi | undefined {
  return (globalThis as GlobalWithBunYaml).Bun?.YAML;
}

type YamlEntry = { indent: number; text: string };

function stripInlineComment(line: string): string {
  let quote: '"' | "'" | null = null;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (quote) {
      if (char === "\\" && quote === '"') {
        index++;
        continue;
      }
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === "#" && (index === 0 || /\s/.test(line[index - 1] ?? ""))) {
      return line.slice(0, index);
    }
  }
  return line;
}

function parseScalar(raw: string): YamlValue {
  const value = raw.trim();
  if (!value) return "";
  if (value === "[]") return [];
  if (value === "{}") return {};
  if (value.startsWith("[") && value.endsWith("]")) {
    const inner = value.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(",").map((item) => parseScalar(item));
  }
  if (value.startsWith('"') && value.endsWith('"')) return JSON.parse(value) as YamlValue;
  if (value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replaceAll("''", "'");
  }
  if (value === "null" || value === "~") return null;
  if (value === "true") return true;
  if (value === "false") return false;
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) return Number(value);
  return value;
}

function parseKey(raw: string): string {
  const value = raw.trim();
  if (value.startsWith('"') && value.endsWith('"')) return JSON.parse(value) as string;
  if (value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replaceAll("''", "'");
  }
  return value;
}

function findMappingColon(text: string): number {
  let quote: '"' | "'" | null = null;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quote) {
      if (char === "\\" && quote === '"') {
        index++;
        continue;
      }
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === ":") {
      const next = text[index + 1];
      if (next === undefined || /\s/.test(next)) return index;
    }
  }
  return -1;
}

function parseBlock(entries: YamlEntry[], start: number, indent: number): [YamlValue, number] {
  const first = entries[start];
  if (!first) return [null, start];
  const isArray =
    first.text.startsWith("-") && (first.text.length === 1 || /\s/.test(first.text[1] ?? ""));
  if (isArray) {
    const result: YamlValue[] = [];
    let index = start;
    while (index < entries.length) {
      const entry = entries[index]!;
      if (entry.indent < indent) break;
      if (entry.indent > indent) break;
      if (
        !(entry.text.startsWith("-") && (entry.text.length === 1 || /\s/.test(entry.text[1] ?? "")))
      ) {
        break;
      }
      const rest = entry.text.slice(1).trim();
      index++;
      if (!rest) {
        const next = entries[index];
        if (next && next.indent > indent) {
          const [value, nextIndex] = parseBlock(entries, index, next.indent);
          result.push(value);
          index = nextIndex;
        } else {
          result.push(null);
        }
        continue;
      }
      const colon = findMappingColon(rest);
      if (colon !== -1) {
        const item: YamlMapping = {};
        const key = parseKey(rest.slice(0, colon));
        const valueText = rest.slice(colon + 1).trim();
        if (valueText) {
          item[key] = parseScalar(valueText);
        } else {
          const next = entries[index];
          if (next && next.indent > indent) {
            const [value, nextIndex] = parseBlock(entries, index, next.indent);
            item[key] = value;
            index = nextIndex;
          } else {
            item[key] = null;
          }
        }
        result.push(item);
      } else {
        result.push(parseScalar(rest));
      }
    }
    return [result, index];
  }

  const result: YamlMapping = {};
  let index = start;
  while (index < entries.length) {
    const entry = entries[index]!;
    if (entry.indent < indent) break;
    if (entry.indent > indent) {
      index++;
      continue;
    }
    const colon = findMappingColon(entry.text);
    if (colon === -1) {
      index++;
      continue;
    }
    const key = parseKey(entry.text.slice(0, colon));
    const valueText = entry.text.slice(colon + 1).trim();
    index++;
    if (valueText) {
      if (valueText.startsWith("{")) {
        const inner = valueText.slice(1, -1).trim();
        const map: YamlMapping = {};
        if (inner) {
          for (const pair of inner.split(",")) {
            const pairColon = findMappingColon(pair);
            if (pairColon === -1) continue;
            map[parseKey(pair.slice(0, pairColon))] = parseScalar(pair.slice(pairColon + 1));
          }
        }
        result[key] = map;
      } else {
        result[key] = parseScalar(valueText);
      }
      continue;
    }
    const next = entries[index];
    if (next && next.indent > indent) {
      const [value, nextIndex] = parseBlock(entries, index, next.indent);
      result[key] = value;
      index = nextIndex;
    } else {
      result[key] = null;
    }
  }
  return [result, index];
}

function parseFallback(input: string): YamlValue {
  const entries: YamlEntry[] = [];
  for (const rawLine of input.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const withoutComment = stripInlineComment(rawLine);
    if (!withoutComment.trim()) continue;
    const indent = withoutComment.length - withoutComment.trimStart().length;
    const text = withoutComment.trim();
    if (text === "---" || text === "...") continue;
    entries.push({ indent, text });
  }
  if (entries.length === 0) return null;
  const [value] = parseBlock(entries, 0, entries[0]!.indent);
  return value;
}

function scalar(value: YamlValue): string {
  if (value === null || value === undefined) return "null";
  if (Array.isArray(value) || isYamlMapping(value)) return "";
  if (value === true || value === false) return String(value);
  if (value === Number(value)) return String(value);
  const stringValue = String(value);
  const requiresQuotes =
    stringValue.length === 0 ||
    /^\s|\s$/.test(stringValue) ||
    /^(?:true|false|null|~|[-+]?(?:\d+|\d*\.\d+))$/i.test(stringValue) ||
    /^[-?:,[\]{}#&*!|>'"%@`]/.test(stringValue) ||
    /[:#\n\r]/.test(stringValue);
  return requiresQuotes ? JSON.stringify(stringValue) : stringValue;
}

function stringifyBlock(value: YamlValue, indent: number): string {
  const pad = " ".repeat(indent);
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    return value
      .map((item) => {
        if (isYamlMapping(item)) {
          return `${pad}-\n${stringifyBlock(item, indent + 2)}`;
        }
        return `${pad}- ${scalar(item)}`;
      })
      .join("\n");
  }
  if (isYamlMapping(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) return "{}";
    return entries
      .map(([key, item]) => {
        const renderedKey = scalar(key);
        if (Array.isArray(item)) {
          if (item.length === 0) return `${pad}${renderedKey}: []`;
          return `${pad}${renderedKey}:\n${stringifyBlock(item, indent + 2)}`;
        }
        if (isYamlMapping(item)) {
          if (Object.keys(item).length === 0) return `${pad}${renderedKey}: {}`;
          return `${pad}${renderedKey}:\n${stringifyBlock(item, indent + 2)}`;
        }
        return `${pad}${renderedKey}: ${scalar(item)}`;
      })
      .join("\n");
  }
  return `${pad}${scalar(value)}`;
}

function stringifyFallback(value: YamlValue): string {
  return `${stringifyBlock(value, 0)}\n`;
}

export function parseYaml(input: string): YamlValue {
  const bunYaml = getBunYaml();
  return bunYaml ? bunYaml.parse(input) : parseFallback(input);
}

export function stringifyYaml(value: YamlValue, space = 2): string {
  const bunYaml = getBunYaml();
  const output = bunYaml ? bunYaml.stringify(value, null, space) : stringifyFallback(value);
  return output.endsWith("\n") ? output : `${output}\n`;
}
