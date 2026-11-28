// Turns a pixel-art PNG into a layered SVG tile for the homepage's 3D scene:
// a rounded base rect in the background colour, then one path per colour
// (largest areas first, so small details stack on top when extruded).
// usage: node scripts/pixel-icon-to-svg.mjs <in.png> <out.svg> <cells> <offset> <cellPx>
import sharp from 'sharp'
import { writeFileSync } from 'node:fs'

const [input, output, cellsArg, offsetArg, cellArg] = process.argv.slice(2)
const cells = Number(cellsArg)
const offset = Number(offsetArg)
const cellPx = Number(cellArg)
const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true })
const at = (x, y) => {
  const i = (y * info.width + x) * 3
  return '#' + [data[i], data[i + 1], data[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')
}

const grid = []
for (let gy = 0; gy < cells; gy++) {
  const row = []
  for (let gx = 0; gx < cells; gx++) row.push(at(offset + gx * cellPx + (cellPx >> 1), offset + gy * cellPx + (cellPx >> 1)))
  grid.push(row)
}

const bg = grid[0][0]
const size = 200
const unit = size / cells
const byColor = new Map()
for (let y = 0; y < cells; y++) {
  for (let x = 0; x < cells; ) {
    const c = grid[y][x]
    let run = 1
    while (x + run < cells && grid[y][x + run] === c) run++
    if (c !== bg) {
      const d = `M${(x * unit).toFixed(2)} ${(y * unit).toFixed(2)}h${(run * unit).toFixed(2)}v${unit.toFixed(2)}h${(-run * unit).toFixed(2)}z`
      if (!byColor.has(c)) byColor.set(c, { d: [], area: 0 })
      byColor.get(c).d.push(d)
      byColor.get(c).area += run
    }
    x += run
  }
}

const layers = [...byColor.entries()].sort((a, b) => b[1].area - a[1].area)
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="21" ry="21" fill="${bg}"/>
${layers.map(([c, l]) => `  <path fill="${c}" d="${l.d.join('')}"/>`).join('\n')}
</svg>
`
writeFileSync(output, svg)
console.log(`${output}: ${cells}x${cells}, background ${bg}, ${layers.length} colour layers`)
