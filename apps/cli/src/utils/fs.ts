import { promises as fsPromises } from "node:fs";
import * as nodeFs from "node:fs";
import path from "node:path";

type WriteJsonOptions = {
  spaces?: number | string;
  EOL?: string;
  encoding?: BufferEncoding;
};

function stripBom(content: string): string {
  return content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await fsPromises.access(target);
    return true;
  } catch {
    return false;
  }
}

function pathExistsSync(target: string): boolean {
  return nodeFs.existsSync(target);
}

async function ensureDir(target: string): Promise<string> {
  await fsPromises.mkdir(target, { recursive: true });
  return target;
}

function ensureDirSync(target: string): string {
  nodeFs.mkdirSync(target, { recursive: true });
  return target;
}

async function ensureFile(target: string): Promise<void> {
  await fsPromises.mkdir(path.dirname(target), { recursive: true });
  await fsPromises.writeFile(target, "", { flag: "a" });
}

function ensureFileSync(target: string): void {
  nodeFs.mkdirSync(path.dirname(target), { recursive: true });
  nodeFs.writeFileSync(target, "", { flag: "a" });
}

async function readJson<T = any>(target: string): Promise<T> {
  return JSON.parse(stripBom(await fsPromises.readFile(target, "utf8"))) as T;
}

function readJSONSync<T = any>(target: string): T {
  return JSON.parse(stripBom(nodeFs.readFileSync(target, "utf8"))) as T;
}

async function writeJson<T>(
  target: string,
  data: T,
  options: WriteJsonOptions = {},
): Promise<void> {
  const spaces = options.spaces ?? 2;
  const eol = options.EOL ?? "\n";
  const content = `${JSON.stringify(data, null, spaces)}${eol}`;
  await fsPromises.writeFile(target, content, options.encoding ?? "utf8");
}

async function remove(target: string): Promise<void> {
  await fsPromises.rm(target, { recursive: true, force: true });
}

function removeSync(target: string): void {
  nodeFs.rmSync(target, { recursive: true, force: true });
}

async function emptyDir(target: string): Promise<void> {
  await fsPromises.mkdir(target, { recursive: true });
  for (const entry of await fsPromises.readdir(target, { withFileTypes: true })) {
    await remove(path.join(target, entry.name));
  }
}

async function copy(
  source: string,
  destination: string,
  options?: Parameters<typeof fsPromises.cp>[2],
): Promise<void> {
  await fsPromises.cp(source, destination, { recursive: true, force: true, ...options });
}

async function move(source: string, destination: string): Promise<void> {
  try {
    await fsPromises.rename(source, destination);
  } catch (error) {
    if (!(error instanceof Error) || !("code" in error) || error.code !== "EXDEV") throw error;
    await fsPromises.cp(source, destination, { recursive: true, force: true });
    await remove(source);
  }
}

const fs = {
  ...nodeFs,
  ...fsPromises,
  pathExists,
  pathExistsSync,
  ensureDir,
  ensureDirSync,
  ensureFile,
  ensureFileSync,
  readJson,
  readJSONSync,
  writeJson,
  remove,
  removeSync,
  emptyDir,
  copy,
  move,
};

export default fs;
