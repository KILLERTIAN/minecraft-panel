import test from "node:test";
import assert from "node:assert/strict";
import { promises as fsp } from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  deleteModFile,
  validateModFilename,
  ModDeleteError,
} from "../lib/mods.ts";
import {
  cleanModName,
  matchesDeleteConfirmation,
} from "../lib/mod-utils.ts";

async function createTempModsDir(): Promise<{ dir: string; cleanup: () => Promise<void> }> {
  const tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), "mcpanel-mods-test-"));
  const modsDir = path.join(tmpRoot, "mods");
  await fsp.mkdir(modsDir, { recursive: true });

  return {
    dir: modsDir,
    cleanup: async () => {
      await fsp.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
    },
  };
}

test("validateModFilename: allows valid .jar and .jar.disabled filenames", () => {
  assert.equal(validateModFilename("fabric-api-0.100.8.jar"), "fabric-api-0.100.8.jar");
  assert.equal(validateModFilename("sodium-mc1.21-0.5.8.jar"), "sodium-mc1.21-0.5.8.jar");
  assert.equal(validateModFilename("worldedit.jar.disabled"), "worldedit.jar.disabled");
  assert.equal(validateModFilename("mod with spaces.jar"), "mod with spaces.jar");
});

test("validateModFilename: rejects path traversal and absolute paths", () => {
  const badNames = [
    "../world/level.dat",
    "..\\server.properties",
    "..\\mods\\test.jar",
    "sub/mod.jar",
    "./mod.jar",
    "/etc/passwd",
    "C:\\test.jar",
    "mod\0.jar",
    "..",
    ".",
  ];

  for (const bad of badNames) {
    assert.throws(
      () => validateModFilename(bad),
      (err: any) => err instanceof ModDeleteError && err.code === "INVALID_FILENAME" && err.status === 400,
      `Expected "${bad}" to be rejected`
    );
  }
});

test("validateModFilename: rejects non-jar, non-jar.disabled and empty/whitespace inputs", () => {
  const badNames = [
    "",
    "   ",
    "mod.zip",
    "mod.txt",
    "level.dat",
    "mod.jar.bak",
    "mod.jar.disabled.old",
    ".jar",
    ".jar.disabled",
    "mod.JAR", // case sensitive check
    123 as any,
    null as any,
  ];

  for (const bad of badNames) {
    assert.throws(
      () => validateModFilename(bad),
      (err: any) => err instanceof ModDeleteError && err.code === "INVALID_FILENAME" && err.status === 400,
      `Expected "${bad}" to be rejected`
    );
  }
});

test("matchesDeleteConfirmation: requires exact filename match", () => {
  const filename = "ultimate-sleep-1.2.0.jar";
  const displayName = cleanModName(filename); // "Ultimate Sleep"

  // Must reject display name
  assert.equal(matchesDeleteConfirmation(displayName, filename), false);
  // Must reject partial names or trailing/leading whitespace
  assert.equal(matchesDeleteConfirmation("ultimate-sleep", filename), false);
  assert.equal(matchesDeleteConfirmation(" ultimate-sleep-1.2.0.jar ", filename), false);
  assert.equal(matchesDeleteConfirmation("Ultimate-Sleep-1.2.0.jar", filename), false);
  assert.equal(matchesDeleteConfirmation("", filename), false);

  // Must accept exact filename
  assert.equal(matchesDeleteConfirmation(filename, filename), true);

  // Works for disabled mod
  const disabledFile = "ultimate-sleep-1.2.0.jar.disabled";
  assert.equal(matchesDeleteConfirmation(cleanModName(disabledFile), disabledFile), false);
  assert.equal(matchesDeleteConfirmation(disabledFile, disabledFile), true);
});

test("deleteModFile: successfully deletes an active .jar mod", async () => {
  const { dir, cleanup } = await createTempModsDir();
  try {
    const modFile = path.join(dir, "my-mod-1.0.jar");
    const siblingFile = path.join(dir, "other-mod-2.0.jar");
    await fsp.writeFile(modFile, "dummy jar content");
    await fsp.writeFile(siblingFile, "sibling content");

    const result = await deleteModFile(dir, "my-mod-1.0.jar");
    assert.deepEqual(result, { ok: true, deleted: "my-mod-1.0.jar" });

    // Target deleted
    const targetExists = await fsp.stat(modFile).then(() => true).catch(() => false);
    assert.equal(targetExists, false);

    // Sibling untouched
    const siblingContent = await fsp.readFile(siblingFile, "utf8");
    assert.equal(siblingContent, "sibling content");
  } finally {
    await cleanup();
  }
});

test("deleteModFile: successfully deletes a disabled .jar.disabled mod", async () => {
  const { dir, cleanup } = await createTempModsDir();
  try {
    const modFile = path.join(dir, "my-mod-1.0.jar.disabled");
    await fsp.writeFile(modFile, "disabled jar content");

    const result = await deleteModFile(dir, "my-mod-1.0.jar.disabled");
    assert.deepEqual(result, { ok: true, deleted: "my-mod-1.0.jar.disabled" });

    const targetExists = await fsp.stat(modFile).then(() => true).catch(() => false);
    assert.equal(targetExists, false);
  } finally {
    await cleanup();
  }
});

test("deleteModFile: handles duplicate display names correctly", async () => {
  const { dir, cleanup } = await createTempModsDir();
  try {
    const modV1 = "ultimate-sleep-1.0.0.jar";
    const modV2 = "ultimate-sleep-2.0.0.jar";

    // Both produce identical display name
    assert.equal(cleanModName(modV1), "Ultimate Sleep");
    assert.equal(cleanModName(modV2), "Ultimate Sleep");

    const pathV1 = path.join(dir, modV1);
    const pathV2 = path.join(dir, modV2);

    await fsp.writeFile(pathV1, "content v1");
    await fsp.writeFile(pathV2, "content v2");

    // Deleting V1 leaves V2 completely intact
    const result = await deleteModFile(dir, modV1);
    assert.equal(result.deleted, modV1);

    const v1Exists = await fsp.stat(pathV1).then(() => true).catch(() => false);
    assert.equal(v1Exists, false);

    const v2Content = await fsp.readFile(pathV2, "utf8");
    assert.equal(v2Content, "content v2");
  } finally {
    await cleanup();
  }
});

test("deleteModFile: returns NOT_FOUND (404) for missing file or missing directory", async () => {
  const { dir, cleanup } = await createTempModsDir();
  try {
    await assert.rejects(
      () => deleteModFile(dir, "nonexistent-mod.jar"),
      (err: any) => err instanceof ModDeleteError && err.code === "NOT_FOUND" && err.status === 404
    );

    const missingDir = path.join(dir, "does_not_exist");
    await assert.rejects(
      () => deleteModFile(missingDir, "test.jar"),
      (err: any) => err instanceof ModDeleteError && err.code === "NOT_FOUND" && err.status === 404
    );
  } finally {
    await cleanup();
  }
});

test("deleteModFile: rejects symlinks and protects targets outside mods directory", async () => {
  const { dir, cleanup } = await createTempModsDir();
  try {
    const outsideTarget = path.join(path.dirname(dir), "sensitive-outside.jar");
    await fsp.writeFile(outsideTarget, "protected outside content");

    const symlinkPath = path.join(dir, "symlink-mod.jar");
    let canSymlink = true;
    try {
      await fsp.symlink(outsideTarget, symlinkPath);
    } catch {
      // Windows unprivileged environments might deny symlink creation
      canSymlink = false;
    }

    if (canSymlink) {
      await assert.rejects(
        () => deleteModFile(dir, "symlink-mod.jar"),
        (err: any) => err instanceof ModDeleteError && err.code === "SYMLINK_REJECTED" && err.status === 400
      );

      // Outside target must NOT have been deleted
      const outsideContent = await fsp.readFile(outsideTarget, "utf8");
      assert.equal(outsideContent, "protected outside content");

      // Symlink itself must not be deleted either
      const symlinkExists = await fsp.lstat(symlinkPath).then(() => true).catch(() => false);
      assert.equal(symlinkExists, true);
    }
  } finally {
    await cleanup();
  }
});

test("deleteModFile: prevents concurrent deletions of the same mod file", async () => {
  const { dir, cleanup } = await createTempModsDir();
  try {
    const filename = "concurrent-test.jar";
    const filePath = path.join(dir, filename);
    await fsp.writeFile(filePath, "test content");

    // Launch two deletions in parallel
    const p1 = deleteModFile(dir, filename);
    const p2 = deleteModFile(dir, filename);

    const results = await Promise.allSettled([p1, p2]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    // Exactly one must succeed, the other rejected with IN_PROGRESS (409) or NOT_FOUND (404)
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);

    const rejectionReason: any = (rejected[0] as PromiseRejectedResult).reason;
    assert.ok(
      rejectionReason instanceof ModDeleteError &&
        (rejectionReason.code === "IN_PROGRESS" || rejectionReason.code === "NOT_FOUND"),
      `Expected IN_PROGRESS or NOT_FOUND, got ${rejectionReason?.code}`
    );
  } finally {
    await cleanup();
  }
});

test("codebase verification: neither lib/mods.ts nor server/mods/route.ts invokes Docker lifecycle", async () => {
  const currentDir = (import.meta as any).dirname || path.resolve(process.cwd(), "tests");
  const modsLibPath = path.resolve(currentDir, "../lib/mods.ts");
  const modsRoutePath = path.resolve(currentDir, "../app/api/server/mods/route.ts");

  const modsLibContent = await fsp.readFile(modsLibPath, "utf8");
  const modsRouteContent = await fsp.readFile(modsRoutePath, "utf8");

  const forbiddenTerms = [
    "stopServer",
    "restartServer",
    "startServer",
    "recreateWithEnv",
    "dockerode",
    "@/lib/docker",
    "../lib/docker",
  ];

  for (const term of forbiddenTerms) {
    assert.ok(
      !modsLibContent.includes(term),
      `lib/mods.ts should not reference "${term}"`
    );
    assert.ok(
      !modsRouteContent.includes(term),
      `app/api/server/mods/route.ts should not reference "${term}"`
    );
  }
});
