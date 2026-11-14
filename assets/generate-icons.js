// 品牌图标生成：npm i --no-save sharp png2icons && node assets/generate-icons.js
// 产出 icon.png(1024) / icon.icns(macOS) / icon.ico(Windows 多尺寸)
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const png2icons = require('png2icons');

(async () => {
  const svg = fs.readFileSync(path.join(__dirname, 'icon.svg'));
  const png = await sharp(svg).resize(1024, 1024).png().toBuffer();
  fs.writeFileSync(path.join(__dirname, 'icon.png'), png);

  const icns = png2icons.createICNS(png, png2icons.BICUBIC, 0);
  if (!icns) throw new Error('ICNS generation failed');
  fs.writeFileSync(path.join(__dirname, 'icon.icns'), icns);

  const ico = png2icons.createICO(png, png2icons.BICUBIC, 0, false);
  if (!ico) throw new Error('ICO generation failed');
  fs.writeFileSync(path.join(__dirname, 'icon.ico'), ico);

  console.log('generated: icon.png (1024x1024), icon.icns, icon.ico');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});