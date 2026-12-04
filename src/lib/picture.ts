/**
 * Turn an uploaded car picture into a small data URL: the plain background around the car
 * (a studio-style white or light backdrop) is made transparent and the picture is cropped to the car.
 * A photo with a busy background is kept as it is, just cropped and shrunk.
 */
export async function loadPicture(file: File, maxSide = 1000): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const W = Math.round(bmp.width * k), H = Math.round(bmp.height * k);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, W, H);
  bmp.close();
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;

  // Background colour = average of the border pixels.
  let r = 0, g = 0, b = 0, n = 0;
  const add = (i: number) => { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; };
  for (let x = 0; x < W; x++) { add(x * 4); add(((H - 1) * W + x) * 4); }
  for (let y = 0; y < H; y++) { add(y * W * 4); add((y * W + W - 1) * 4); }
  r /= n; g /= n; b /= n;
  const plain = r > 190 && g > 190 && b > 190;

  const bg = new Uint8Array(W * H);
  if (plain) {
    // Flood fill from the edges through pixels close to the backdrop colour (it may shade a little).
    const near = (p: number, tol: number) => {
      const i = p * 4;
      return Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) < tol && d[i] + d[i + 1] + d[i + 2] > 540;
    };
    const stack: number[] = [];
    for (let x = 0; x < W; x++) stack.push(x, (H - 1) * W + x);
    for (let y = 0; y < H; y++) stack.push(y * W, y * W + W - 1);
    while (stack.length) {
      const p = stack.pop()!;
      if (bg[p] || !near(p, 70)) continue;
      bg[p] = 1;
      const x = p % W;
      if (x > 0) stack.push(p - 1);
      if (x < W - 1) stack.push(p + 1);
      if (p >= W) stack.push(p - W);
      if (p < W * (H - 1)) stack.push(p + W);
    }
    for (let p = 0; p < W * H; p++) {
      if (bg[p]) { d[p * 4 + 3] = 0; continue; }
      // Soften the edge where the car meets the backdrop.
      const x = p % W;
      if ((x > 0 && bg[p - 1]) || (x < W - 1 && bg[p + 1]) || (p >= W && bg[p - W]) || (p < W * (H - 1) && bg[p + W])) d[p * 4 + 3] = 150;
    }
    ctx.putImageData(img, 0, 0);
  }

  // Crop to what's left.
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (plain ? !bg[p] : true) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  if (x1 < 0) { x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1; }
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out.getContext('2d')!.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  const webp = out.toDataURL('image/webp', 0.86);
  if (webp.startsWith('data:image/webp')) return webp;
  return plain ? out.toDataURL('image/png') : out.toDataURL('image/jpeg', 0.86);
}
