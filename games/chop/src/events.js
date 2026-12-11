const supported = new Set([
  'first_delivery', 'step_completed', 'upgrade_purchased', 'golden_tree_felled', 'bear_defeated'
]);

export function emit(type, detail = {}) {
  if (!supported.has(type) || typeof window === 'undefined') return;
  const event = { ...detail, game:'chop', type };
  window.dispatchEvent(new CustomEvent('frostarcade:event', { detail:event }));
  try {
    if (typeof window.hubReport === 'function') window.hubReport(event);
  } catch { /* Optional listeners must not interrupt play. */ }
}
