// All checkpoints and digests are taken at a complete batch boundary.
export const batchSteps = 4;
export const digestSteps = 180;
export const checkpointSteps = 720;
const slots = digestSteps / batchSteps - 1;

export function schedule(seed: number, stagger: boolean) {
  // Spread dedicated rooms over 44 slots. Keep save and digest off the same step.
  const digestOffset = stagger ? batchSteps * (1 + seed % slots) : 0;
  const saveOffset = stagger ? digestOffset + batchSteps * Math.floor(slots / 2) : 0;
  return {
    digestAt: (tick: number) => (tick + digestOffset) % digestSteps === 0,
    saveAt: (tick: number) => (tick + saveOffset) % checkpointSteps === 0,
  };
}
