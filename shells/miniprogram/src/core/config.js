/* Game switches.
 * INFINITE_ENERGY: Lareesa's ask — 闪电 never runs out, every producer stays tappable,
 * the energy counter shows ∞, and no energy purchase path is ever needed.
 * Flip to false for the original (limited) energy behaviour. */
(function (g) {
  var c = { INFINITE_ENERGY: true };
  if (typeof module !== 'undefined' && module.exports) module.exports = c;
  g.GJ_CONFIG = c;
})(typeof globalThis !== 'undefined' ? globalThis : this);
