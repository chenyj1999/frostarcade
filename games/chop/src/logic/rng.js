export function createRng(seed) {
  let state = Number(seed) >>> 0;
  return {
    float() {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    }
  };
}
