// A drawing that is made for the width it has, and made again when that changes. `make(width)` gives the node.
const watch = new ResizeObserver((list) => { for (const e of list) if (Math.round(e.contentRect.width) !== e.target.drawnFor) e.target.redraw(); });
export function drawn(box, make) {
  box.redraw = (wide = box.clientWidth) => { // `wide`: the width it is going to have, for a box that is not shown yet
    const w = Math.round(wide);
    if (!w) return;
    box.drawnFor = w;
    const node = make(w);
    if (node) box.replaceChildren(...[node].flat());
  };
  watch.observe(box);
}
