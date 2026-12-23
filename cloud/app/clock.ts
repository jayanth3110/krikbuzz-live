export const interval = 2500;
export function eligible(
  seq: number,
  due: number,
  expectedSeq: number,
  expectedDue: number,
  now: number,
) {
  return seq === expectedSeq && due === expectedDue && now >= due;
}
