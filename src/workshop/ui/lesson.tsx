// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The step of the course that is open, above the picture.
import { endCourse, lesson, step } from "../course.ts";

// TRLC-LINKS: REQ-SND-959
export function Lesson() {
  const l = lesson.value;
  if (!l) return null;
  const { steps, name, end } = l.course;
  const now = step.value;
  const before = steps[l.at - 1];
  return (
    <section class="lesson" aria-label={name}>
      <span class="hint">{now ? `Step ${l.at + 1} of ${steps.length}` : "Done"}</span>
      <div role="status">
        {before && <p class="learned">{before.learned}</p>}
        <p>{now ? now.does : `${end} It is yours: “Save” keeps it, “Add to unit” brings it to the unit.`}</p>
      </div>
      <button class="btn" onClick={endCourse}>
        {now ? "End the course" : "Close"}
      </button>
    </section>
  );
}
