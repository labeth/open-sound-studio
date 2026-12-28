// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The two marks of a sound that is not like the others.

export interface Marked {
  /** The checks found no fault, and it does not reach its goals yet. */
  unfinished?: boolean;
  /** It was built without one of the checks. */
  experimental?: boolean;
}
// TRLC-LINKS: REQ-SND-775
export function Marks({ unfinished, experimental }: Marked) {
  return (
    <>
      {unfinished && (
        <span
          class="flag"
          title="It plays, but does not do yet all that it should. Its description says what is missing"
        >
          Unfinished
        </span>
      )}
      {experimental && (
        <span
          class="flag"
          title="It has not passed every check: it may use memory that is not its own, or more than its share of the time"
        >
          Experimental
        </span>
      )}
    </>
  );
}
