import { describe, expect, test } from "bun:test";

import { VirtualFileSystem } from "../src/core/virtual-fs";

describe("VirtualFileSystem", () => {
  test("writes files, creates implicit directories, and reads content", () => {
    const vfs = new VirtualFileSystem();
    vfs.writeFile("apps/web/src/index.ts", "console.log('web')", "templates/web/index.ts");

    expect(vfs.readFile("/apps/web/src/index.ts")).toBe("console.log('web')");
    expect(vfs.readFile("apps/web/src/index.ts")).toBe("console.log('web')");
    expect(vfs.readFile("apps/web/src/missing.ts")).toBeUndefined();
    expect(vfs.exists("apps/web/src/index.ts")).toBe(true);
    expect(vfs.fileExists("apps/web/src/index.ts")).toBe(true);
    expect(vfs.fileExists("apps/web/src")).toBe(false);
    expect(vfs.directoryExists("/")).toBe(true);
    expect(vfs.directoryExists("apps/web/src")).toBe(true);
    expect(vfs.exists("apps")).toBe(true);
    expect(vfs.exists("missing")).toBe(false);
  });

  test("creates explicit directories and lists direct children", () => {
    const vfs = new VirtualFileSystem();
    vfs.mkdir("packages/empty");
    vfs.writeFile("packages/db/src/index.ts", "db");
    vfs.writeFile("root.txt", "root");

    expect(vfs.listDir("/")).toEqual(["packages", "root.txt"]);
    expect(vfs.listDir("packages")).toEqual(["db", "empty"]);
    expect(vfs.listDir("packages/db/src")).toEqual(["index.ts"]);
    expect(vfs.listDir("missing")).toEqual([]);
    expect(vfs.getAllFiles()).toEqual(["packages/db/src/index.ts", "root.txt"]);
    expect(vfs.getAllDirectories()).toEqual([
      "packages",
      "packages/db",
      "packages/db/src",
      "packages/empty",
    ]);
    expect(vfs.getFileCount()).toBe(2);
    expect(vfs.getDirectoryCount()).toBe(4);
  });

  test("deletes files, preserves directories, and clears the volume", () => {
    const vfs = new VirtualFileSystem();
    vfs.writeFile("apps/server/index.ts", "server");
    vfs.writeFile("apps/server/extra.ts", "extra");

    expect(vfs.deleteFile("apps/server/index.ts")).toBe(true);
    expect(vfs.deleteFile("apps/server/index.ts")).toBe(false);
    expect(vfs.deleteFile("apps/server")).toBe(false);
    expect(vfs.directoryExists("apps/server")).toBe(true);
    expect(vfs.listDir("apps/server")).toEqual(["extra.ts"]);

    vfs.clear();
    expect(vfs.getAllFiles()).toEqual([]);
    expect(vfs.getAllDirectories()).toEqual([]);
    expect(vfs.directoryExists("/")).toBe(true);
    expect(vfs.listDir("/")).toEqual([]);
  });

  test("builds a sorted tree with source paths and extensions", () => {
    const vfs = new VirtualFileSystem();
    vfs.writeFile("apps/web/src/index.ts", "web", "templates/frontend/index.ts");
    vfs.mkdir("apps/web/empty");
    vfs.writeFile("packages/db/src/index.ts", "db");
    vfs.writeFile("package.json", "{}");

    const tree = vfs.toTree("demo");
    expect(tree.path).toBe("");
    expect(tree.name).toBe("demo");
    expect(tree.children.map((child) => child.name)).toEqual(["apps", "packages", "package.json"]);

    const apps = tree.children[0];
    expect(apps.type).toBe("directory");
    if (apps.type !== "directory") throw new Error("expected apps directory");
    const web = apps.children[0];
    if (web.type !== "directory") throw new Error("expected web directory");
    expect(web.children.map((child) => child.name)).toEqual(["empty", "src"]);

    const src = web.children[1];
    if (src.type !== "directory") throw new Error("expected src directory");
    const index = src.children[0];
    expect(index).toMatchObject({
      type: "file",
      path: "apps/web/src/index.ts",
      name: "index.ts",
      extension: "ts",
      content: "web",
      sourcePath: "templates/frontend/index.ts",
    });
  });

  test("reads and writes JSON", () => {
    const vfs = new VirtualFileSystem();
    vfs.writeJson("package.json", { name: "demo", scripts: { build: "bun run build" } });
    expect(vfs.readJson<{ name: string }>("package.json")).toEqual({
      name: "demo",
      scripts: { build: "bun run build" },
    });
    vfs.writeFile("broken.json", "{");
    expect(vfs.readJson("broken.json")).toBeUndefined();
  });
});
