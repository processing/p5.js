// Evaluate one coordinate of a quadratic Bézier curve at `t`, given the
// coordinate of its start point (a), control point (b), and end point (c)
export function quadraticBezierPoint(a, b, c, t) {
  const adjustedT = 1 - t;
  return (
    Math.pow(adjustedT, 2) * a + 2 * adjustedT * t * b + Math.pow(t, 2) * c
  );
}

// Evaluate one coordinate of a cubic Bézier curve at `t`, given the
// coordinate of its start point (a), control points (b and c), and end point (d)
export function cubicBezierPoint(a, b, c, d, t) {
  const adjustedT = 1 - t;
  return (
    Math.pow(adjustedT, 3) * a +
    3 * Math.pow(adjustedT, 2) * t * b +
    3 * adjustedT * Math.pow(t, 2) * c +
    Math.pow(t, 3) * d
  );
}
