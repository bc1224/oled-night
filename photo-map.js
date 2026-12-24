(function () {
  "use strict";

  // Finds the pale backdrop of a photo: the connected light area behind the
  // page's text. Brightness alone cannot tell a white wall from a white
  // letter, a product or a cheek, but only the wall reaches the text without
  // crossing an edge. Returns its share of each cell, and the places where text
  // stands on something else and only dimming helps, or null when the photo
  // has no clear backdrop.
  const LIGHT = 108, PALE = 158, STEP = 24, HUE = 8, NEAR = 1, REACH = 5, SPREAD = 34;

  function findBackdrop({ data, width, height }, texts) {
    const total = width * height, grey = new Uint8Array(total), hue = new Uint16Array(total);
    for (let i = 0, p = 0; i < total; i++, p += 4) {
      const l = .34 * data[p] + .4 * data[p + 1] + .26 * data[p + 2];
      grey[i] = l;
      hue[i] = (Math.round((data[p] - l) / HUE) + 32) * 64 + Math.round((data[p + 2] - l) / HUE) + 32;
    }
    // Each text has its own start: the usual color right behind it.
    const starts = [], usuals = [], dim = new Uint8Array(total);
    let behind = 0, unclear = 0;
    for (const [x, y, w, h] of texts) {
      const right = Math.min(width, Math.ceil((x + w) * width)), bottom = Math.min(height, Math.ceil((y + h) * height)), under = [];
      for (let row = Math.max(0, Math.floor(y * height)); row < bottom; row++)
        for (let column = Math.max(0, Math.floor(x * width)); column < right; column++) under.push(row * width + column);
      if (!under.length) continue;
      behind += under.length;
      const middle = [0, 1, 2].map(channel => Uint8Array.from(under, i => data[i * 4 + channel]).sort()[under.length >> 1]);
      const plain = i => grey[i] >= LIGHT && middle.every((value, channel) => Math.abs(data[i * 4 + channel] - value) <= SPREAD);
      const clear = under.filter(plain);
      if (.34 * middle[0] + .4 * middle[1] + .26 * middle[2] >= PALE && clear.length >= under.length * .85) { usuals.push(middle); for (const i of clear) starts.push(i); continue; }
      unclear += under.length;
      for (const i of under) dim[i] = 1;
    }
    if (!starts.length || unclear > behind * .35) return null;

    // How far each color is from those behind the text. A backdrop that slowly
    // turns into another color fades out of the map instead of ending in a line.
    const hues = new Uint8Array(4096).fill(255), seen = new Uint8Array(total), queue = new Int32Array(total), usual = new Float32Array(total * 3);
    for (const h of new Set(starts.map(i => hue[i]))) for (let a = -REACH; a <= REACH; a++) for (let b = -REACH; b <= REACH; b++) {
      const other = h + a * 64 + b & 4095;
      hues[other] = Math.min(hues[other], Math.max(Math.abs(a), Math.abs(b)));
    }
    // A product can cut the backdrop in two. The other part has the same color
    // and reaches the photo's edge, which a screen or a letter does not.
    for (let i = 0; i < total; i++) {
      const column = i % width;
      if (column && column < width - 1 && i >= width && i < total - width) continue;
      if (hues[hue[i]] <= NEAR && usuals.some(middle => middle.every((value, channel) => Math.abs(data[i * 4 + channel] - value) <= SPREAD / 2))) starts.push(i);
    }
    const weight = i => hues[hue[i]] <= NEAR ? 255 : hues[hue[i]] > REACH ? 0 : Math.round(255 * (REACH + 1 - hues[hue[i]]) / (REACH + 1 - NEAR));
    let end = 0;
    for (const i of starts) if (!seen[i]) {
      seen[i] = 255;
      for (let channel = 0; channel < 3; channel++) usual[i * 3 + channel] = data[i * 4 + channel];
      queue[end++] = i;
    }
    // Each cell is compared with the running average along its path, so a slow
    // gradient or grain passes and an edge does not.
    const visit = (from, i) => {
      if (seen[i] || grey[i] < LIGHT || hues[hue[i]] > REACH) return;
      for (let channel = 0; channel < 3; channel++) if (Math.abs(data[i * 4 + channel] - usual[from * 3 + channel]) > STEP) return;
      seen[i] = weight(i);
      for (let channel = 0; channel < 3; channel++) usual[i * 3 + channel] = usual[from * 3 + channel] * .85 + data[i * 4 + channel] * .15;
      queue[end++] = i;
    };
    for (let next = 0; next < end; next++) {
      const i = queue[next], column = i % width;
      if (column) visit(i, i - 1);
      if (column < width - 1) visit(i, i + 1);
      if (i >= width) visit(i, i - width);
      if (i < total - width) visit(i, i + width);
    }

    // Specks and the insides of small dark letters belong to the backdrop.
    const known = new Uint8Array(total);
    for (let start = 0; start < total; start++) {
      if (seen[start] || known[start]) continue;
      let count = 1, left = width, right = 0, top = height, bottom = 0;
      queue[0] = start;
      known[start] = 1;
      for (let next = 0; next < count; next++) {
        const i = queue[next], column = i % width, row = (i - column) / width;
        left = Math.min(left, column); right = Math.max(right, column); top = Math.min(top, row); bottom = Math.max(bottom, row);
        for (let y = Math.max(0, row - 1); y <= Math.min(height - 1, row + 1); y++) for (let x = Math.max(0, column - 1); x <= Math.min(width - 1, column + 1); x++) {
          const other = y * width + x;
          if (!seen[other] && !known[other]) { known[other] = 1; queue[count++] = other; }
        }
      }
      const across = right - left, down = bottom - top;
      if (Math.min(across, down) < 26 && Math.max(across, down) < 60) for (let next = 0; next < count; next++) if (grey[queue[next]] >= LIGHT) known[queue[next]] = 2;
    }
    // One cell more covers the blended edge of whatever stands on the backdrop,
    // and the soft cell after it hides the steps, since the map is drawn larger.
    const around = (cells, combine) => {
      const result = new Uint8Array(total);
      for (let row = 0; row < height; row++) for (let column = 0; column < width; column++) {
        let most = 0, sum = 0, count = 0;
        for (let y = Math.max(0, row - 1); y <= Math.min(height - 1, row + 1); y++) for (let x = Math.max(0, column - 1); x <= Math.min(width - 1, column + 1); x++) { const value = cells[y * width + x]; if (value > most) most = value; sum += value; count++; }
        result[row * width + column] = combine(most, sum / count, cells[row * width + column]);
      }
      return result;
    };
    for (let i = 0; i < total; i++) if (known[i] === 2) seen[i] = 255;
    let shares = seen;
    if (seen.some(value => value && value < 255)) for (let round = 0; round < 3; round++) shares = around(shares, (most, mean, own) => own && own < 255 ? mean : own);
    const backdrop = around(around(shares, most => most), (most, mean, own) => Math.max(mean, own));
    let plates = null;
    if (unclear) { plates = Uint8Array.from(dim, value => value * 255); for (let round = 0; round < 4; round++) plates = around(plates, round < 2 ? most => most : (most, mean) => mean); }
    return { backdrop, plates };
  }

  globalThis.OledNightPhotoMap = { findBackdrop };
})();
