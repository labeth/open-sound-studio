// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Before the first paint, so that the page does not flash in the other theme.
// TRLC-LINKS: REQ-SND-754
function themeAtStart() {
  try {
    const t = localStorage.getItem("theme");
    if (t === "night" || t === "day") return t;
    return matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "day";
  } catch {
    return "night"; // the browser keeps nothing for this page
  }
}
document.documentElement.dataset.theme = themeAtStart();
