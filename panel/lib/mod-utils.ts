export const ALLOWED_MOD_EXTENSIONS = [".jar", ".jar.disabled"] as const;

/**
 * Derive a human-friendly display name from a mod filename.
 */
export function cleanModName(filename: string): string {
  const cleaned = filename
    .replace(/\.jar(\.disabled)?$/, "")
    .replace(/[-_](\d+\.)+\d+.*$/, "")
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
  return cleaned || filename;
}

/**
 * Check whether the user-typed confirmation matches the exact mod filename.
 */
export function matchesDeleteConfirmation(typedValue: string, exactFilename: string): boolean {
  return (
    typeof typedValue === "string" &&
    typeof exactFilename === "string" &&
    exactFilename.length > 0 &&
    typedValue === exactFilename
  );
}
