// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// A part that the player made: what is kept of it in the browser, and what a file brings to another player.
import type { KeyGift } from "./keys.ts";
import type { Ends } from "./shelf.ts";

export interface OwnPart extends Ends {
  id: string;
  title: string;
  /** What it does, in a sentence. */
  says: string;
  author: string;
  license: string;
  /** The definition as it is put into a sound, called BORROWED (shelf.ts), with the comment above it: all that it needs
   * is behind its `with`, but the files that it names. */
  text: string;
  /** The files of the player's own that it names; those of the library and of Faust are not among them. */
  files: { name: string; text: string }[];
  /** What it uses of the key. */
  keys: KeyGift[];
  /** When it was kept, in ms. */
  made: number;
  /** It came as a file from somebody else. */
  stranger?: true;
}
