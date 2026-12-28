// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// What to do today, and when a piece comes back.
import { describe, expect, test } from "vitest";
import { dueOn, keptAfter, type Piece, planOf, sinceText } from "../src/lib/practice/plan.ts";

const song = (key: string, more: Partial<Piece> = {}): Piece => ({ key, warms: false, level: 1, ...more });
const played = (day: number, step = 0, points = 80) => ({ day, step, points, best: points });

describe("a piece that was played", () => {
  // TRLC-LINKS: REQ-SND-653
  function comesBackLaterEachTime(): void {
    let kept = keptAfter(undefined, 80, 100);
    const pauses = [1, 2, 3, 4, 5, 6].map(() => {
      const pause = dueOn(kept) - kept.day;
      kept = keptAfter(kept, 80, dueOn(kept));
      return pause;
    });
    expect(pauses).toEqual([1, 3, 7, 16, 35, 35]);
  }
  test("comes back after 1, 3, 7, 16 and 35 days while it goes well", comesBackLaterEachTime);
  // TRLC-LINKS: REQ-SND-653
  function comesBackTomorrowAfterABadDay(): void {
    const kept = keptAfter(played(100, 3, 95), 69, 116);
    expect([dueOn(kept), kept.points, kept.best]).toEqual([117, 69, 95]);
    expect(keptAfter(played(100, 3), 70, 116).step).toBe(4);
  }
  test("comes back the next day after it went badly, and its best is kept", comesBackTomorrowAfterABadDay);
  // TRLC-LINKS: REQ-SND-653
  function twiceOnOneDayIsOneDay(): void {
    expect(keptAfter(played(100, 1), 90, 100)).toEqual({ day: 100, step: 1, points: 90, best: 90 });
  }
  test("does not wait longer because it was played twice on a day", twiceOnOneDayIsOneDay);
});
describe("the plan of a day", () => {
  // TRLC-LINKS: REQ-SND-653
  function warmsUpRepeatsAndBringsSomethingNew(): void {
    const plan = planOf(
      [
        ...[song("hard", { level: 4 }), song("easy"), song("recent", { kept: played(99, 1) })],
        ...[song("old", { kept: played(90) }), song("older", { kept: played(80, 1, 55) })],
        ...[song("oldest", { kept: played(50, 4) }), song("warm", { warms: true, kept: played(99) })],
        song("cold", { warms: true, kept: played(98) }),
      ],
      100,
    );
    expect(plan.map((t) => [t.key, t.why])).toEqual([
      ["cold", "To warm up"],
      ["older", "Last played 20 days ago, 55 points"],
      ["oldest", "Last played 50 days ago, 80 points"],
      ["easy", "New for you"],
    ]);
    expect(plan.map((t) => t.minutes)).toEqual([3, 4, 4, 4]);
  }
  test(
    "is one exercise, the two that are due the longest and the easiest new one",
    warmsUpRepeatsAndBringsSomethingNew,
  );
  // TRLC-LINKS: REQ-SND-653
  function asksForNothingTwice(): void {
    expect(
      planOf([song("done", { kept: played(100) }), song("warm", { warms: true, kept: played(100) })], 100),
    ).toEqual([]);
    expect(planOf([], 100)).toEqual([]);
  }
  test("does not ask again for what was played today", asksForNothingTwice);
  // TRLC-LINKS: REQ-SND-653
  function saysWhenInWords(): void {
    expect([0, 1, 2].map(sinceText)).toEqual(["today", "yesterday", "2 days ago"]);
  }
  test("says when a piece was played last", saysWhenInWords);
});
