// 小地图：地形、道路、建筑、视野框；点击或拖动跳转
import { N, T_WATER, T_MOUNTAIN } from './config.js';

const COLOR = {
  house: ['#b39a72', '#c9a46a', '#8f969e', '#6a727c', '#5a6470', '#4d5866', '#3f5a62', '#33474f'], farm: '#c7b44a', mulberry: '#7ea04a', granary: '#8a5a32', warehouse: '#8a5a32',
  market: '#c0502e', tradepost: '#c0502e', temple: '#e0b030', teahouse: '#b84a3a', kiln: '#a0522d', silk: '#c06080', well: '#3a7fb0', firehouse: '#3a7fb0',
  repair: '#7a6a50', garden: '#3f9a5a', levee: '#9a8a6a', ruin: '#2a2420',
  paddy: '#6aa07a', wheatfield: '#d8b850', taxoffice: '#6a4a8a', police: '#8a3a30', quarry: '#8a8478', toolsmith: '#4a4448', stable: '#9a6a3a', dock: '#7a5a3a', drumtower: '#c04030', wenmiao: '#d8a030', textile: '#8a7aa0', fishery: '#4a8ab0', pasture: '#a08a5a', meadow: '#8aa848', pigsty: '#7a6050', coop: '#c0a060', teagarden: '#5f8a3a', grove: '#6a5a3a', lacquer: '#8e2a1e', mine: '#5a5560', smithy: '#3e3a40', brewery: '#b07a4a', herbs: '#7aa060', apothecary: '#5f9a80', academy: '#d8c070', opera: '#c83a2a',
  pond: '#3f9a8a', bamboo: '#4f9a4a', rockery: '#9a9a8a', lions: '#b0aca0', archway: '#c0b090', pagoda: '#e0a040',
};

export class Minimap {
  constructor(game, canvas) {
    this.g = game; this.c = canvas; this.x = canvas.getContext('2d');
    this.s = canvas.width / N;
    const jump = e => {
      const r = canvas.getBoundingClientRect();
      const i = (e.clientX - r.left) / r.width * N, j = (e.clientY - r.top) / r.height * N;
      game.rig.goal.set(i - N / 2, 0, j - N / 2);
    };
    let down = false;
    canvas.addEventListener('pointerdown', e => { down = true; canvas.setPointerCapture?.(e.pointerId); jump(e); });
    canvas.addEventListener('pointermove', e => { if (down) jump(e); });
    canvas.addEventListener('pointerup', () => { down = false; });
    this.base = null;
  }
  // 地形底图：草地按高度明暗，山、河各一色
  makeBase() {
    const W = this.g.world, cv = document.createElement('canvas');
    cv.width = cv.height = this.c.width;
    const x = cv.getContext('2d'), s = this.s;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const t = W.type[W.idx(i, j)], h = W.heightAt(i + 0.5, j + 0.5);
      x.fillStyle = W.ore[W.idx(i, j)] ? '#9a5a3a' : t === T_WATER ? '#3d6f8c' : t === T_MOUNTAIN ? `hsl(35, 18%, ${Math.min(70, 38 + h * 9)}%)` : `hsl(${78 + (i * 7 + j * 3) % 9}, 32%, ${40 + (h * 60 + ((i * 13 + j * 7) % 5))}%)`;
      x.fillRect(i * s, j * s, s + 0.5, s + 0.5);
    }
    this.base = cv;
  }
  draw() {
    const W = this.g.world, x = this.x, s = this.s;
    if (!this.base) this.makeBase();
    x.drawImage(this.base, 0, 0);
    for (let k = 0; k < N * N; k++) {
      const i = k % N, j = (k / N) | 0;
      if (W.tree[k]) { x.fillStyle = '#3d5a2c'; x.beginPath(); x.arc((i + 0.5) * s, (j + 0.5) * s, s * 0.38, 0, 7); x.fill(); }
      if (W.road[k]) { x.fillStyle = W.block[k] ? '#c0402e' : W.road[k] === 2 ? '#c8ccc8' : '#e0cc9c'; x.fillRect(i * s, j * s, s + 0.5, s + 0.5); }
      if (W.flooded && W.flooded[k]) { x.fillStyle = 'rgba(70,110,140,.7)'; x.fillRect(i * s, j * s, s, s); }
    }
    const blink = (performance.now() / 300 | 0) % 2;
    for (const b of W.buildings.values()) {
      const col = b.type === 'house' ? (b.elite && !b.level ? '#c8a040' : COLOR.house[b.level || 0]) : COLOR[b.type] || '#777';
      x.fillStyle = b.burning ? (blink ? '#ff5a1a' : '#ffd040') : col;
      x.fillRect(b.i * s + 0.6, b.j * s + 0.6, b.size * s - 1.2, b.size * s - 1.2);
    }
    // 视野框：屏幕四角投到地面
    const r = this.g.renderer, pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, bb]) => r.pick(a, bb)).filter(Boolean);
    if (pts.length === 4) {
      x.strokeStyle = '#fff4d0'; x.lineWidth = 2; x.beginPath();
      pts.forEach((p, n) => { const px = (p.x + N / 2) * s, py = (p.z + N / 2) * s; n ? x.lineTo(px, py) : x.moveTo(px, py); });
      x.closePath(); x.stroke();
    }
  }
}
