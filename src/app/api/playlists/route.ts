import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { playlists } from "@/db/schema";
import { ensureSystemDefaults, generateId } from "@/lib/vault";
import { sanitizeFileName } from "@/lib/utils";
import { serializePlaylist } from "@/lib/media-serializers";

const createSchema = z.object({
  name: z.string().min(1).max(160),
  description: z.string().max(400).optional(),
  coverUrl: z.string().max(1000).nullable().optional(),
});

export async function POST(req: Request) {
  try {
    await ensureSystemDefaults();
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid playlist name" }, { status: 400 });
    }
    const [row] = await db
      .insert(playlists)
      .values({
        id: generateId("pl"),
        name: sanitizeFileName(parsed.data.name),
        description: parsed.data.description ?? "",
        coverUrl: parsed.data.coverUrl ?? null,
        isSmart: false,
        sortOrder: 50,
      })
      .returning();

    return NextResponse.json({ ok: true, playlist: serializePlaylist(row, [], []) }, { status: 201 });
  } catch (error) {
    console.error("POST /api/playlists error:", error);
    return NextResponse.json({ error: "Failed to create playlist" }, { status: 500 });
  }
}
