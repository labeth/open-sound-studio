// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import { IconButton } from "../ui/parts.tsx";

interface Props {
  title: string;
  onClose: () => void;
  children: ComponentChildren;
  footer?: ComponentChildren;
  /** Extra class of the window. */
  kind?: string;
  /** A key that is pressed in the content. */
  onKey?: (e: KeyboardEvent) => void;
}
/** A window above the page. Closing gives the focus back to where it was. */
// TRLC-LINKS: REQ-SND-753
export function Dialog({ title, onClose, children, footer, kind = "", onKey }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current!;
    const back = document.activeElement as HTMLElement | null;
    d.showModal();
    return () => {
      d.close();
      back?.focus();
    };
  }, []);
  const cancel = (e: Event) => {
    e.preventDefault();
    onClose();
  };
  return (
    <dialog
      ref={ref}
      class={kind}
      aria-label={title}
      onCancel={cancel}
      onPointerDown={(e) => e.target === ref.current && onClose()}
    >
      <header>
        <h2 class="name">{title}</h2>
        <IconButton icon="close" label="Close" quiet onClick={onClose} />
      </header>
      <div class="body" onKeyDown={onKey}>
        {children}
      </div>
      {footer && <footer>{footer}</footer>}
    </dialog>
  );
}
/** A question with one way on and one way back. Enter in a line of text is the way on. */
// TRLC-LINKS: REQ-SND-678, REQ-SND-731, REQ-SND-753
export function Ask({
  yes,
  onAnswer,
  disabled,
  ...rest
}: Omit<Props, "onClose" | "footer"> & { yes: string; onAnswer: (yes: boolean) => void; disabled?: boolean }) {
  const no = () => onAnswer(false);
  const footer = (
    <>
      <button class="btn" onClick={no}>
        Cancel
      </button>
      <button class="btn main" disabled={disabled} onClick={() => onAnswer(true)}>
        {yes}
      </button>
    </>
  );
  const enter = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || disabled || !(e.target as HTMLElement).matches("input.field")) return;
    e.preventDefault(); // or the button that opened the window gets the focus back and is pressed by it
    onAnswer(true);
  };
  return <Dialog {...rest} onClose={no} footer={footer} onKey={enter} />;
}
