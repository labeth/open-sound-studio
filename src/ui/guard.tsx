// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { Component, type ComponentChildren } from "preact";
import { messageOf } from "../lib/diagnostics.ts";
import { Empty } from "./parts.tsx";

interface Props {
  children: ComponentChildren;
  /** Closes what is open on the page, which is the likely cause. */
  close: () => void;
}
/** Around a page: a fault in it, or a file that it cannot show, leaves the other pages and the way back. */
export class Guard extends Component<Props, { error?: unknown }> {
  // TRLC-LINKS: REQ-SND-690
  static override getDerivedStateFromError(error: unknown): { error: unknown } {
    return { error };
  }
  // TRLC-LINKS: REQ-SND-690
  override render() {
    if (this.state.error === undefined) return this.props.children;
    const again = () => {
      this.props.close();
      this.setState({ error: undefined });
    };
    return (
      <Empty
        title="This page could not be shown"
        action={
          <button class="btn main" onClick={again}>
            Close what is open, and show the page
          </button>
        }
      >
        Nothing was deleted. The other pages still work. What went wrong: {messageOf(this.state.error)}
      </Empty>
    );
  }
}
