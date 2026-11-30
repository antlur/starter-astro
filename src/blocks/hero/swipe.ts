export const horizontalSwipeStep = (deltaX: number, deltaY: number): -1 | 0 | 1 => {
  const distance = Math.abs(deltaX);
  if (distance < 40 || distance <= Math.abs(deltaY) * 1.25) return 0;
  return deltaX < 0 ? 1 : -1;
};
