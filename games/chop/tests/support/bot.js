// This function is serialized and injected by CDP. It has no module-scope dependencies.
export function playChop({ seed, seconds = 300, diagnostics = false }) {
  const test = window.__chopTest;
  const dt = 1 / 30;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const zero = { x: 0, y: 0 };
  let firstFull, firstCycleEnd, unloading = false, purchased = false;
  let previousPosition, previousTarget, previousMoving = false, detour = 0, detourSide = 1, stalled = 0;
  const visibleTrees = [];
  const samples = [];
  test.seed(seed);
  test.reset();

  for (let frame = 0; frame < Math.round(seconds / dt); frame += 3) {
    const state = test.state();
    const { P, S, curStep, warehouse, workbench, bagCapacity } = state;
    const live = state.trees.filter(tree => tree.alive);
    const ordered = [...live].sort((a, b) => distance(a, P) - distance(b, P));
    const gold = ordered.find(tree => tree.golden && distance(tree, P) <= 300);
    const bear = state.bears?.some(enemy => distance(enemy, P) <= 150);
    let target, radius;
    unloading ||= P.carry >= bagCapacity || P.carry > 0 && !ordered.some(tree => distance(tree, P) < 150);
    if (unloading && P.carry + P.res === 0 && !state.flies.some(flight => flight.v)) {
      unloading = false;
      firstCycleEnd ??= state.time;
    }
    if (gold && P.carry < bagCapacity) {
      target = gold;
      radius = 28;
    } else if (unloading) {
      target = warehouse;
      radius = 52;
    } else if (!purchased && state.D.upBuilt && S.stock >= state.upgradeCosts.swing) {
      target = workbench;
      radius = 49;
      if (distance(P, workbench) <= radius && document.querySelector('#upg.on [data-k="swing"]')) {
        document.querySelector('#upg.on [data-k="swing"]').click();
        purchased = true;
      }
    } else if (S.stock >= curStep.cost - curStep.paid) {
      target = { x: curStep.pos[0], y: curStep.pos[1] };
      radius = 36;
    } else if (bear) {
      target = P;
      radius = 0;
    } else if (ordered.length) {
      target = ordered[0];
      radius = (target.r ?? 11) * 0.7 + 19;
    }

    if (P.carry === bagCapacity && firstFull === undefined) firstFull = state.time;
    if (state.time <= 60 && frame % 30 === 0) {
      const { width, height, scale } = state.view;
      visibleTrees.push(live.filter(tree =>
        Math.abs(tree.x - state.cam.x) < width / scale / 2 &&
        Math.abs(tree.y - state.cam.y) < height / scale / 2
      ).length);
    }
    const gap = target ? distance(P, target) : 0;
    if (diagnostics && frame % 30 === 0) samples.push({
      time: state.time, x: P.x, y: P.y, carry: P.carry, stock: S.stock, step: curStep.key,
      paid: curStep.paid, target: target && [target.x, target.y], unloading, detour
    });
    const targetKey = target && `${target.x},${target.y}`;
    if (previousTarget !== targetKey) { detour = 0; stalled = 0; }
    const blocked = gap > radius && previousMoving && targetKey === previousTarget &&
      distance(P, previousPosition) < 4;
    stalled = blocked ? stalled + 1 : 0;
    if (blocked && (!detour || stalled >= 2)) {
      detourSide *= -1;
      detour = 7;
      stalled = 0;
    }
    if (gap > radius) {
      const angle = Math.atan2(target.y - P.y, target.x - P.x) + (detour > 0 ? detourSide * 1.3 : 0);
      test.setInput({ x: Math.cos(angle), y: Math.sin(angle) });
    } else {
      test.setInput(zero);
    }
    detour = Math.max(0, detour - 1);
    previousPosition = P;
    previousTarget = targetKey;
    previousMoving = gap > radius;
    test.step(dt, 3);
  }

  const events = test.events();
  const first = (type, id) => events.find(event => event.type === type && (!id || event.id === id))?.time;
  const structures = events.filter(event => event.type === 'step_completed').map(event => event.time);
  const gaps = (points, end) => [0, ...points, end].slice(1).map((point, index, ext) => point - (ext[index - 1] ?? 0));
  const openingEvents = events.filter(event => event.time <= (firstCycleEnd ?? seconds));
  visibleTrees.sort((a, b) => a - b);
  return {
    seed,
    t_first_resource: first('pickup'),
    t_first_full: firstFull,
    t_first_delivery: first('first_delivery') ?? first('delivery'),
    t_first_worker: first('step_completed', 'cabin1'),
    t_workbench: first('step_completed', 'workbench'),
    t_first_upgrade_purchased: first('upgrade_purchased'),
    t_east_forest: first('step_completed', 'east_forest'),
    max_structure_gap: Math.max(...gaps(structures, seconds)),
    max_silent_gap: Math.max(...gaps(openingEvents.map(event => event.time), firstCycleEnd ?? seconds)),
    visible_tree_median: visibleTrees[Math.floor(visibleTrees.length / 2)],
    ...(diagnostics ? { samples } : {})
  };
}
