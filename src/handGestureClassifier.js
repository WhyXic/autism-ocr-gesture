/**
 * Rule-based hand pose labels from MediaPipe Hand landmarks (21 points).
 * Order of checks matters: more specific gestures before generic ones.
 */
export function classifyHandGesture(lm) {
  if (!lm || lm.length < 21) {
    return null;
  }

  function dist(i, j) {
    const a = lm[i];
    const b = lm[j];
    return Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
  }

  const wristPt = lm[0];
  const thumbTip = lm[4];

  const indexExt = dist(8, 0) > dist(6, 0) * 1.08;
  const middleExt = dist(12, 0) > dist(10, 0) * 1.08;
  const ringExt = dist(16, 0) > dist(14, 0) * 1.08;
  const pinkyExt = dist(20, 0) > dist(18, 0) * 1.08;

  const thumbExtended = dist(4, 0) > dist(3, 0) * 1.05;
  const thumbUp = thumbExtended && thumbTip.y < wristPt.y - 0.035;
  const thumbDown = thumbExtended && thumbTip.y > wristPt.y + 0.035;

  const pinchDist = dist(4, 8);

  if (thumbUp && !indexExt) {
    return "yes";
  }
  if (thumbDown && !indexExt) {
    return "no";
  }

  if (pinchDist < 0.052 && !middleExt && !ringExt) {
    return "medicine";
  }

  if (indexExt && !middleExt && !ringExt && !pinkyExt && pinchDist > 0.065) {
    return "water";
  }

  if (indexExt && middleExt && !ringExt && !pinkyExt) {
    return "hungry";
  }

  if (indexExt && middleExt && ringExt && pinkyExt) {
    return "help";
  }

  if (!indexExt && !middleExt && !ringExt && !pinkyExt) {
    return "restroom";
  }

  return null;
}
