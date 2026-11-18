import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildActiveWorkoutNotification,
  buildRestDoneNotification,
  computeEndedAtFromDurationSec,
  convertDraftBlocksUnit,
  detectAudioMimeType,
  formatClock,
  getLoggedDurationSec,
  groupSessionSetRowsIntoBlocks,
  REST_DONE_VIBRATION_PATTERN,
  triggerRestVibration,
  type DraftExerciseBlock,
} from "../src/lib/active-workout";
import {
  isScheduledAlarmActiveAtCompletion,
  preloadRestDoneAudioBytes,
  resetRestDoneAudioCacheForTests,
} from "../src/lib/workout-alerts";
import { parseSelectOptionLabel } from "../src/components/ui/primitives";

describe("formatClock", () => {
  it("formats seconds under an hour as MM:SS", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(5)).toBe("00:05");
    expect(formatClock(90)).toBe("01:30");
    expect(formatClock(3599)).toBe("59:59");
  });

  it("formats durations of an hour or more as H:MM:SS", () => {
    expect(formatClock(3600)).toBe("1:00:00");
    expect(formatClock(3665)).toBe("1:01:05");
    expect(formatClock(7322)).toBe("2:02:02");
  });

  it("clamps invalid, negative, or non-finite seconds safely to 00:00", () => {
    expect(formatClock(-5)).toBe("00:00");
    expect(formatClock(Number.NaN)).toBe("00:00");
    expect(formatClock(Number.POSITIVE_INFINITY)).toBe("00:00");
  });
});

describe("workout notification builders", () => {
  it("formats ongoing workout notification with duration and rest countdown", () => {
    expect(
      buildActiveWorkoutNotification({
        workoutName: "Push Day",
        elapsedSec: 754,
        restRemainingSec: 75,
        restRunning: true,
      })
    ).toEqual({
      title: "Push Day",
      body: "Duration: 12:34 | Rest: 01:15",
    });

    expect(
      buildActiveWorkoutNotification({
        workoutName: "",
        elapsedSec: 120,
        restRemainingSec: 30,
        restRunning: false,
      })
    ).toEqual({
      title: "Active Workout",
      body: "Duration: 02:00 | Rest: 00:30 (Paused)",
    });

    expect(
      buildActiveWorkoutNotification({
        workoutName: "Leg Day",
        elapsedSec: 300,
        restRemainingSec: 0,
        restRunning: false,
      })
    ).toEqual({
      title: "Leg Day",
      body: "Duration: 05:00 | Rest: Ready",
    });
  });

  it("formats rest finished notification with workout duration and rest timer duration", () => {
    expect(
      buildRestDoneNotification({
        workoutActive: true,
        workoutName: "Upper Strength",
        elapsedSec: 862,
        restDurationSec: 90,
      })
    ).toEqual({
      title: "Rest finished (Upper Strength)",
      body: "Duration: 14:22 | Rest: 01:30 done. Time for your next set.",
    });

    expect(
      buildRestDoneNotification({
        workoutActive: false,
        workoutName: "Workout Session",
        elapsedSec: 0,
        restDurationSec: 60,
      })
    ).toEqual({
      title: "Rest finished",
      body: "Rest: 01:00 done. Time for your next set.",
    });
  });
});

describe("edited session duration helpers", () => {
  it("computes logged duration in seconds and safely handles missing or inverted bounds", () => {
    expect(
      getLoggedDurationSec(
        "2026-11-15T10:00:00.000Z",
        "2026-11-15T10:45:23.000Z"
      )
    ).toBe(2723);
    expect(getLoggedDurationSec("2026-11-15T10:00:00.000Z", null)).toBe(0);
    expect(getLoggedDurationSec("2026-11-15T10:00:00.000Z", undefined)).toBe(0);
    expect(
      getLoggedDurationSec(
        "2026-11-15T10:30:00.000Z",
        "2026-11-15T10:00:00.000Z"
      )
    ).toBe(0);
    expect(getLoggedDurationSec("not-a-date", "2026-11-15T10:00:00.000Z")).toBe(
      0
    );
  });

  it("shifts startedAt forward by edited duration seconds and clamps negative durations", () => {
    expect(
      computeEndedAtFromDurationSec("2026-11-15T10:00:00.000Z", 45 * 60)
    ).toBe("2026-11-15T10:45:00.000Z");
    expect(
      computeEndedAtFromDurationSec("2026-11-15T10:00:00.000Z", -120)
    ).toBe("2026-11-15T10:00:00.000Z");

    const fallbackIso = computeEndedAtFromDurationSec("invalid", 600);
    expect(Number.isFinite(Date.parse(fallbackIso))).toBe(true);
  });
});

describe("convertDraftBlocksUnit", () => {
  it("converts weight and distance inputs cleanly and keeps empty fields untouched", () => {
    const blocks: DraftExerciseBlock[] = [
      {
        exercise_id: "bench",
        rest_sec: 90,
        sets: [
          {
            id: "s1",
            exercise_id: "bench",
            set_number: 1,
            original_weight_kg: 45.359237,
            original_weight_display: "45.4",
            weight_input: "45.4",
            reps_input: "8",
            duration_input: "",
            original_distance_km: null,
            original_distance_display: "",
            distance_input: "",
            completed: false,
            rest_sec: 90,
          },
          {
            id: "s2",
            exercise_id: "bench",
            set_number: 2,
            original_weight_kg: null,
            original_weight_display: "",
            weight_input: "60",
            reps_input: "10",
            duration_input: "",
            original_distance_km: 5,
            original_distance_display: "5",
            distance_input: "5",
            completed: true,
            rest_sec: 90,
          },
          {
            id: "s3",
            exercise_id: "bench",
            set_number: 3,
            original_weight_kg: null,
            original_weight_display: "",
            weight_input: "",
            reps_input: "",
            duration_input: "",
            original_distance_km: null,
            original_distance_display: "",
            distance_input: "",
            completed: false,
            rest_sec: 90,
          },
        ],
      },
    ];

    expect(convertDraftBlocksUnit(blocks, "kg", "kg")).toBe(blocks);

    const toLbs = convertDraftBlocksUnit(blocks, "kg", "lbs");
    expect(toLbs[0].sets[0].weight_input).toBe("100");
    expect(toLbs[0].sets[0].original_weight_kg).toBe(45.359237);
    expect(toLbs[0].sets[1].weight_input).toBe("132.3");
    expect(toLbs[0].sets[1].distance_input).toBe("3.1");
    expect(toLbs[0].sets[2].weight_input).toBe("");
    expect(toLbs[0].sets[2].distance_input).toBe("");

    const backToKg = convertDraftBlocksUnit(toLbs, "lbs", "kg");
    expect(backToKg[0].sets[0].weight_input).toBe("45.4");
    expect(backToKg[0].sets[1].weight_input).toBe("60");
    expect(backToKg[0].sets[1].distance_input).toBe("5");
  });
});

describe("rest timer audio and vibration helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetRestDoneAudioCacheForTests();
  });

  it("shares in-flight audio preload across Strict Mode remounts and retries after failure", async () => {
    const sampleBytes = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]).buffer;
    const failThenSucceed = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            setTimeout(
              () =>
                resolve({
                  ok: true,
                  arrayBuffer: async () => sampleBytes,
                }),
              10
            );
          })
      );

    // Failed preload does not poison cache
    expect(await preloadRestDoneAudioBytes(failThenSucceed as unknown as typeof fetch)).toBeNull();

    // Concurrent calls (e.g. Strict Mode double-mount) deduplicate and both resolve with audio bytes
    const [mount1, mount2] = await Promise.all([
      preloadRestDoneAudioBytes(failThenSucceed as unknown as typeof fetch),
      preloadRestDoneAudioBytes(failThenSucceed as unknown as typeof fetch),
    ]);
    expect(mount1).toBe(sampleBytes);
    expect(mount2).toBe(sampleBytes);
    expect(failThenSucceed).toHaveBeenCalledTimes(2);

    // Subsequent remount returns cached bytes with zero network fetches
    const cached = await preloadRestDoneAudioBytes(failThenSucceed as unknown as typeof fetch);
    expect(cached).toBe(sampleBytes);
    expect(failThenSucceed).toHaveBeenCalledTimes(2);
  });

  it("detects Web Audio drift vs active scheduled alarm at rest completion", () => {
    expect(
      isScheduledAlarmActiveAtCompletion({
        hasScheduledCustomBuffer: true,
        scheduledEndsAt: 100000,
        finishedEndsAt: 100000,
        scheduledStartCtxTime: 92,
        ctxState: "running",
        ctxCurrentTime: 91.9,
        bufferDurationSec: 4.85,
      })
    ).toBe(true);

    // AudioContext stalled during device sleep -> trigger immediate playback instead
    expect(
      isScheduledAlarmActiveAtCompletion({
        hasScheduledCustomBuffer: true,
        scheduledEndsAt: 100000,
        finishedEndsAt: 100000,
        scheduledStartCtxTime: 92,
        ctxState: "running",
        ctxCurrentTime: 65,
        bufferDurationSec: 4.85,
      })
    ).toBe(false);

    // Suspended AudioContext or changed endsAt must not skip playback
    expect(
      isScheduledAlarmActiveAtCompletion({
        hasScheduledCustomBuffer: true,
        scheduledEndsAt: 100000,
        finishedEndsAt: 100000,
        scheduledStartCtxTime: 92,
        ctxState: "suspended",
        ctxCurrentTime: 92,
      })
    ).toBe(false);
    expect(
      isScheduledAlarmActiveAtCompletion({
        hasScheduledCustomBuffer: true,
        scheduledEndsAt: 115000,
        finishedEndsAt: 100000,
        scheduledStartCtxTime: 92,
        ctxState: "running",
        ctxCurrentTime: 92,
      })
    ).toBe(false);
  });

  it("detects audio container MIME types from header bytes", () => {
    // MP4/DASH container (`ftypdash`, matching public/sounds/rest-done.mp3)
    const mp4Bytes = new Uint8Array([
      0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x64, 0x61, 0x73, 0x68,
    ]);
    expect(detectAudioMimeType(mp4Bytes)).toBe("audio/mp4");

    // RIFF WAVE header
    const wavBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00]);
    expect(detectAudioMimeType(wavBytes)).toBe("audio/wav");

    // Ogg container header
    const oggBytes = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0x00, 0x02]);
    expect(detectAudioMimeType(oggBytes)).toBe("audio/ogg");

    // Raw MP3 / ID3 defaults to audio/mpeg
    const mp3Bytes = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00, 0x00]);
    expect(detectAudioMimeType(mp3Bytes)).toBe("audio/mpeg");
  });

  it("triggers device vibration safely with REST_DONE_VIBRATION_PATTERN", () => {
    expect(triggerRestVibration()).toBe(false);

    const vibrateMock = vi.fn(() => true);
    vi.stubGlobal("navigator", { vibrate: vibrateMock });

    expect(triggerRestVibration()).toBe(true);
    expect(vibrateMock).toHaveBeenCalledWith(REST_DONE_VIBRATION_PATTERN);

    expect(triggerRestVibration(25)).toBe(true);
    expect(vibrateMock).toHaveBeenCalledWith(25);

    const throwingVibrate = vi.fn(() => {
      throw new Error("Blocked");
    });
    vi.stubGlobal("navigator", { vibrate: throwingVibrate });
    expect(triggerRestVibration()).toBe(false);
  });
});

describe("parseSelectOptionLabel", () => {
  it("uses explicit data-subtitle when provided", () => {
    expect(
      parseSelectOptionLabel(
        "Barbell Bench Press",
        "ex-1",
        "Chest (Barbell)"
      )
    ).toEqual({
      title: "Barbell Bench Press",
      subtitle: "Chest (Barbell)",
    });
  });

  it("splits trailing parenthetical metadata into title and subtitle", () => {
    expect(parseSelectOptionLabel("Barbell Bench Press (Chest)", "ex-1")).toEqual({
      title: "Barbell Bench Press",
      subtitle: "Chest",
    });
    expect(parseSelectOptionLabel("Asia/Jakarta (UTC+07:00)", "Asia/Jakarta")).toEqual({
      title: "Asia/Jakarta",
      subtitle: "UTC+07:00",
    });
    expect(parseSelectOptionLabel("UTC+7 (Asia/Jakarta)", "Asia/Jakarta")).toEqual({
      title: "UTC+7",
      subtitle: "Asia/Jakarta",
    });
  });

  it("maps single-line meal slot and muscle group options to helpful subtitles", () => {
    expect(parseSelectOptionLabel("Breakfast", "breakfast")).toEqual({
      title: "Breakfast",
      subtitle: "Morning meal slot",
    });
    expect(parseSelectOptionLabel("All Muscle Groups", "All")).toEqual({
      title: "All Muscle Groups",
      subtitle: "Show every movement",
    });
    expect(parseSelectOptionLabel("Cardio", "Cardio")).toEqual({
      title: "Cardio",
      subtitle: "Endurance & conditioning",
    });
  });
});

describe("groupSessionSetRowsIntoBlocks", () => {
  it("keeps repeated blocks of the same exercise separate when reopening a logged session", () => {
    const baseRow = {
      original_weight_kg: 60,
      original_weight_display: "60",
      weight_input: "60",
      reps_input: "8",
      duration_input: "",
      original_distance_km: null,
      original_distance_display: "",
      distance_input: "",
      completed: true,
      rest_sec: 90,
    };

    // Sets arrive sorted by set_number from Postgres/store-history
    const blocks = groupSessionSetRowsIntoBlocks(
      [
        { ...baseRow, id: "b1-1", exercise_id: "bench", set_number: 1, created_at: "2026-11-18T10:00:00Z" },
        { ...baseRow, id: "s-1", exercise_id: "squat", set_number: 1, created_at: "2026-11-18T10:15:00Z" },
        { ...baseRow, id: "b2-1", exercise_id: "bench", set_number: 1, created_at: "2026-11-18T10:30:00Z" },
        { ...baseRow, id: "b1-2", exercise_id: "bench", set_number: 2, created_at: "2026-11-18T10:01:00Z" },
        { ...baseRow, id: "b2-2", exercise_id: "bench", set_number: 2, created_at: "2026-11-18T10:31:00Z" },
      ],
      90
    );

    expect(blocks).toHaveLength(3);
    expect(blocks[0].exercise_id).toBe("bench");
    expect(blocks[0].sets.map((s) => s.id)).toEqual(["b1-1", "b1-2"]);
    expect(blocks[1].exercise_id).toBe("bench");
    expect(blocks[1].sets.map((s) => s.id)).toEqual(["b2-1", "b2-2"]);
    expect(blocks[2].exercise_id).toBe("squat");
    expect(blocks[2].sets.map((s) => s.id)).toEqual(["s-1"]);
  });
});
