import type { VirtualDirectory, VirtualFile } from "../types";
import { dirname, extname, normalize } from "../utils/path";

import type { JsonValue } from "./json-types";

export class VirtualFileSystem {
  private _files = new Map<string, string>();
  private _directories = new Set<string>(["/"]);
  private _sourcePathMap = new Map<string, string>();

  writeFile(filePath: string, content: string, sourcePath?: string): void {
    const path = this.normalizePath(filePath);
    this.ensureDirectory(dirname(path));
    this._files.set(path, content);
    if (sourcePath) {
      this._sourcePathMap.set(path, sourcePath);
    }
  }

  readFile(filePath: string): string | undefined {
    return this._files.get(this.normalizePath(filePath));
  }

  exists(path: string): boolean {
    const normalized = this.normalizePath(path);
    return this._files.has(normalized) || this._directories.has(normalized);
  }

  fileExists(filePath: string): boolean {
    return this._files.has(this.normalizePath(filePath));
  }

  directoryExists(dirPath: string): boolean {
    return this._directories.has(this.normalizePath(dirPath));
  }

  mkdir(dirPath: string): void {
    const normalized = this.normalizePath(dirPath);
    if (this._files.has(normalized)) {
      throw new Error(`Cannot create directory at file path: ${normalized}`);
    }
    this.ensureDirectory(normalized);
  }

  deleteFile(filePath: string): boolean {
    const normalized = this.normalizePath(filePath);
    if (!this._files.delete(normalized)) {
      return false;
    }
    this._sourcePathMap.delete(normalized);
    return true;
  }

  listDir(dirPath: string): string[] {
    const normalized = this.normalizePath(dirPath || "/");
    if (!this._directories.has(normalized)) {
      return [];
    }

    const prefix = normalized === "/" ? "/" : `${normalized}/`;
    const children = new Set<string>();

    for (const filePath of this._files.keys()) {
      if (!filePath.startsWith(prefix)) continue;
      const rest = filePath.slice(prefix.length);
      const slash = rest.indexOf("/");
      if (slash === -1) children.add(rest);
    }

    for (const directory of this._directories) {
      if (directory === "/" || !directory.startsWith(prefix)) continue;
      const rest = directory.slice(prefix.length);
      const slash = rest.indexOf("/");
      if (slash === -1) children.add(rest);
    }

    return [...children].sort();
  }

  readJson<T = unknown>(filePath: string): T | undefined {
    const content = this.readFile(filePath);
    if (!content) return undefined;
    try {
      return JSON.parse(content) as T;
    } catch {
      return undefined;
    }
  }

  writeJson(filePath: string, data: JsonValue, spaces = 2): void {
    this.writeFile(filePath, JSON.stringify(data, null, spaces));
  }

  getAllFiles(): string[] {
    return [...this._files.keys()].map((path) => path.slice(1)).sort();
  }

  getAllDirectories(): string[] {
    return [...this._directories]
      .filter((path) => path !== "/")
      .map((path) => path.slice(1))
      .sort();
  }

  getFileCount(): number {
    return this._files.size;
  }

  getDirectoryCount(): number {
    return this._directories.size - 1;
  }

  toTree(rootName = "project"): VirtualDirectory {
    const root: VirtualDirectory = { type: "directory", path: "", name: rootName, children: [] };
    const directoryNodes = new Map<string, VirtualDirectory>([["", root]]);

    const sortedDirectories = [...this._directories].filter((path) => path !== "/").sort();
    for (const dirPath of sortedDirectories) {
      const relativePath = dirPath.slice(1);
      const parentPath = dirname(relativePath);
      const parentKey = parentPath === "." ? "" : parentPath;
      const name = relativePath.slice(relativePath.lastIndexOf("/") + 1);
      const node: VirtualDirectory = {
        type: "directory",
        path: relativePath,
        name,
        children: [],
      };
      directoryNodes.get(parentKey)?.children.push(node);
      directoryNodes.set(relativePath, node);
    }

    for (const [filePath, content] of this._files) {
      const relativePath = filePath.slice(1);
      const lastSlash = relativePath.lastIndexOf("/");
      const parentKey = lastSlash === -1 ? "" : relativePath.slice(0, lastSlash);
      const name = relativePath.slice(lastSlash + 1);
      const node: VirtualFile = {
        type: "file",
        path: relativePath,
        name,
        content,
        extension: extname(name).slice(1),
      };
      const sourcePath = this._sourcePathMap.get(filePath);
      if (sourcePath) {
        node.sourcePath = sourcePath;
      }
      directoryNodes.get(parentKey)?.children.push(node);
    }

    this.sortChildren(root);
    return root;
  }

  clear(): void {
    this._files.clear();
    this._directories = new Set(["/"]);
    this._sourcePathMap.clear();
  }

  private ensureDirectory(dirPath: string): void {
    const normalized = this.normalizePath(dirPath);
    if (normalized === "/") return;

    let current = "";
    for (const segment of normalized.slice(1).split("/")) {
      current += `/${segment}`;
      this._directories.add(current);
    }
  }

  private sortChildren(node: VirtualDirectory): void {
    node.children.sort((a, b) => {
      if (a.type === "directory" && b.type === "file") return -1;
      if (a.type === "file" && b.type === "directory") return 1;
      return a.name.localeCompare(b.name);
    });
    for (const child of node.children) {
      if (child.type === "directory") this.sortChildren(child);
    }
  }

  private normalizePath(p: string): string {
    return "/" + normalize(p).replace(/^\/+/, "");
  }
}
