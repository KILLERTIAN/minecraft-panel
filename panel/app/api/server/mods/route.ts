import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import { config } from "@/lib/config";
import { verifyToken, SESSION_COOKIE } from "@/lib/auth";
import { deleteModFile, ModDeleteError } from "@/lib/mods";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface ModInfo {
  filename: string;
  sizeBytes: number;
  enabled: boolean;
}

export async function GET() {
  const modsDir = path.join(config.mcDataPath, "mods");
  try {
    const files = await fs.readdir(modsDir);
    const mods: ModInfo[] = [];
    for (const f of files) {
      if (!f.endsWith(".jar") && !f.endsWith(".jar.disabled")) continue;
      const stat = await fs.stat(path.join(modsDir, f)).catch(() => null);
      mods.push({
        filename: f,
        sizeBytes: stat?.size ?? 0,
        enabled: f.endsWith(".jar"),
      });
    }
    mods.sort((a, b) => a.filename.localeCompare(b.filename));
    return NextResponse.json({ mods });
  } catch {
    return NextResponse.json({ mods: [] });
  }
}

export async function DELETE(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const ok = await verifyToken(token);
  if (!ok) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { filename } = body || {};
  const modsDir = path.join(config.mcDataPath, "mods");

  try {
    const result = await deleteModFile(modsDir, filename);
    return NextResponse.json({
      ok: true,
      deleted: result.deleted,
      restartRequired: true,
    });
  } catch (err: any) {
    if (err instanceof ModDeleteError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err?.message || "Failed to delete mod" },
      { status: 500 }
    );
  }
}
