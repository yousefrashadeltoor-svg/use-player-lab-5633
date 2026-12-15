import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { playbackState } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ensureSystemDefaults } from "@/lib/vault";
import { serializePlaybackState } from "@/lib/media-serializers";

const patchSchema = z.object({
  activeMediaId: z.string().max(100).nullable().optional(),
  activeVideoId: z.string().max(100).nullable().optional(),
  activeDocId: z.string().max(100).nullable().optional(),
  queueIds: z.array(z.string().max(100)).max(2000).optional(),
  currentPositionSec: z.number().nonnegative().optional(),
  isPlaying: z.boolean().optional(),
  volume: z.number().min(0).max(1).optional(),
  isMuted: z.boolean().optional(),
  volumeBoost: z.number().int().min(100).max(200).optional(),
  playbackRate: z.number().min(0.25).max(3).optional(),
  repeatMode: z.enum(["off", "all", "one", "ab"]).optional(),
  abStartSec: z.number().nonnegative().nullable().optional(),
  abEndSec: z.number().nonnegative().nullable().optional(),
  shuffle: z.boolean().optional(),
  sleepTimerEndsAt: z.number().nullable().optional(),
  sleepTimerMode: z.enum(["none", "duration", "end_of_track"]).optional(),
  sleepTimerDurationMin: z.number().int().min(0).max(1440).optional(),
  crossfadeSec: z.number().int().min(0).max(15).optional(),
  eqEnabled: z.boolean().optional(),
  eqPreset: z.string().max(40).optional(),
  eqBands: z.array(z.number().min(-15).max(15)).length(10).optional(),
  bassBoost: z.number().int().min(0).max(100).optional(),
  trebleBoost: z.number().int().min(0).max(100).optional(),
  reverbLevel: z.number().int().min(0).max(100).optional(),
  virtualizer: z.number().int().min(0).max(100).optional(),
  balance: z.number().min(-1).max(1).optional(),
  edgeLighting: z.boolean().optional(),
  brightness: z.number().int().min(20).max(180).optional(),
  videoAspect: z.enum(["fit", "fill", "stretch", "16:9", "4:3", "21:9"]).optional(),
  videoRotation: z.number().int().optional(),
  videoMirror: z.boolean().optional(),
  subtitleSize: z.number().int().min(10).max(48).optional(),
  subtitleOffset: z.number().min(-30).max(30).optional(),
  activeTab: z.string().max(40).optional(),
  openWindows: z.array(z.unknown()).max(10).optional(),
  playerBgUrl: z.string().max(1000).optional(),
  polarBgUrl: z.string().max(1000).optional(),
  userName: z.string().min(1).max(80).optional(),
  language: z.enum(["ar", "en"]).optional(),
  gesturesEnabled: z.boolean().optional(),
});

export async function GET() {
  await ensureSystemDefaults();
  const rows = await db.select().from(playbackState).where(eq(playbackState.id, "default")).limit(1);
  return NextResponse.json({ state: rows[0] ? serializePlaybackState(rows[0]) : null });
}

export async function PATCH(req: Request) {
  try {
    await ensureSystemDefaults();
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid playback state", details: parsed.error.flatten() }, { status: 400 });
    }
    const d = parsed.data;
    const updates: Partial<typeof playbackState.$inferInsert> = { updatedAt: new Date() };

    if (d.activeMediaId !== undefined) updates.activeMediaId = d.activeMediaId;
    if (d.activeVideoId !== undefined) updates.activeVideoId = d.activeVideoId;
    if (d.activeDocId !== undefined) updates.activeDocId = d.activeDocId;
    if (d.queueIds !== undefined) updates.queueIdsJson = JSON.stringify(d.queueIds);
    if (d.currentPositionSec !== undefined) updates.currentPositionSec = d.currentPositionSec;
    if (d.isPlaying !== undefined) updates.isPlaying = d.isPlaying;
    if (d.volume !== undefined) updates.volume = d.volume;
    if (d.isMuted !== undefined) updates.isMuted = d.isMuted;
    if (d.volumeBoost !== undefined) updates.volumeBoost = d.volumeBoost;
    if (d.playbackRate !== undefined) updates.playbackRate = d.playbackRate;
    if (d.repeatMode !== undefined) updates.repeatMode = d.repeatMode;
    if (d.abStartSec !== undefined) updates.abStartSec = d.abStartSec;
    if (d.abEndSec !== undefined) updates.abEndSec = d.abEndSec;
    if (d.shuffle !== undefined) updates.shuffle = d.shuffle;
    if (d.sleepTimerEndsAt !== undefined) updates.sleepTimerEndsAt = d.sleepTimerEndsAt;
    if (d.sleepTimerMode !== undefined) updates.sleepTimerMode = d.sleepTimerMode;
    if (d.sleepTimerDurationMin !== undefined) updates.sleepTimerDurationMin = d.sleepTimerDurationMin;
    if (d.crossfadeSec !== undefined) updates.crossfadeSec = d.crossfadeSec;
    if (d.eqEnabled !== undefined) updates.eqEnabled = d.eqEnabled;
    if (d.eqPreset !== undefined) updates.eqPreset = d.eqPreset;
    if (d.eqBands !== undefined) updates.eqBandsJson = JSON.stringify(d.eqBands);
    if (d.bassBoost !== undefined) updates.bassBoost = d.bassBoost;
    if (d.trebleBoost !== undefined) updates.trebleBoost = d.trebleBoost;
    if (d.reverbLevel !== undefined) updates.reverbLevel = d.reverbLevel;
    if (d.virtualizer !== undefined) updates.virtualizer = d.virtualizer;
    if (d.balance !== undefined) updates.balance = d.balance;
    if (d.edgeLighting !== undefined) updates.edgeLighting = d.edgeLighting;
    if (d.brightness !== undefined) updates.brightness = d.brightness;
    if (d.videoAspect !== undefined) updates.videoAspect = d.videoAspect;
    if (d.videoRotation !== undefined) updates.videoRotation = d.videoRotation % 360;
    if (d.videoMirror !== undefined) updates.videoMirror = d.videoMirror;
    if (d.subtitleSize !== undefined) updates.subtitleSize = d.subtitleSize;
    if (d.subtitleOffset !== undefined) updates.subtitleOffset = d.subtitleOffset;
    if (d.activeTab !== undefined) updates.activeTab = d.activeTab;
    if (d.openWindows !== undefined) updates.openWindowsJson = JSON.stringify(d.openWindows);
    if (d.playerBgUrl !== undefined) updates.playerBgUrl = d.playerBgUrl;
    if (d.polarBgUrl !== undefined) updates.polarBgUrl = d.polarBgUrl;
    if (d.userName !== undefined) updates.userName = d.userName.trim();
    if (d.language !== undefined) updates.language = d.language;
    if (d.gesturesEnabled !== undefined) updates.gesturesEnabled = d.gesturesEnabled;

    const [updated] = await db
      .update(playbackState)
      .set(updates)
      .where(eq(playbackState.id, "default"))
      .returning();

    return NextResponse.json({ ok: true, state: serializePlaybackState(updated) });
  } catch (error) {
    console.error("PATCH /api/playback-state error:", error);
    return NextResponse.json({ error: "Failed to save state" }, { status: 500 });
  }
}
