const SCALE = 1000;

export function validBox(box) {
  return box && ['x', 'y', 'w', 'h'].every((key) => Number.isInteger(box[key])) &&
    box.x >= 0 && box.y >= 0 && box.w > 0 && box.h > 0 &&
    box.x + box.w <= SCALE && box.y + box.h <= SCALE;
}

export function overlaps(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function pixelBox(box, width, height, expand = false) {
  const start = expand ? Math.floor : Math.ceil;
  const end = expand ? Math.ceil : Math.floor;
  const x = start(box.x * width / SCALE);
  const y = start(box.y * height / SCALE);
  return { x, y, w: end((box.x + box.w) * width / SCALE) - x, h: end((box.y + box.h) * height / SCALE) - y };
}

export function transparentBounds(rgba, width, height) {
  let left = width, top = height, right = -1, bottom = -1, transparent = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] === 0) {
        transparent++;
        continue;
      }
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0 || transparent < width * height / 50) return null;
  return { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}
