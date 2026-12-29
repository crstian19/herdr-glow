// Where the tab strip is scrolled to: how many tabs are out of view, and where a page takes it.

const SLACK_PX = 1;

/** Tabs at least partly out of view on each side. `widths` in strip order, all lengths in px.
 *  `counters` is the room the counters take from the strip: none is needed if all fits without them. */
export function hiddenTabs(widths, gap, offset, view, counters = 0) {
  const hidden = { left: 0, right: 0 };
  if (view <= 0) return hidden;
  const total = widths.reduce((sum, width) => sum + width + gap, -gap);
  if (total <= view + counters + SLACK_PX) return hidden;
  let start = 0;
  for (const width of widths) {
    if (start < offset - SLACK_PX) hidden.left++;
    else if (start + width > offset + view + SLACK_PX) hidden.right++;
    start += width + gap;
  }
  return hidden;
}

/** The tab to reveal so the strip moves one page to that side. */
export function pageTarget(side, { left, right }, count) {
  const page = Math.max(1, count - left - right);
  return side === "left" ? Math.max(0, left - page) : Math.min(count - 1, count - right + page - 1);
}
