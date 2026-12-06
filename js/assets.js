// Kenney "Pixel Platformer" packed tilesheets (CC0). Packed sheets have no spacing between tiles.
export const SHEETS = {
  tiles: { url: 'assets/kenney/tiles.png', tile: 18, cols: 20, rows: 9 },
  characters: { url: 'assets/kenney/characters.png', tile: 24, cols: 9, rows: 3 },
  backgrounds: { url: 'assets/kenney/backgrounds.png', tile: 24, cols: 8, rows: 3 },
};

export const TILE = {
  stairLeft: 1,
  stairRight: 3,
  coinFrames: [151, 152],
  skyColumns: [0, 1, 2, 3],
  horizonColumns: [8, 9, 10, 11],
  groundColumns: [16, 17, 18, 19],
};

export function tileRect(sheet, index) {
  const col = index % sheet.cols;
  const row = Math.floor(index / sheet.cols);
  return { sx: col * sheet.tile, sy: row * sheet.tile, size: sheet.tile };
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`이미지를 불러오지 못했습니다: ${url}`));
    image.src = url;
  });
}

export async function loadSheetImages() {
  const entries = await Promise.all(
    Object.entries(SHEETS).map(async ([name, sheet]) => [name, await loadImage(sheet.url)]),
  );
  return Object.fromEntries(entries);
}
