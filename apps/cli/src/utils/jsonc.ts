export type JsonValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | JsonValue[]
  | { [key: string]: JsonValue };

type PropertyRange = {
  indent: string;
  valueStart: number;
  valueEnd: number;
};

type RootProperties = {
  open: number;
  close: number;
  properties: Map<string, PropertyRange>;
  lastValueEnd: number;
};

function stripJsonComments(content: string): string {
  let result = "";
  let index = 0;
  let inString = false;
  let escaped = false;

  while (index < content.length) {
    const char = content[index]!;
    const next = content[index + 1];

    if (inString) {
      result += char;
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      index++;
      continue;
    }

    if (char === '"') {
      inString = true;
      result += char;
      index++;
      continue;
    }

    if (char === "/" && next === "/") {
      index += 2;
      while (index < content.length && content[index] !== "\n") index++;
      continue;
    }

    if (char === "/" && next === "*") {
      index += 2;
      while (index < content.length && !(content[index] === "*" && content[index + 1] === "/")) {
        index++;
      }
      index += 2;
      result += " ";
      continue;
    }

    result += char;
    index++;
  }

  return result;
}

function removeTrailingCommas(content: string): string {
  let result = "";
  let index = 0;
  let inString = false;
  let escaped = false;

  while (index < content.length) {
    const char = content[index]!;
    if (inString) {
      result += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      index++;
      continue;
    }
    if (char === '"') {
      inString = true;
      result += char;
      index++;
      continue;
    }
    if (char === ",") {
      let next = index + 1;
      while (next < content.length && /\s/.test(content[next]!)) next++;
      if (content[next] === "}" || content[next] === "]") {
        index++;
        continue;
      }
    }
    result += char;
    index++;
  }

  return result;
}

export function parseJsonc(content: string): JsonValue {
  return JSON.parse(removeTrailingCommas(stripJsonComments(content))) as JsonValue;
}

function skipTrivia(content: string, index: number, end = content.length): number {
  let cursor = index;
  while (cursor < end) {
    const char = content[cursor];
    if (char === " " || char === "\t" || char === "\r" || char === "\n") {
      cursor++;
      continue;
    }
    if (char === "/" && content[cursor + 1] === "/") {
      cursor += 2;
      while (cursor < end && content[cursor] !== "\n") cursor++;
      continue;
    }
    if (char === "/" && content[cursor + 1] === "*") {
      cursor += 2;
      while (cursor < end && !(content[cursor] === "*" && content[cursor + 1] === "/")) cursor++;
      cursor += 2;
      continue;
    }
    break;
  }
  return cursor;
}

function scanString(content: string, start: number): number {
  let index = start + 1;
  let escaped = false;
  while (index < content.length) {
    const char = content[index];
    if (escaped) escaped = false;
    else if (char === "\\") escaped = true;
    else if (char === '"') return index + 1;
    index++;
  }
  throw new Error("Unterminated JSON string");
}

function scanValueEnd(content: string, start: number): number {
  let index = skipTrivia(content, start);
  const first = content[index];
  if (first === '"') return scanString(content, index);
  if (first === "{" || first === "[") {
    const open = first;
    const close = open === "{" ? "}" : "]";
    let depth = 1;
    index++;
    while (index < content.length && depth > 0) {
      const char = content[index]!;
      if (char === '"') {
        index = scanString(content, index);
        continue;
      }
      if (char === "/" && (content[index + 1] === "/" || content[index + 1] === "*")) {
        index = skipTrivia(content, index);
        continue;
      }
      if (char === open) depth++;
      else if (char === close) depth--;
      index++;
    }
    if (depth !== 0) throw new Error("Unterminated JSONC container");
    return index;
  }

  while (index < content.length && !/[\s,}\]]/.test(content[index]!)) index++;
  return index;
}

function lineIndentAt(content: string, index: number): string {
  const lineStart = content.lastIndexOf("\n", index - 1) + 1;
  const prefix = content.slice(lineStart, index);
  return /^\s*$/.test(prefix) ? prefix : "";
}

function scanRootProperties(content: string): RootProperties {
  const open = skipTrivia(content, 0);
  if (content[open] !== "{") throw new Error("Expected a JSONC object at the root");
  const properties = new Map<string, PropertyRange>();
  let lastValueEnd = -1;
  let index = skipTrivia(content, open + 1);
  let close = -1;

  while (index < content.length) {
    if (content[index] === "}") {
      close = index;
      break;
    }
    if (content[index] === ",") {
      index = skipTrivia(content, index + 1);
      continue;
    }
    if (content[index] !== '"') throw new Error("Invalid JSONC object key");
    const keyStart = index;
    const keyEnd = scanString(content, keyStart);
    const key = JSON.parse(content.slice(keyStart, keyEnd)) as string;
    index = skipTrivia(content, keyEnd);
    if (content[index] !== ":") throw new Error("Expected ':' in JSONC object");
    const valueStart = skipTrivia(content, index + 1);
    const valueEnd = scanValueEnd(content, valueStart);
    properties.set(key, {
      indent: lineIndentAt(content, keyStart),
      valueStart,
      valueEnd,
    });
    lastValueEnd = valueEnd;
    index = skipTrivia(content, valueEnd);
  }

  if (close === -1) throw new Error("Unterminated JSONC object");
  return { open, close, properties, lastValueEnd };
}

function formatValue(value: JsonValue, indent: string): string {
  const serialized = JSON.stringify(value, null, 2) ?? "null";
  return serialized.replace(/\n/g, `\n${indent}`);
}

export function updateJsonc(content: string, updates: Record<string, JsonValue>): string {
  const { open, close, properties, lastValueEnd } = scanRootProperties(content);
  const edits: Array<{ start: number; end: number; text: string }> = [];
  const missing: Array<[string, JsonValue]> = [];

  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined) continue;
    const property = properties.get(key);
    if (property) {
      edits.push({
        start: property.valueStart,
        end: property.valueEnd,
        text: formatValue(value, property.indent),
      });
    } else {
      missing.push([key, value]);
    }
  }

  if (missing.length > 0) {
    const closeIndent = lineIndentAt(content, close);
    const existingIndent = properties.values().next().value?.indent;
    const propertyIndent = existingIndent !== undefined ? existingIndent : `${closeIndent}  `;
    const entries = missing.map(
      ([key, value]) => `"${key}": ${formatValue(value, propertyIndent)}`,
    );

    if (properties.size === 0) {
      const body = entries.join(`,\n${propertyIndent}`);
      edits.push({
        start: open + 1,
        end: close,
        text: `\n${propertyIndent}${body}\n${closeIndent}`,
      });
    } else {
      const trailingTriviaStart = skipTrivia(content, lastValueEnd, close);
      const hasTrailingComma = content[trailingTriviaStart] === ",";
      const insertionStart = hasTrailingComma ? trailingTriviaStart + 1 : lastValueEnd;
      const body = entries.join(`,\n${propertyIndent}`);
      edits.push({
        start: insertionStart,
        end: insertionStart,
        text: `${hasTrailingComma ? "" : ","}\n${propertyIndent}${body}`,
      });
    }
  }

  let result = content;
  for (const edit of edits.sort((left, right) => right.start - left.start)) {
    result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
  }
  return result;
}
