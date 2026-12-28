// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
import { describe, expect, test } from "vitest";
import {
  countOf,
  fits,
  type Pattern,
  type PatternFile,
  placeOf,
  readPattern,
  strummed,
} from "../src/lib/practice/pattern.ts";
import {
  accentOf,
  adviseOn,
  doubtsOf,
  dueFrom,
  type HeardStroke,
  habit,
  matched,
  type PatternAdvice,
  type Rounds,
  silentIn,
  wayHint,
  wayOver,
  without,
} from "../src/lib/practice/rounds.ts";
import type { Part } from "../src/lib/practice/song.ts";
import { wayOf } from "../src/lib/practice/strummark.ts";
import patterns from "../src/songs/patterns.json";
import { ENTRIES } from "../src/state/practice.ts";

const ALL = (patterns as PatternFile[]).map(readPattern);
const named = (id: string): Pattern => ALL.find((p) => p.id === id)!;
const CAMPFIRE = named("campfire"); // D-DU-UDU
const BACKBEAT = named("backbeat"); // D-dUD-dU, accents on the damped strokes
const partOf = (id: string, which: string): Part =>
  ENTRIES.find((e) => e.id === id)!.song.parts.find((p) => p.id === which)!;

describe("strumming patterns", () => {
  // TRLC-LINKS: REQ-SND-915
  function everyPatternFillsItsBar(): void {
    expect(ALL).toHaveLength(10);
    for (const p of ALL) {
      expect(p.strokes).toHaveLength(p.beats * p.steps);
      expect(p.slow).toBeLessThan(p.tempo);
      // The hand swings: down on the beat and up between, but for the pattern whose point is that it does not.
      const against = p.strokes.filter((s, i) => s && p.steps > 1 && (s.way === "down") !== (i % 2 === 0));
      expect(against.length, p.name).toBe(p.id === "rock" ? 4 : 0);
    }
  }
  test("every pattern fills its bar, and the hand swings", everyPatternFillsItsBar);
  // TRLC-LINKS: REQ-SND-915
  function aBrokenPatternIsRefused(): void {
    const file = (patterns as PatternFile[])[0];
    expect(() => readPattern({ ...file, strokes: "D-D" })).toThrow('"All down" does not have a letter for each step.');
    expect(() => readPattern({ ...file, strokes: "D-D-D-DX" })).toThrow(
      '"All down" has a letter that is no stroke: X.',
    );
  }
  test("a pattern with a wrong letter or length is refused", aBrokenPatternIsRefused);
  // TRLC-LINKS: REQ-SND-915
  function counting(): void {
    const said = (p: Pattern) => p.strokes.map((_, i) => countOf(p, i)).join(" ");
    expect(said(CAMPFIRE)).toBe("1 and 2 and 3 and 4 and");
    expect(said(named("waltz"))).toBe("1 and 2 and 3 and");
    expect(said(named("sixteenths"))).toBe("1 e and a 2 e and a 3 e and a 4 e and a");
    expect([placeOf(CAMPFIRE, 4), placeOf(CAMPFIRE, 5)]).toEqual(["3", 'the "and" of 3']);
  }
  test("each step has the word that is counted", counting);
});

describe("a song with a pattern", () => {
  const CHORDS = partOf("change-g-c-d", "chords");
  // TRLC-LINKS: REQ-SND-916
  function eachStrokeHasTheChordOfItsMoment(): void {
    const { song } = ENTRIES.find((e) => e.id === "change-g-c-d")!;
    const { dues } = strummed(CHORDS, CAMPFIRE, song.bars);
    expect(dues.slice(0, 7).map((d) => [d.at, d.length, d.stroke!.way])).toEqual([
      ...[
        [0, 1, "down"],
        [1, 0.5, "down"],
        [1.5, 1, "up"],
      ],
      ...[
        [2.5, 0.5, "up"],
        [3, 0.5, "down"],
        [3.5, 0.5, "up"],
        [4, 1, "down"],
      ],
    ]);
    for (const d of dues) {
      const chord = CHORDS.dues.findLast((c) => c.at <= d.at)!;
      expect(d.notes).toEqual(chord.notes);
    }
    expect(dues.at(-1)!.at + dues.at(-1)!.length).toBe(song.bars * song.beats);
  }
  test("each stroke has the chord of its moment, and rings until the next", eachStrokeHasTheChordOfItsMoment);
  // TRLC-LINKS: REQ-SND-916
  function onlyChordsAndOnlyTheSameBeats(): void {
    expect(fits(CHORDS, 4, CAMPFIRE)).toBe(true);
    expect(fits(partOf("amazing-grace", "chords"), 3, CAMPFIRE)).toBe(false);
    expect(fits(partOf("amazing-grace", "chords"), 3, named("waltz"))).toBe(true);
    expect(fits(partOf("ode-to-joy", "tune"), 4, CAMPFIRE)).toBe(false);
    expect(fits(partOf("ode-to-joy", "keys"), 4, CAMPFIRE)).toBe(false);
  }
  test("only a guitar part with chords, and only with as many beats", onlyChordsAndOnlyTheSameBeats);
});

type Change = (h: HeardStroke, step: number, round: number) => HeardStroke | null;
const same: Change = (h) => h;
/** The strokes of some rounds played as written, 6 dB louder on the accents, but for what `change` does. */
// TRLC-LINKS: REQ-SND-917
function heard(p: Pattern, rounds: number, change = same): HeardStroke[] {
  return Array.from({ length: rounds }).flatMap((_, round) =>
    p.strokes.flatMap((s, step) => {
      if (!s) return [];
      const at = round * p.beats + step / p.steps + 0.03 * Math.sin(7 * step + round);
      const h = {
        at,
        way: s.muted ? null : s.way,
        muted: s.muted,
        sure: s.way === "down" ? 3 : -3,
        there: 5,
        level: s.accent ? -14 : -20,
      };
      const changed = change(h, step, round);
      return changed ? [changed] : [];
    }),
  );
}
const over = (p: Pattern, change: Change, rounds = 6): Rounds => matched(p, heard(p, rounds, change), rounds);
const told = (p: Pattern, change: Change, rounds = 6): PatternAdvice => adviseOn(p, over(p, change, rounds));
const at3and =
  (to: (h: HeardStroke) => HeardStroke | null, times = 6): Change =>
  (h, step, round) =>
    step === 5 && round < times ? to(h) : h;

describe("a pattern over several rounds", () => {
  // TRLC-LINKS: REQ-SND-917
  function asWritten(): void {
    for (const p of ALL) {
      const r = matched(p, heard(p, 4), 4);
      expect(new Set(r.marks.flat().filter((m) => m !== null))).toEqual(new Set(["right"]));
      expect(r.extras).toEqual([]);
      expect(adviseOn(p, r)).toMatchObject({
        cause: "clean",
        title: "All strokes are there",
        why: "4 rounds in a row.",
      });
    }
  }
  test("played as written each stroke is right, in all patterns", asWritten);
  // TRLC-LINKS: REQ-SND-917
  function theFaultOfMostRounds(): void {
    expect(
      told(
        CAMPFIRE,
        at3and(() => null, 5),
      ),
    ).toEqual({
      ...{ cause: "missing", step: 5, title: 'The up on the "and" of 3 is missing', why: "In 5 of 6 rounds." },
    });
    expect(
      told(
        CAMPFIRE,
        at3and((h) => ({ ...h, muted: true })),
      ),
    ).toMatchObject({
      ...{ cause: "damped", title: 'The stroke on the "and" of 3 should ring' },
    });
    expect(told(BACKBEAT, (h, step) => (step === 2 ? { ...h, muted: false } : h))).toMatchObject({
      ...{ cause: "not damped", title: "The stroke on 2 should be damped" },
    });
  }
  test("what is wrong in most rounds is said, with its place", theFaultOfMostRounds);
  // TRLC-LINKS: REQ-SND-917
  function onceIsADoubt(): void {
    const missingIn = (n: number) =>
      told(
        CAMPFIRE,
        at3and(() => null, n),
      );
    // One of seven who played it right gets such a remark, so nothing is claimed unasked.
    const title = "I heard nothing that keeps coming back wrong";
    const doubts = (n: number) =>
      doubtsOf(
        CAMPFIRE,
        over(
          CAMPFIRE,
          at3and(() => null, n),
        ),
      );
    for (const n of [1, 2, 4]) expect(missingIn(n)).toMatchObject({ cause: "clean", step: null, title });
    expect([1, 2, 4].map(doubts)).toEqual([
      ['In round 1 I did not hear the up on the "and" of 3.'],
      ['In rounds 1 and 2 I did not hear the up on the "and" of 3.'],
      ['In 4 of 6 rounds I did not hear the up on the "and" of 3.'],
    ]);
    // What may have been a stroke is a doubt too.
    const soft = at3and((h) => ({ ...h, there: 1.5 }), 1);
    expect(doubtsOf(CAMPFIRE, over(CAMPFIRE, soft))).toEqual([
      'In round 1 I was not sure about the up on the "and" of 3.',
    ]);
  }
  test("what came in fewer than three of four rounds is only told to a player who asks", onceIsADoubt);
  // TRLC-LINKS: REQ-SND-917
  function aSilentRound(): void {
    const quiet =
      (...rounds: number[]) =>
      (h: HeardStroke) =>
        rounds.includes(Math.floor(h.at / 4)) ? null : h;
    expect(silentIn(over(CAMPFIRE, quiet(1)))).toEqual([1]);
    expect(told(CAMPFIRE, quiet(1))).toMatchObject({ cause: "silent", title: "I heard nothing in round 2" });
    expect(told(CAMPFIRE, quiet(0), 1)).toMatchObject({ cause: "silent" });
    // With one stroke it was played, and that it stopped is not told by a guess at each of the others.
    const one = (h: HeardStroke, step: number) => (step ? quiet(1)(h) : h);
    expect(silentIn(over(CAMPFIRE, one))).toEqual([]);
  }
  test("a round in which nothing was heard is told as not played", aSilentRound);
  // TRLC-LINKS: REQ-SND-917
  function twoRoundsAreNotJudged(): void {
    const few = { cause: "too few", title: "I judge strokes only when a part is repeated" };
    expect(told(CAMPFIRE, (h) => h, 2)).toMatchObject(few);
    expect(
      told(
        CAMPFIRE,
        at3and(() => null),
        2,
      ),
    ).toMatchObject(few);
  }
  test("a part that is not repeated is not judged", twoRoundsAreNotJudged);
  // TRLC-LINKS: REQ-SND-917
  function threeOfFour(): void {
    expect([habit(2, 2), habit(2, 3), habit(3, 4), habit(3, 5), habit(6, 8)]).toEqual([
      false,
      false,
      true,
      false,
      true,
    ]);
  }
  test("a habit is three rounds at least, and three of four", threeOfFour);
  // TRLC-LINKS: REQ-SND-917
  function theWayOnlyWhenAsked(): void {
    const overs = (sure: number) =>
      matched(
        CAMPFIRE,
        heard(
          CAMPFIRE,
          6,
          at3and((h) => ({ ...h, sure })),
        ),
        6,
      );
    for (const sure of [3, 0, -3]) expect(adviseOn(CAMPFIRE, overs(sure)).cause).toBe("clean");
    expect([3, 0, -3].map((sure) => wayHint(CAMPFIRE, overs(sure), 5))).toEqual([
      'The stroke on the "and" of 3 may have sounded like a down stroke; the pattern has it up.',
      'The stroke on the "and" of 3: down or up could not be told.',
      'The stroke on the "and" of 3 sounded like an up stroke, as in the pattern.',
    ]);
    // Neither a place without a stroke nor a damped one has a way to tell.
    expect([wayHint(CAMPFIRE, overs(3), 4), wayHint(BACKBEAT, matched(BACKBEAT, heard(BACKBEAT, 6), 6), 2)]).toEqual([
      "",
      "",
    ]);
  }
  test("the way of a stroke is no advice, only a hint", theWayOnlyWhenAsked);
  // TRLC-LINKS: REQ-SND-917
  function severalRoundsTellTheWay(): void {
    const over = (...sures: number[]) => {
      const taken = sures.map((sure) => [{ at: 0, way: wayOf({ way: sure }), sure, muted: false, there: 5, level: 0 }]);
      return wayOver({ marks: [], taken, extras: [], twice: [], lost: 0, strings: [] }, 0);
    };
    expect([over(1.5, 1.5, 1.5), over(-1.1, -1.1, -1.1, -1.1)]).toEqual(["down", "up"]);
    // Two rounds are not enough, nor three that say too little together, as those of very fast strums do.
    expect([over(9, 9), over(1.3, 1.3, 1.3), over(-1, -1, -1)]).toEqual([null, null, null]);
    // One round in doubt does not spoil the others, and one counts for 6 at most.
    expect([over(3, 3, -0.1), over(20, -4.5, -6)]).toEqual(["down", "up"]);
  }
  test("a way is told by the sum of three rounds or more", severalRoundsTellTheWay);
  // TRLC-LINKS: REQ-SND-917
  function theHandAtRest(): void {
    const step3 = (change: Partial<HeardStroke>) =>
      Array.from({ length: 6 }, (_, round): HeardStroke => ({ ...TOUCH, at: 4 * round + 2, ...change }));
    const TOUCH: HeardStroke = { at: 0, way: "down", sure: 3, muted: true, there: 5, level: -20 };
    const extras = (change: Partial<HeardStroke>) =>
      matched(CAMPFIRE, [...heard(CAMPFIRE, 6), ...step3(change)], 6).extras.length;
    const rings = { muted: false };
    expect([extras(rings), extras({}), extras({ ...rings, level: -30 }), extras({ ...rings, there: 1.5 })]).toEqual([
      6, 0, 0, 0,
    ]);
    // What may have been a stroke is not called missing.
    expect(
      told(
        CAMPFIRE,
        at3and((h) => ({ ...h, there: 1.5 })),
      ).cause,
    ).toBe("clean");
    // Nor does it stand for a stroke that is missing; but what may have been one is not called missing.
    const instead = (change: Partial<HeardStroke>) =>
      told(
        CAMPFIRE,
        at3and((h) => ({ ...h, ...change })),
      ).cause;
    expect([instead({ level: -34 }), instead({ there: 0.5, level: -28 })]).toEqual(["missing", "missing"]);
    expect([instead({ level: -30 }), instead({ there: 1.5 })]).toEqual(["clean", "clean"]);
    // A slow strum that is heard twice is one stroke.
    const twice = heard(CAMPFIRE, 6).flatMap((h) => [h, { ...h, at: h.at + 0.12 }]);
    expect(matched(CAMPFIRE, twice, 6).extras).toEqual([]);
    // A damped stroke is softer by itself.
    const soft = (h: HeardStroke, step: number) => (step === 2 ? { ...h, level: -34 } : h);
    expect(told(BACKBEAT, soft).cause).toBe("clean");
  }
  test("a hand that comes to rest on the strings is no stroke", theHandAtRest);
  // TRLC-LINKS: REQ-SND-923
  function asLoudAsAStroke(): void {
    const instead = (change: Partial<HeardStroke>) => at3and((h) => ({ ...h, ...change }));
    // The network is sure that there was none, but something was as loud as the strokes: no fault, only a doubt.
    for (const there of [0, 0.5, 1])
      for (const level of [-14, -20, -25]) {
        expect(told(CAMPFIRE, instead({ there, level })).cause).toBe("clean");
        expect(over(CAMPFIRE, instead({ there, level })).marks.map((row) => row[5])).toEqual(Array(6).fill("unsure"));
      }
    expect(told(CAMPFIRE, instead({ there: 0.5, level: -27 })).cause).toBe("missing");
    expect(
      told(
        CAMPFIRE,
        at3and(() => null),
      ).cause,
    ).toBe("missing");
  }
  test("a sound as loud as a stroke is never called a missing one", asLoudAsAStroke);
  // TRLC-LINKS: REQ-SND-922
  function whatWasNotDue(): void {
    const late = heard(CAMPFIRE, 4).filter((h) => h.at >= 1.9);
    const r = dueFrom(matched(CAMPFIRE, [...late, { ...late[0], at: 0.5 }], 4), 4);
    expect(r.marks[0].slice(0, 4)).toEqual([null, null, null, null]);
    expect([r.marks[0][5], r.marks[1][0], r.extras]).toEqual(["right", "right", []]);
  }
  test("nothing is missing or too much before the first chord", whatWasNotDue);
  // TRLC-LINKS: REQ-SND-917, REQ-SND-919
  function lostSoundIsNoMissingStroke(): void {
    const r = matched(
      CAMPFIRE,
      heard(
        CAMPFIRE,
        6,
        at3and(() => null, 4),
      ),
      6,
    );
    const at = [0, 1, 2, 3].map((round) => 4 * round + 2.5);
    expect(adviseOn(CAMPFIRE, without(r, CAMPFIRE, at))).toMatchObject({
      ...{ cause: "clean", title: "The strokes that arrived are right" },
    });
    // What was missing where the sound did arrive is still a doubt.
    expect(doubtsOf(CAMPFIRE, without(r, CAMPFIRE, at.slice(1)))).toContain(
      'In round 1 I did not hear the up on the "and" of 3.',
    );
  }
  test("where the sound was lost no stroke is missing", lostSoundIsNoMissingStroke);
  // TRLC-LINKS: REQ-SND-917
  function aStrokeTooMany(): void {
    const more = Array.from({ length: 6 }, (_, round): HeardStroke => ({ ...LOUDEST, at: 4 * round + 2 }));
    const r = matched(CAMPFIRE, [...heard(CAMPFIRE, 6), ...more], 6);
    expect(r.extras).toHaveLength(6);
    expect(adviseOn(CAMPFIRE, r)).toMatchObject({ cause: "extra", step: 4, title: "There is a stroke too many at 3" });
  }
  // TRLC-LINKS: REQ-SND-917
  function twoStrokesOnOneStep(): void {
    const rock = named("rock"); // a stroke on every step
    const seconds = (rounds: number, off: number, change: Partial<HeardStroke> = {}) =>
      Array.from({ length: rounds }, (_, i): HeardStroke => ({ ...LOUDEST, at: 4 * i + 1 + off, ...change }));
    const doubts = (more: HeardStroke[]) => {
      const r = matched(rock, [...heard(rock, 4), ...more], 4);
      expect(adviseOn(rock, r).cause).toBe("clean");
      return doubtsOf(rock, r);
    };
    expect(doubts([])).toEqual([]);
    expect(doubts(seconds(3, 0.22))).toEqual(["In 3 of 4 rounds I may have heard two strokes on 2."]);
    expect(doubts(seconds(4, 0.22, { muted: true }))).toEqual(["In 4 of 4 rounds I may have heard two strokes on 2."]);
    // Twice is chance, and what is close to the stroke, or soft, is that same stroke.
    expect([doubts(seconds(2, 0.22)), doubts(seconds(4, 0.1)), doubts(seconds(4, 0.22, { level: -32 }))]).toEqual([
      ...[[], [], []],
    ]);
  }
  test("two strokes on one step are a doubt, also where every step has one", twoStrokesOnOneStep);
  // TRLC-LINKS: REQ-SND-973
  function sometimesDownAndSometimesUp(): void {
    const turned = (rounds: number): Change => at3and((s) => ({ ...s, way: "down", sure: 3 }), rounds);
    const hint = (rounds: number) => wayHint(CAMPFIRE, over(CAMPFIRE, turned(rounds), 5), 5);
    expect([2, 3].map(hint)).toEqual(
      Array(2).fill('The stroke on the "and" of 3 sounded sometimes down and sometimes up; the pattern has it up.'),
    );
    // Once is chance.
    expect(hint(1)).toBe('The stroke on the "and" of 3 sounded like an up stroke, as in the pattern.');
    expect(hint(4)).toContain("may have sounded like a down stroke");
  }
  test("a stroke that went both ways is told as such", sometimesDownAndSometimesUp);
  const LOUDEST = { way: "down", sure: 3, muted: false, there: 5, level: -20 } as const;
  test("a stroke where the hand should pass is one too many", aStrokeTooMany);
  // TRLC-LINKS: REQ-SND-917
  function accents(): void {
    const waltz = named("waltz");
    const flat: Change = (h) => ({ ...h, there: 5, level: -20 });
    expect(accentOf(waltz, matched(waltz, heard(waltz, 4), 4))).toBeCloseTo(6);
    expect(accentOf(CAMPFIRE, matched(CAMPFIRE, heard(CAMPFIRE, 4), 4))).toBeNull();
    // Strums of one hand differ as much by themselves: it is no advice, and told only when asked.
    expect(told(waltz, flat)).toMatchObject({ cause: "clean", title: "I heard nothing that keeps coming back wrong" });
    const words = "The weight on 1: it sounded no louder than the other strokes.";
    expect(doubtsOf(waltz, over(waltz, flat))).toEqual([words]);
    expect(doubtsOf(waltz, over(waltz, same))).toEqual([]);
  }
  test("an accent that is as loud as the rest is a doubt", accents);
});
