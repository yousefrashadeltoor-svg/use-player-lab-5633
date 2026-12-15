import fs from "node:fs";
import { NextResponse } from "next/server";
import { resolveSafePath, SUBTITLES_DIR } from "@/lib/vault";

export async function GET(_req: Request, context: { params: Promise<{ filename: string }> }) {
  try {
    const { filename } = await context.params;
    const filePath = resolveSafePath(SUBTITLES_DIR, filename);
    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: "Subtitle not found" }, { status: 404 });
    }
    const text = fs.readFileSync(filePath, "utf8");
    return new Response(text, {
      status: 200,
      headers: {
        "Content-Type": "text/vtt; charset=utf-8",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "Invalid subtitle path" }, { status: 400 });
  }
}
