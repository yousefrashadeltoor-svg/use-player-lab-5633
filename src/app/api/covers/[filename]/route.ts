import fs from "node:fs";
import { NextResponse } from "next/server";
import { COVERS_DIR, resolveSafePath } from "@/lib/vault";
import { getExtension } from "@/lib/utils";

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
};

export async function GET(_req: Request, context: { params: Promise<{ filename: string }> }) {
  try {
    const { filename } = await context.params;
    const filePath = resolveSafePath(COVERS_DIR, filename);
    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: "Cover not found" }, { status: 404 });
    }
    const buf = fs.readFileSync(filePath);
    const ext = getExtension(filename);
    return new Response(buf, {
      status: 200,
      headers: {
        "Content-Type": MIME[ext] || "image/jpeg",
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch {
    return NextResponse.json({ error: "Invalid cover path" }, { status: 400 });
  }
}
