import fs from "node:fs";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { playbackState } from "@/db/schema";
import { eq } from "drizzle-orm";
import { COVERS_DIR, ensureSystemDefaults, resolveSafePath } from "@/lib/vault";
import { getExtension } from "@/lib/utils";

export async function POST(req: Request) {
  try {
    await ensureSystemDefaults();
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const target = (formData.get("target") as string | null) || "polar"; // polar | player | cover_only
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "No image provided" }, { status: 400 });
    }
    const buf = Buffer.from(await file.arrayBuffer());
    const rawExt = getExtension(file.name);
    const ext = ["png", "jpg", "jpeg", "webp", "gif", "avif"].includes(rawExt) ? rawExt : "jpg";
    const fileName = `bg_${target}_${Date.now()}.${ext}`;
    fs.writeFileSync(resolveSafePath(COVERS_DIR, fileName), buf);
    const url = `/api/covers/${fileName}`;

    if (target === "polar") {
      await db.update(playbackState).set({ polarBgUrl: url, updatedAt: new Date() }).where(eq(playbackState.id, "default"));
    } else if (target === "player") {
      await db.update(playbackState).set({ playerBgUrl: url, updatedAt: new Date() }).where(eq(playbackState.id, "default"));
    }

    return NextResponse.json({ ok: true, url });
  } catch (error) {
    console.error("POST /api/background error:", error);
    return NextResponse.json({ error: "Failed to upload background" }, { status: 500 });
  }
}
