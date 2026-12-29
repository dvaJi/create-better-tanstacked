function getClosingDelimiter(opener: string): string | null {
  if (opener === "(") return ")";
  if (opener === "[") return "]";
  if (opener === "{") return "}";
  return null;
}

function isQuote(char: string): boolean {
  return char === '"' || char === "'" || char === "`";
}

function isIdentifierChar(char: string | undefined): boolean {
  return char !== undefined && /[A-Za-z0-9_$]/.test(char);
}

export function skipWhitespaceAndComments(
  source: string,
  start: number,
  limit = source.length,
): number {
  let index = start;
  while (index < limit) {
    const char = source.charAt(index);
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (char === "/" && source.charAt(index + 1) === "/") {
      const newline = source.indexOf("\n", index + 2);
      index = newline === -1 ? limit : Math.min(newline + 1, limit);
      continue;
    }
    if (char === "/" && source.charAt(index + 1) === "*") {
      const end = source.indexOf("*/", index + 2);
      index = end === -1 ? limit : Math.min(end + 2, limit);
      continue;
    }
    break;
  }
  return index;
}

export function findMatchingDelimiter(source: string, openIndex: number): number {
  const opener = source.charAt(openIndex);
  const closer = getClosingDelimiter(opener);
  if (!closer) return -1;

  let depth = 0;
  let index = openIndex;
  while (index < source.length) {
    const char = source.charAt(index);
    if (isQuote(char)) {
      index = skipQuotedString(source, index);
      continue;
    }
    if (char === "/" && source.charAt(index + 1) === "/") {
      const newline = source.indexOf("\n", index + 2);
      if (newline === -1) return -1;
      index = newline;
      continue;
    }
    if (char === "/" && source.charAt(index + 1) === "*") {
      const end = source.indexOf("*/", index + 2);
      if (end === -1) return -1;
      index = end + 2;
      continue;
    }
    if (char === opener) depth += 1;
    if (char === closer) {
      depth -= 1;
      if (depth === 0) return index;
    }
    index += 1;
  }
  return -1;
}

function skipQuotedString(source: string, start: number): number {
  const quote = source.charAt(start);
  let index = start + 1;
  while (index < source.length) {
    const char = source.charAt(index);
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (quote === "`" && char === "$" && source.charAt(index + 1) === "{") {
      const close = findMatchingDelimiter(source, index + 1);
      if (close === -1) return source.length;
      index = close + 1;
      continue;
    }
    if (char === quote) return index + 1;
    index += 1;
  }
  return source.length;
}

function skipToNextTopLevelComma(source: string, start: number, limit: number): number {
  let index = start;
  while (index < limit) {
    const char = source.charAt(index);
    if (isQuote(char)) {
      index = skipQuotedString(source, index);
      continue;
    }
    if (char === "/" && source.charAt(index + 1) === "/") {
      const newline = source.indexOf("\n", index + 2);
      index = newline === -1 ? limit : Math.min(newline + 1, limit);
      continue;
    }
    if (char === "/" && source.charAt(index + 1) === "*") {
      const end = source.indexOf("*/", index + 2);
      index = end === -1 ? limit : Math.min(end + 2, limit);
      continue;
    }
    if (char === "(" || char === "[" || char === "{") {
      const close = findMatchingDelimiter(source, index);
      if (close === -1) return limit;
      index = close + 1;
      continue;
    }
    if (char === ",") return index;
    index += 1;
  }
  return limit;
}

function trimWhitespaceBackwards(source: string, start: number, end: number): number {
  let index = end;
  while (index > start && /\s/.test(source.charAt(index - 1))) index -= 1;
  return index;
}

export type ObjectPropertyMatch =
  | { kind: "property"; valueStart: number; valueEnd: number }
  | { kind: "shorthand"; keyStart: number; keyEnd: number; keyName: string };

export function findObjectProperty(
  source: string,
  objectOpenIndex: number,
  key: string,
): ObjectPropertyMatch | null {
  const objectClose = findMatchingDelimiter(source, objectOpenIndex);
  if (objectClose === -1) return null;

  let index = skipWhitespaceAndComments(source, objectOpenIndex + 1, objectClose);
  while (index < objectClose) {
    index = skipWhitespaceAndComments(source, index, objectClose);
    if (index >= objectClose) break;
    if (source.charAt(index) === ",") {
      index = skipWhitespaceAndComments(source, index + 1, objectClose);
      continue;
    }

    let keyName: string | null = null;
    let keyEnd = index;
    if (isQuote(source.charAt(index))) {
      const end = skipQuotedString(source, index);
      const rawKey = source.slice(index, end);
      if (rawKey.length >= 2) {
        keyName = rawKey.slice(1, -1);
        keyEnd = end;
      }
    } else {
      const match = /^[A-Za-z_$][\w$]*/.exec(source.slice(index, objectClose));
      if (match) {
        keyName = match[0];
        keyEnd = index + keyName.length;
      }
    }

    if (keyName === null) {
      const comma = skipToNextTopLevelComma(source, index, objectClose);
      index = comma < objectClose ? comma + 1 : objectClose;
      continue;
    }

    const afterKey = skipWhitespaceAndComments(source, keyEnd, objectClose);
    if (afterKey < objectClose && source.charAt(afterKey) === ":") {
      const valueStart = skipWhitespaceAndComments(source, afterKey + 1, objectClose);
      const valueLimit = skipToNextTopLevelComma(source, valueStart, objectClose);
      const valueEnd = trimWhitespaceBackwards(source, valueStart, valueLimit);
      if (keyName === key) {
        return { kind: "property", valueStart, valueEnd };
      }
      index = valueLimit < objectClose ? valueLimit + 1 : objectClose;
      continue;
    }

    if (afterKey >= objectClose || source.charAt(afterKey) === ",") {
      if (keyName === key) {
        return { kind: "shorthand", keyStart: index, keyEnd, keyName };
      }
      index = afterKey < objectClose ? afterKey + 1 : objectClose;
      continue;
    }

    const comma = skipToNextTopLevelComma(source, afterKey, objectClose);
    index = comma < objectClose ? comma + 1 : objectClose;
  }

  return null;
}

export function appendArrayElement(
  source: string,
  arrayOpenIndex: number,
  elementText: string,
): string {
  const arrayClose = findMatchingDelimiter(source, arrayOpenIndex);
  if (arrayClose === -1) return source;

  const interior = source.slice(arrayOpenIndex + 1, arrayClose);
  const trimmed = interior.trimEnd();
  const trailingWhitespace = interior.slice(trimmed.length);
  const closeLineStart = source.lastIndexOf("\n", arrayClose - 1) + 1;
  const beforeClose = source.slice(closeLineStart, arrayClose);
  const closeIndent = beforeClose.trim() === "" ? beforeClose : "";
  const elementIndent = `${closeIndent}  `;
  const suffix = trailingWhitespace || `\n${closeIndent}`;

  if (trimmed.trim().length === 0) {
    const nextInterior = `\n${elementIndent}${elementText}${suffix}`;
    return source.slice(0, arrayOpenIndex + 1) + nextInterior + source.slice(arrayClose);
  }

  const hasTrailingComma = trimmed.endsWith(",");
  const comma = hasTrailingComma ? "" : ",";
  const formattedElement =
    hasTrailingComma && !elementText.endsWith(",") ? `${elementText},` : elementText;
  const nextInterior = `${trimmed}${comma}\n${elementIndent}${formattedElement}${suffix}`;
  return source.slice(0, arrayOpenIndex + 1) + nextInterior + source.slice(arrayClose);
}

export function insertObjectProperty(
  source: string,
  objectOpenIndex: number,
  propertyText: string,
): string {
  const objectClose = findMatchingDelimiter(source, objectOpenIndex);
  if (objectClose === -1) return source;

  let previous = objectClose - 1;
  while (previous > objectOpenIndex && /\s/.test(source.charAt(previous))) previous -= 1;
  const previousChar = source.charAt(previous);
  const needsComma = previousChar !== "{" && previousChar !== ",";

  const closeLineStart = source.lastIndexOf("\n", objectClose - 1) + 1;
  const beforeClose = source.slice(closeLineStart, objectClose);
  if (beforeClose.trim() === "") {
    const propertyIndent = `${beforeClose}  `;
    const withComma = needsComma
      ? `${source.slice(0, previous + 1)},${source.slice(previous + 1)}`
      : source;
    const adjustedLineStart = closeLineStart + (needsComma ? 1 : 0);
    return (
      withComma.slice(0, adjustedLineStart) +
      `${propertyIndent}${propertyText},\n` +
      withComma.slice(adjustedLineStart)
    );
  }

  const comma = needsComma ? "," : "";
  return source.slice(0, previous + 1) + `${comma} ${propertyText} ` + source.slice(previous + 1);
}

const IMPORT_DECLARATION_PATTERN = /^import\s+[^;]*;/gm;

function getImportModule(declaration: string): string | null {
  const fromMatch = /\sfrom\s+["']([^"']+)["']/.exec(declaration);
  if (fromMatch) return fromMatch[1] ?? null;
  const sideEffectMatch = /^import\s+["']([^"']+)["']/.exec(declaration);
  return sideEffectMatch?.[1] ?? null;
}

function addNameToExistingImport(declaration: string, moduleName: string, named: string): string {
  const namedMatch = /\{([\s\S]*?)\}/.exec(declaration);
  if (namedMatch && namedMatch.index !== undefined) {
    const inside = namedMatch[1] ?? "";
    if (new RegExp(`\\b${named}\\b`).test(inside)) return declaration;
    const trimmedInside = inside.trim();
    const prefix = `${named}${trimmedInside ? `, ${trimmedInside}` : ""}`;
    const start = namedMatch.index;
    const end = start + namedMatch[0].length;
    return `${declaration.slice(0, start)}{ ${prefix} }${declaration.slice(end)}`;
  }

  const defaultMatch = /^import\s+(type\s+)?([\s\S]+?)\s+from\s+(["'][^"']+["']);?$/.exec(
    declaration.trim(),
  );
  if (defaultMatch) {
    const typePrefix = defaultMatch[1] ?? "";
    const defaultSpecifier = defaultMatch[2] ?? "";
    const moduleLiteral = defaultMatch[3] ?? "";
    if (defaultSpecifier.includes("*")) return declaration;
    return `import ${typePrefix}${defaultSpecifier}, { ${named} } from ${moduleLiteral};`;
  }

  return declaration;
}

export function ensureNamedImport(source: string, moduleName: string, named: string): string {
  const declarations = [...source.matchAll(IMPORT_DECLARATION_PATTERN)];
  let lastImportEnd: number | null = null;

  for (const match of declarations) {
    const declaration = match[0];
    const start = match.index;
    if (start === undefined) continue;
    lastImportEnd = start + declaration.length;

    if (getImportModule(declaration) !== moduleName) continue;
    const updated = addNameToExistingImport(declaration, moduleName, named);
    if (updated !== declaration) {
      return source.slice(0, start) + updated + source.slice(start + declaration.length);
    }
    return source;
  }

  const lineEnding = source.includes("\r\n") ? "\r\n" : "\n";
  const importLine = `import { ${named} } from ${JSON.stringify(moduleName)};`;
  if (lastImportEnd === null) {
    return `${importLine}${lineEnding}${source}`;
  }

  const after = source.slice(lastImportEnd);
  const afterWithoutLeadingNewline = after.replace(/^\r?\n/, "");
  return `${source.slice(0, lastImportEnd)}${lineEnding}${importLine}${lineEnding}${afterWithoutLeadingNewline}`;
}

export function hasModuleImport(source: string, moduleName: string): boolean {
  for (const match of source.matchAll(IMPORT_DECLARATION_PATTERN)) {
    if (getImportModule(match[0]) === moduleName) return true;
  }
  return false;
}

export function collectConfigObjectSpans(
  source: string,
  start: number,
  end: number,
): Array<{ open: number; close: number }> {
  let trimmedStart = skipWhitespaceAndComments(source, start, end);
  let trimmedEnd = trimWhitespaceBackwards(source, trimmedStart, end);
  if (trimmedStart >= trimmedEnd) return [];

  while (
    source.charAt(trimmedStart) === "(" &&
    findMatchingDelimiter(source, trimmedStart) === trimmedEnd - 1
  ) {
    trimmedStart = skipWhitespaceAndComments(source, trimmedStart + 1, trimmedEnd - 1);
    trimmedEnd = trimWhitespaceBackwards(source, trimmedStart, trimmedEnd - 1);
  }

  if (source.charAt(trimmedStart) === "{") {
    const close = findMatchingDelimiter(source, trimmedStart);
    return close === trimmedEnd - 1 ? [{ open: trimmedStart, close }] : [];
  }

  const arrowIndex = findTopLevelArrow(source, trimmedStart, trimmedEnd);
  if (arrowIndex !== -1) {
    const bodyStart = skipWhitespaceAndComments(source, arrowIndex + 2, trimmedEnd);
    if (bodyStart >= trimmedEnd) return [];
    if (source.charAt(bodyStart) === "{") {
      const blockClose = findMatchingDelimiter(source, bodyStart);
      if (blockClose === -1) return [];
      return collectTopLevelReturnObjects(source, bodyStart, blockClose);
    }
    return collectConfigObjectSpans(source, bodyStart, trimmedEnd);
  }

  const functionBody = findFunctionBody(source, trimmedStart, trimmedEnd);
  if (functionBody !== null) {
    return collectTopLevelReturnObjects(source, functionBody.open, functionBody.close);
  }

  return [];
}

function findTopLevelArrow(source: string, start: number, end: number): number {
  let index = start;
  while (index < end) {
    const char = source.charAt(index);
    if (isQuote(char)) {
      index = skipQuotedString(source, index);
      continue;
    }
    if (char === "/" && source.charAt(index + 1) === "/") {
      const newline = source.indexOf("\n", index + 2);
      index = newline === -1 ? end : Math.min(newline + 1, end);
      continue;
    }
    if (char === "/" && source.charAt(index + 1) === "*") {
      const commentEnd = source.indexOf("*/", index + 2);
      index = commentEnd === -1 ? end : Math.min(commentEnd + 2, end);
      continue;
    }
    if (char === "(" || char === "[" || char === "{") {
      const close = findMatchingDelimiter(source, index);
      if (close === -1) return -1;
      index = close + 1;
      continue;
    }
    if (char === "=" && source.charAt(index + 1) === ">") return index;
    index += 1;
  }
  return -1;
}

function findFunctionBody(
  source: string,
  start: number,
  end: number,
): { open: number; close: number } | null {
  const head = /^(?:async\s+)?function\b/.exec(source.slice(start, end));
  if (!head) return null;
  const paramsOpen = source.indexOf("(", start + head[0].length);
  if (paramsOpen === -1 || paramsOpen >= end) return null;
  const paramsClose = findMatchingDelimiter(source, paramsOpen);
  if (paramsClose === -1) return null;
  const bodyOpen = skipWhitespaceAndComments(source, paramsClose + 1, end);
  if (source.charAt(bodyOpen) !== "{") return null;
  const bodyClose = findMatchingDelimiter(source, bodyOpen);
  return bodyClose === -1 ? null : { open: bodyOpen, close: bodyClose };
}

function collectTopLevelReturnObjects(
  source: string,
  blockOpen: number,
  blockClose: number,
): Array<{ open: number; close: number }> {
  const results: Array<{ open: number; close: number }> = [];
  let index = blockOpen + 1;
  while (index < blockClose) {
    const char = source.charAt(index);
    if (isQuote(char)) {
      index = skipQuotedString(source, index);
      continue;
    }
    if (char === "/" && source.charAt(index + 1) === "/") {
      const newline = source.indexOf("\n", index + 2);
      index = newline === -1 ? blockClose : Math.min(newline + 1, blockClose);
      continue;
    }
    if (char === "/" && source.charAt(index + 1) === "*") {
      const commentEnd = source.indexOf("*/", index + 2);
      index = commentEnd === -1 ? blockClose : Math.min(commentEnd + 2, blockClose);
      continue;
    }
    if (
      source.startsWith("return", index) &&
      !isIdentifierChar(source.charAt(index - 1)) &&
      !isIdentifierChar(source.charAt(index + 6))
    ) {
      const expressionStart = skipWhitespaceAndComments(source, index + 6, blockClose);
      const expressionEnd = findReturnExpressionEnd(source, expressionStart, blockClose);
      results.push(...collectConfigObjectSpans(source, expressionStart, expressionEnd));
      index = expressionEnd + 1;
      continue;
    }
    index += 1;
  }
  return results;
}

function findReturnExpressionEnd(source: string, start: number, limit: number): number {
  let index = start;
  while (index < limit) {
    const char = source.charAt(index);
    if (isQuote(char)) {
      index = skipQuotedString(source, index);
      continue;
    }
    if (char === "/" && source.charAt(index + 1) === "/") {
      const newline = source.indexOf("\n", index + 2);
      index = newline === -1 ? limit : Math.min(newline + 1, limit);
      continue;
    }
    if (char === "/" && source.charAt(index + 1) === "*") {
      const commentEnd = source.indexOf("*/", index + 2);
      index = commentEnd === -1 ? limit : Math.min(commentEnd + 2, limit);
      continue;
    }
    if (char === "(" || char === "[" || char === "{") {
      const close = findMatchingDelimiter(source, index);
      if (close === -1) return limit;
      index = close + 1;
      continue;
    }
    if (char === ";") return index;
    index += 1;
  }
  return limit;
}
