// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the studio is made of. The list is docs/third-party.md in short; test/tools.test.ts keeps
// it complete.

import { isNative } from "../lib/shell.ts";
import licences from "../licences.json";
import { closeDialog } from "../state/app.ts";
import { Paper, PaperLink, paper, SourceLink } from "../ui/away.tsx";
import { Dangers } from "../ui/firstwords.tsx";
import { Dialog } from "./dialog.tsx";

/** The commit that this page is built from (vite.config.ts). */
declare const __COMMIT__: string;
const HOME = licences.own[0].source;
interface Part {
  name: string;
  licence: string;
  source: string;
}
// TRLC-LINKS: REQ-SND-757
function List({ parts }: { parts: Part[] }) {
  return (
    <ul class="licences">
      {parts.map((p) => (
        <li key={p.name}>
          <b>{p.name}</b>
          <span>{p.licence}</span>
          <SourceLink to={p.source}>Source</SourceLink>
        </li>
      ))}
    </ul>
  );
}
// TRLC-LINKS: REQ-SND-757
function Parts({ title, parts }: { title: string; parts: Part[] }) {
  return (
    <section>
      <h3 class="legend">{title}</h3>
      <List parts={parts} />
    </section>
  );
}
/** What a part of the page was trained on: its licence asks for this credit. */
// TRLC-LINKS: REQ-SND-1007
function Learned() {
  const [set] = licences.data;
  return (
    <section>
      <h3 class="legend">Recordings that the practice mode learned from</h3>
      <List parts={licences.data} />
      <p class="hint">
        The small network that hears how a guitar is strummed was trained on recordings of this data set. Only the
        numbers that it learned are in the page, and none of the recordings.{" "}
        <SourceLink to={set.terms}>The licence of the data set</SourceLink>
      </p>
    </section>
  );
}
// TRLC-LINKS: REQ-SND-757
export function AboutDialog() {
  if (paper.value) return <Paper key={paper.value} file={paper.value} />;
  return (
    <Dialog title="About Sound Studio" onClose={closeDialog} kind="wide">
      <p>
        Sound Studio is free software under the GNU General Public License, version 3 or later. You may use, study,
        share and change it.{" "}
        {__COMMIT__ && <SourceLink to={`${HOME}/tree/${__COMMIT__}`}>The source of exactly this page</SourceLink>}
      </p>
      <Dangers />
      <Parts title="Sound Studio" parts={licences.own} />
      <Parts title="Programs it uses, as separate files" parts={licences.programs} />
      <Parts title="Libraries and fonts in the page" parts={licences.libraries} />
      <Learned />
      <details>
        <summary>{licences.native.length} libraries in the converter, the unit's screen and the native program</summary>
        <List parts={licences.native} />
      </details>
      <p>
        <PaperLink to="THIRD-PARTY.txt">
          The licences and copyright lines of all of them, and what each part is used for
        </PaperLink>
      </p>
      {isNative() && (
        <p>
          <PaperLink to="THIRD-PARTY-APP.txt">Those of the native program beside its page</PaperLink>
        </p>
      )}
      <p class="hint">Every sound has its own licence, which its page in the library shows.</p>
    </Dialog>
  );
}
