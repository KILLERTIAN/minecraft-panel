import { promises as fsp } from "fs";
import path from "path";

export const ALLOWED_MOD_EXTENSIONS = [".jar", ".jar.disabled"] as const;

export type ModDeleteErrorCode =
  | "INVALID_FILENAME"
  | "NOT_FOUND"
  | "IN_PROGRESS"
  | "SYMLINK_REJECTED"
  | "NOT_REGULAR_FILE"
  | "PERMISSION_DENIED"
  | "FILE_BUSY"
  | "FS_ERROR";

export class ModDeleteError extends Error {
  readonly code: ModDeleteErrorCode;
  readonly status: number;

  constructor(code: ModDeleteErrorCode, status: number, message: string) {
    super(message);
    this.name = "ModDeleteError";
    this.code = code;
    this.status = status;
  }
}

const inFlightDeletes = new Set<string>();

function hasAllowedExtension(filename: string): boolean {
  if (filename.endsWith(".jar.disabled")) {
    return filename.length > ".jar.disabled".length;
  }
  if (filename.endsWith(".jar")) {
    return filename.length > ".jar".length;
  }
  return false;
}

/**
 * Validate that a client-supplied mod filename is a bare filename with an
 * allowed mod extension (.jar or .jar.disabled) and no traversal segments.
 */
export function validateModFilename(filename: unknown): string {
  if (typeof filename !== "string") {
    throw new ModDeleteError("INVALID_FILENAME", 400, "Mod filename is required");
  }
  if (filename.length === 0 || filename.trim() !== filename) {
    throw new ModDeleteError("INVALID_FILENAME", 400, "Invalid mod filename");
  }
  if (/[\x00-\x1f\x7f]/.test(filename)) {
    throw new ModDeleteError("INVALID_FILENAME", 400, "Invalid characters in filename");
  }
  if (filename.includes("/") || filename.includes("\\") || filename.includes(":")) {
    throw new ModDeleteError("INVALID_FILENAME", 400, "Path separators are not allowed");
  }
  if (filename === "." || filename === ".." || filename.includes("..")) {
    throw new ModDeleteError("INVALID_FILENAME", 400, "Path traversal is not allowed");
  }
  if (path.isAbsolute(filename) || path.basename(filename) !== filename) {
    throw new ModDeleteError("INVALID_FILENAME", 400, "Filename must not contain directory paths");
  }
  if (!hasAllowedExtension(filename)) {
    throw new ModDeleteError(
      "INVALID_FILENAME",
      400,
      "Only .jar and .jar.disabled mod files can be deleted"
    );
  }
  return filename;
}

function mapFsError(err: any, notFoundMessage: string): ModDeleteError {
  const code = err?.code;
  if (code === "ENOENT") {
    return new ModDeleteError("NOT_FOUND", 404, notFoundMessage);
  }
  if (code === "EACCES" || code === "EPERM") {
    return new ModDeleteError("PERMISSION_DENIED", 403, "Permission denied while deleting mod file");
  }
  if (code === "EBUSY") {
    return new ModDeleteError(
      "FILE_BUSY",
      409,
      "Mod file is currently locked by another process"
    );
  }
  return new ModDeleteError("FS_ERROR", 500, "Filesystem error while deleting mod file");
}

export interface DeleteModResult {
  ok: true;
  deleted: string;
}

/**
 * Safely delete a single mod file (.jar or .jar.disabled) directly inside modsDir.
 * Never interacts with Docker or restarts the Minecraft server.
 */
export async function deleteModFile(modsDir: string, filename: unknown): Promise<DeleteModResult> {
  const validName = validateModFilename(filename);
  const lockKey = path.resolve(modsDir, validName);

  if (inFlightDeletes.has(lockKey)) {
    throw new ModDeleteError("IN_PROGRESS", 409, "Deletion already in progress for this mod");
  }
  inFlightDeletes.add(lockKey);

  try {
    let canonicalModsDir: string;
    try {
      canonicalModsDir = await fsp.realpath(modsDir);
    } catch (err: any) {
      throw mapFsError(err, "Mods directory not found");
    }

    let dirStat;
    try {
      dirStat = await fsp.stat(canonicalModsDir);
    } catch (err: any) {
      throw mapFsError(err, "Mods directory not found");
    }
    if (!dirStat.isDirectory()) {
      throw new ModDeleteError("NOT_FOUND", 404, "Mods directory not found");
    }

    let entries;
    try {
      entries = await fsp.readdir(canonicalModsDir, { withFileTypes: true });
    } catch (err: any) {
      throw mapFsError(err, "Mods directory not found");
    }

    const entry = entries.find((e: any) => e.name === validName);
    if (!entry) {
      throw new ModDeleteError("NOT_FOUND", 404, "Mod file not found");
    }
    if (entry.isSymbolicLink()) {
      throw new ModDeleteError("SYMLINK_REJECTED", 400, "Refusing to delete symbolic link");
    }
    if (!entry.isFile()) {
      throw new ModDeleteError("NOT_REGULAR_FILE", 400, "Target is not a regular file");
    }

    const candidatePath = path.join(canonicalModsDir, entry.name);
    let targetStat;
    try {
      targetStat = await fsp.lstat(candidatePath);
    } catch (err: any) {
      throw mapFsError(err, "Mod file not found");
    }
    if (targetStat.isSymbolicLink()) {
      throw new ModDeleteError("SYMLINK_REJECTED", 400, "Refusing to delete symbolic link");
    }
    if (!targetStat.isFile()) {
      throw new ModDeleteError("NOT_REGULAR_FILE", 400, "Target is not a regular file");
    }

    let resolvedTarget: string;
    try {
      resolvedTarget = await fsp.realpath(candidatePath);
    } catch (err: any) {
      throw mapFsError(err, "Mod file not found");
    }

    if (
      path.dirname(resolvedTarget) !== canonicalModsDir ||
      !resolvedTarget.startsWith(canonicalModsDir + path.sep)
    ) {
      throw new ModDeleteError("INVALID_FILENAME", 400, "Resolved path escapes mods directory");
    }

    try {
      await fsp.unlink(resolvedTarget);
    } catch (err: any) {
      throw mapFsError(err, "Mod file not found");
    }

    return { ok: true, deleted: entry.name };
  } finally {
    inFlightDeletes.delete(lockKey);
  }
}
