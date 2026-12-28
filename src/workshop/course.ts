// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The course that is open, and how far the player is in it. It only looks: every step is done with the buttons
// that are always there.
import { computed, effect, signal, untracked } from "@preact/signals";
import { doc, info } from "../state/doc.ts";
import { begin } from "./begin.ts";
import type { Course, Sight, Step } from "./courses.ts";
import { hearing } from "./ear.ts";
import { definitions, program, told, trail } from "./state.ts";

interface Open {
  course: Course;
  /** How many of its steps are done. */
  at: number;
}
export const lesson = signal<Open | null>(null);
/** What is to be done now; null at the end, and without a course. */
export const step = computed((): Step | null => lesson.value?.course.steps[lesson.value.at] ?? null);
/** The last step is done, and the sound is the player's own. */
export const learnt = computed(() => !!lesson.value && !step.value);
// TRLC-LINKS: REQ-SND-959
export async function learn(course: Course): Promise<void> {
  await begin(course.what, course.icon);
  lesson.value = { course, at: 0 };
}
// TRLC-LINKS: REQ-SND-959
export function endCourse(): void {
  lesson.value = null;
}
// TRLC-LINKS: REQ-SND-959
function sight(): Sight {
  const [p, all] = [program.value, definitions.value];
  return {
    of: (name) => {
      const d = all.find((x) => x.name === name);
      return p && d ? p.text.slice(d.from, d.to) : "";
    },
    wire: hearing.value?.t === "wire",
    inside: trail.value.length > 1,
    knobs: info.value?.params.length ?? 0,
  };
}
/** The next step needs what is said beside the picture; at the end the player may turn the new knob. */
// TRLC-LINKS: REQ-SND-959
function onward(l: Open): void {
  lesson.value = { ...l, at: l.at + 1 };
  if (step.value) told.value = "explain";
}
effect(() => {
  const [l, s] = [lesson.value, sight()];
  const now = step.value;
  if (l && now?.done(s)) untracked(() => onward(l));
});
effect(() => {
  if (!doc.value) endCourse();
});
