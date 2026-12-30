// Runs before the page: a frozen clock (the demo always shows the same made-up day) and the text size.
const FROZEN = 1791954600000;
window.Date = class extends Date {
  constructor(...a) { if (a.length) super(...a); else super(FROZEN); }
  static now() { return FROZEN; }
};
try { document.documentElement.dataset.size = localStorage.getItem('co-chu') || 1; } catch { /* private window */ }
