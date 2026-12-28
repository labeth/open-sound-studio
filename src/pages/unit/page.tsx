// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The unit: connection on the left, what is on it and its update on the right.
import { signal } from "@preact/signals";
import { Seg } from "../../ui/parts.tsx";
import { Connection } from "./connection.tsx";
import { Contents } from "./contents.tsx";
import { Makers } from "./makers.tsx";
import { MyData } from "./mydata.tsx";
import { Update } from "./update.tsx";

const TABS = {
  contents: { name: "On the unit", page: Contents },
  makers: { name: "Makers you trust", page: Makers },
  data: { name: "Impulse responses and models", page: MyData },
  update: { name: "Update", page: Update },
};
type Tab = keyof typeof TABS;
const tab = signal<Tab>("contents");
// TRLC-LINKS: REQ-SND-733, REQ-SND-750
export function Unit() {
  const Page = TABS[tab.value].page;
  return (
    <div class="unitpage">
      <Connection />
      <section class="unitmain">
        <div class="panehead">
          <Seg
            label="Show"
            options={(Object.keys(TABS) as Tab[]).map((k) => [k, TABS[k].name])}
            value={tab.value}
            onPick={(k) => (tab.value = k)}
          />
        </div>
        <Page />
      </section>
    </div>
  );
}
