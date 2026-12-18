// Transparent negative space leaves the underlying office windows visible.
export function facadeArt(label: string, tint: string, portrait: boolean) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 448;
  const g = c.getContext("2d")!;
  const gradient = g.createLinearGradient(0, 0, 0, 448);
  gradient.addColorStop(0, "#061434ee");
  gradient.addColorStop(0.52, "#281147c9");
  gradient.addColorStop(1, "#090729ed");
  g.fillStyle = gradient;
  g.fillRect(0, 0, 128, 448);
  g.lineWidth = 3;
  g.strokeStyle = g.shadowColor = tint;
  g.shadowBlur = 6;
  g.strokeRect(3, 4, 122, 440);
  g.textAlign = "center";
  function polygon(points: number[], color: string) {
    g.beginPath();
    g.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2)
      g.lineTo(points[i], points[i + 1]);
    g.closePath();
    g.fillStyle = color;
    g.fill();
  }
  function disk(y: number, r: number, color: string) {
    g.beginPath();
    g.arc(64, y, r, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
  }
  if (portrait) {
    disk(126, 58, tint);
    disk(126, 51, "#4c117d");
    // Mirrored facets of a fox guardian.
    for (let face = 0; face < 2; face++) {
      g.save();
      if (face) {
        g.translate(128, 0);
        g.scale(-1, 1);
      }
      polygon(
        [64, 103, 43, 99, 10, 48, 15, 142, 6, 159, 28, 194, 64, 224],
        "#fff5ea",
      );
      polygon([17, 76, 39, 110, 23, 129], "#ff206a");
      polygon([64, 111, 48, 103, 64, 142], "#ff347e");
      polygon([16, 137, 51, 152, 58, 175, 29, 164], "#200d46");
      polygon([25, 147, 47, 154, 50, 162], tint);
      polygon([14, 166, 39, 178, 56, 207, 30, 188], "#ff1d67");
      polygon([39, 211, 56, 229, 34, 260], tint);
      g.restore();
    }
    polygon([55, 201, 73, 201, 64, 212], "#15093c");
    g.font = "900 36px monospace";
    g.fillStyle = "white";
    g.fillText(label, 64, 302, 111);
    for (let i = 0; i < 6; i++)
      polygon(
        [
          20,
          326 + i * 15,
          64,
          339 + i * 15,
          108,
          326 + i * 15,
          64,
          347 + i * 15,
        ],
        i % 2 ? tint : "#9a4aff",
      );
  } else {
    disk(56, 37, tint);
    disk(56, 29, "#111137");
    polygon([64, 33, 88, 74, 40, 74], "white");
    g.font = "900 72px monospace";
    for (let i = 0; i < label.length; i++) {
      g.fillStyle = i % 2 ? "#ffffff" : tint;
      g.fillText(label[i], 64, 109 + ((i + 0.75) * 286) / label.length, 90);
    }
    g.fillStyle = tint;
    for (let i = 0; i < 11; i++) g.fillRect(16 + i * 9, 403, 3 + (i % 4), 21);
  }
  return c;
}
