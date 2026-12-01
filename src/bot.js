// 自动玩家：只用玩家能用的指令（建造 / 拆除 / 商队设定），按看得到的信息做决定。用于自动验收和「AI 自动经营」演示。
import { BUILDINGS, LABOR_REACH, HOUSE_LEVELS, FENGSHUI_L3, FENGSHUI_L4, FENGSHUI_L5, FENGSHUI_L6, FENGSHUI_L7, N, T_WATER } from './config.js';
import { fengshuiPreview } from './fsview.js';

// 装饰：按预览算出的风水增益挑种类和位置
const DECOS = ['bamboo', 'pond', 'rockery', 'lions', 'archway'];
const GOOD = { pottery: '陶器', silk: '丝绸', stone: '石料', wood: '木料' };
const FS_NEED = [0, 0, FENGSHUI_L3, FENGSHUI_L4, FENGSHUI_L5, FENGSHUI_L6, FENGSHUI_L7, 99];

const line = (i0, j0, i1, j1) => {
  const out = [];
  const di = Math.sign(i1 - i0), dj = Math.sign(j1 - j0);
  for (let i = i0, j = j0; ; i += di, j += dj) { out.push([i, j]); if (i === i1 && j === j1) break; }
  return out;
};

// 街道规划：住宅沿东西向街道两侧，中间隔行留给水井与园林；作坊区在东边河岸
const STREETS = [
  { name: '官道西段', tiles: line(7, 24, 13, 24), housing: true },
  { name: '北街', tiles: line(6, 20, 21, 20), housing: true },
  { name: '西巷', tiles: line(6, 19, 6, 33), housing: false },
  { name: '西环路', tiles: line(3, 25, 3, 40), housing: false },
  { name: '南街', tiles: line(4, 28, 21, 28), housing: true, via: '西环路' },
  { name: '中巷', tiles: line(22, 19, 22, 33), housing: false },
  { name: '南二街', tiles: line(4, 32, 21, 32), housing: true, via: '西环路' },
  { name: '东大街', tiles: line(27, 24, 35, 24), housing: false },
  { name: '作坊巷', tiles: line(29, 18, 29, 30), housing: false },
  { name: '北二街', tiles: line(7, 16, 21, 16), housing: true },
  { name: '北巷', tiles: line(14, 16, 14, 18), housing: false },
  // 后期：南边林地开出工人街区（大宅人家出工少，要靠小户补劳力）
  { name: '南三街', tiles: line(4, 36, 21, 36), housing: true, via: '西环路' },
  { name: '南四街', tiles: line(4, 40, 21, 40), housing: true, via: '西环路' },
  // 地图扩大后：往南的新地再开三条街（劳力不够时招人）
  { name: '西环路南段', tiles: line(3, 41, 3, 53), housing: false, via: '西环路' },
  { name: '南五街', tiles: line(4, 44, 21, 44), housing: true, via: '西环路南段' },
  { name: '南六街', tiles: line(4, 48, 21, 48), housing: true, via: '西环路南段' },
  { name: '南七街', tiles: line(4, 52, 21, 52), housing: true, via: '西环路南段' },
  // 后期：沿山脚的山前街（茶园、漆林、牧场），河西岸的河滨路（渔坊）
  { name: '北山路', tiles: line(26, 23, 26, 10), housing: false },
  { name: '山前街', tiles: line(15, 10, 38, 10), housing: false },
  { name: '河滨路', tiles: line(36, 11, 36, 20), housing: false },
];

export class Bot {
  constructor(sim, log = () => {}) {
    this.s = sim; this.w = sim.w; this.log = log;
    this.hungry = new Map();     // 民居 id → 连续缺粮的次数
    this.faithless = new Map();
    this.funless = new Map();
    this.eduless = new Map();
    this.operaless = new Map();
    this.unwell = new Map();
    this.untaxed = new Map();
    this.builtStreets = new Set();
    this.steps = 0;
  }

  // ---------- 基础 ----------
  // 头两年手头留多些（冬天田里不长，税还少）
  can(cost, reserve = this.s.t < 26 ? 600 : 250) { return this.s.money - cost >= reserve; }
  place(kind, i, j, why) {
    const r = this.s.apply(kind, [[i, j]]);
    if (r.placed) this.log(`建${BUILDINGS[kind].name}（${i},${j}）${why ? '：' + why : ''}`);
    return r.placed > 0;
  }
  B(type) { return [...this.w.buildings.values()].filter(b => b.type === type); }
  get houses() { return this.B('house'); }
  fits(kind, i, j) {
    if (!this.w.canPlace(kind, i, j).ok) return false;
    // 规划好的街道留出来，别让祠庙、税课司之类先占了路线
    this.planned ||= new Set(STREETS.flatMap(st => st.tiles.map(([x, y]) => this.w.idx(x, y))));
    if (kind !== 'road' && !BUILDINGS[kind].monument && this.w.footprint(i, j, BUILDINGS[kind].size).some(([x, y]) => this.planned.has(this.w.idx(x, y)))) return false;   // 最后的大工程不管没修的街道规划
    // 有工人的建筑：要在平民宅 40 步上工路程以内，不然招不到工
    if (BUILDINGS[kind].workers && this.houses.some(h => !h.elite && h.pop > 0) && this.s.laborSteps({ i, j, size: BUILDINGS[kind].size }) > LABOR_REACH - 4) return false;
    // 矿脉留给铁矿
    if (kind !== 'mine' && kind !== 'road' && this.w.footprint(i, j, BUILDINGS[kind].size).some(([x, y]) => this.w.ore[this.w.idx(x, y)])) return false;
    return true;
  }
  roadOK(kind, i, j) {
    if (kind === 'well' || kind === 'garden' || kind === 'levee' || BUILDINGS[kind].deco) return true;
    const b = { i, j, size: BUILDINGS[kind].size, type: kind };
    return this.w.roadsNear(b, kind === 'house' ? 2 : 1).some(k => this.w.reach[k]);
  }
  // 以 (ai,aj) 为中心一圈圈往外找空地
  findSpot(kind, ai, aj, maxR, pred = () => true) {
    const size = BUILDINGS[kind].size, off = Math.floor((size - 1) / 2);
    for (let r = 0; r <= maxR; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const i = ai + dx - off, j = aj + dy - off;
      if (this.fits(kind, i, j) && this.roadOK(kind, i, j) && pred(i, j)) return [i, j];
    }
    return null;
  }
  build(kind, ai, aj, maxR, why, pred) {
    if (!this.can(BUILDINGS[kind].cost)) return false;
    let spot = this.findSpot(kind, ai, aj, maxR, pred);
    // 原定的地方招不到工、也没空地：不挑地形的作坊就挪到城里平民宅附近
    const d = BUILDINGS[kind];
    if (!spot && !pred && d.workers && !d.nearMountain && !d.nearWater && !d.onOre && !d.nearForest && !d.monument) {
      const [ci, cj] = this.centroid(this.houses.filter(h => !h.elite && h.pop > 0));
      spot = this.findSpot(kind, ci, cj, 16);
    }
    return spot ? this.place(kind, spot[0], spot[1], why) : false;
  }
  centroid(list) {
    if (!list.length) return [12, 24];
    let x = 0, y = 0; for (const b of list) { x += b.i; y += b.j; }
    return [Math.round(x / list.length), Math.round(y / list.length)];
  }
  isFrontage(i, j) { // 紧挨街道的格子留给民居与作坊
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + dx, y = j + dy; if (this.w.inside(x, y) && this.w.road[this.w.idx(x, y)]) return true; }
    return false;
  }

  ensureStreet(st) {
    const todo = st.tiles.filter(([i, j]) => this.w.inside(i, j) && !this.w.road[this.w.idx(i, j)] && this.fits('road', i, j));
    if (!todo.length) { this.builtStreets.add(st.name); return true; }
    const cost = todo.length * 6;
    if (!this.can(cost, 300)) return false;
    this.s.apply('road', todo);
    this.builtStreets.add(st.name);
    this.log(`修${st.name}（${todo.length} 格）`);
    return true;
  }

  // ---------- 各项决策 ----------
  step() {
    const s = this.s;
    if (s.over || s.won) return;
    this.steps++;
    const savingForGoal = s.stage === 2 && s.goalsDone.has('pop3') && s.goalsDone.has('l5') && s.money > 6000;
    this.clearRuins();
    this.levees();
    this.trade();
    if (savingForGoal) return; // 只差攒钱：不再花钱
    this.food();
    this.water();
    this.housing();
    this.eliteHousing();
    this.markets();
    this.religionAndFun();
    this.taxAndPolice();
    this.health();
    this.fengshui();
    this.industry();
    this.manageLabor();
    this.provisions();
    this.luxury();
    this.ironAndWine();
    this.monuments();
    this.culture();
    this.decorate();
    this.safety();
  }

  clearRuins() {
    for (const r of this.B('ruin')) {
      if (!this.can(2 * r.size * r.size, 150)) return;
      this.s.apply('clear', this.w.footprint(r.i, r.j, r.size));
      this.log(`清理废墟（${r.i},${r.j}）`);
    }
  }

  levees() {
    const s = this.s;
    if (!s.floodComing) return;
    const threatened = [...this.w.buildings.values()].filter(b => b.type !== 'ruin' && b.type !== 'levee' && this.w.inFloodZone(b));
    for (const b of threatened.slice(0, 6)) {
      if (!this.w.inFloodZone(b)) continue; // 前面修的堤可能已经护住了
      const spot = this.findSpot('levee', b.i, b.j, 4);
      if (spot && this.can(BUILDINGS.levee.cost, 100)) { this.place('levee', spot[0], spot[1], '汛期将至'); this.w.recomputeAll(); }
    }
  }

  food() {
    const s = this.s, A = s.avgStats(3);
    const farms = [...this.B('farm'), ...this.B('paddy'), ...this.B('wheatfield')];
    // 主食多样：兴业以后开稻田（河边）和麦田，大宅要两种、世家要三种
    if (s.stage >= 1 && this.pace('staple', 2)) {
      const pd = this.B('paddy').length, wf = this.B('wheatfield').length, pops = this.pops(4);
      const wantEach = s.stage >= 2 && pops > 600 ? 2 : 1;   // 一处就够凑出多样，大户多了再加
      if (pd < wantEach && (this.build('paddy', 32, 27, 10, '大宅要两种主食：种稻') || this.build('paddy', 33, 18, 12, '大宅要两种主食：种稻'))) return;
      if (s.stage >= 2 && wf < wantEach) { const [gi, gj] = this.granaryAnchor(); if (this.build('wheatfield', gi, gj - 4, 16, '世家要三种主食：种麦')) return; }
    }
    // 人吃的粮 + 猪圈禽舍的饲料粮
    const need = s.population * 0.35 * 1.25 + 25 + this.B('pigsty').length * 20 + this.B('coop').length * 6;
    const supply = farms.length * 60;
    if (supply < need && farms.length < 8) {
      const [gi, gj] = this.granaryAnchor();
      if (!this.build('farm', gi, gj - 4, 16, `粮食不够（月产约 ${Math.round(A.prod.food)}，月耗约 ${Math.round(A.cons.food)}）`)) {
        this.ensureStreet(STREETS.find(t => t.name === '北街'));
      }
    }
    const granaries = this.B('granary');
    const fullOrStuck = granaries.every(g => g.food > 700) || farms.some(f => f.icon === '满仓');
    if (granaries.length < Math.ceil(farms.length / 3) || (fullOrStuck && granaries.length < 4)) {
      const [ci, cj] = this.centroid(farms);
      this.build('granary', ci, cj + 2, 10, '粮仓不够');
    }
  }
  granaryAnchor() { const g = this.B('granary')[0]; return g ? [g.i, g.j] : [15, 25]; }

  water() {
    let n = 0;
    for (const h of this.houses) {
      if (n >= 3) break;
      const k = this.w.idx(h.i, h.j);
      if (this.w.water[k]) continue;
      if (this.build('well', h.i, h.j, 2, '民居缺水', (i, j) => !this.isFrontage(i, j))
        || this.build('well', h.i, h.j, 2, '民居缺水')) n++;
    }
  }

  housing() {
    const s = this.s, hs = this.houses.filter(h => !h.elite);   // 只算平民宅：宅邸地等的是富户，不出工
    const lots = hs.filter(h => h.level === 0).length;
    const vacancy = hs.reduce((a, h) => a + (h.level ? HOUSE_LEVELS[h.level].cap - h.pop : 0), 0);
    // 第三阶段以后要给新产业留出劳力富余
    const short = s.demand + (s.stage >= 3 ? 30 : 0) > s.workforce;
    const wantPop = s.stage >= 4 ? 1250 : s.stage >= 3 ? 1000 : s.stage >= 2 ? 700 : s.stage >= 1 ? 420 : 190;
    if (lots >= 4 || (vacancy > 20 && !short)) return;
    if (s.population > wantPop && !short) return;
    this.addLots(6);
  }
  // 宅邸：有了府邸以后，在风水好、有水的地方划宅邸招富户；没有够好的地方就先种园林、挖池塘
  eliteHousing() {
    const s = this.s, W = this.w;
    if (s.stage < 1 || !this.houses.some(h => !h.elite && h.level >= 4)) return;
    const elites = this.houses.filter(h => h.elite);
    const want = [0, 4, 9, 14, 18][Math.min(4, s.stage)];
    if (elites.length >= want || elites.filter(h => h.level === 0).length >= 2 || !this.pace('elite', 1)) return;
    let best = null;
    for (let j = 0; j < W.N; j++) for (let i = 0; i < 26; i++) {
      const k = W.idx(i, j);
      if (!W.water[k] || W.fengshui[k] < FENGSHUI_L5 - 1.2) continue;
      if (!this.fits('house', i, j) || !this.roadOK('house', i, j)) continue;
      if (!best || W.fengshui[k] > best.fs) best = { i, j, fs: W.fengshui[k] };
    }
    if (!best) return;
    if (best.fs >= FENGSHUI_L5 + 0.4) { if (this.can(BUILDINGS.manor.cost, 400)) this.place('manor', best.i, best.j, `风水 ${best.fs.toFixed(1)}，招富户`); return; }
    // 风水差一点：旁边种园林或挖池塘
    for (const kind of ['pond', 'garden']) {
      if (!this.can(BUILDINGS[kind].cost, 400)) continue;
      const spot = this.findSpot(kind, best.i, best.j, 2, (i, j) => !this.isFrontage(i, j) && !(i === best.i && j === best.j));
      if (spot && this.place(kind, spot[0], spot[1], `给宅邸地提风水（${best.fs.toFixed(1)}）`)) { W.recomputeAll(); return; }
    }
  }

  addLots(n) {
    for (const st of STREETS) {
      if (!st.housing) continue;
      if (st.via && !this.street(st.via)) return;
      if (!this.builtStreets.has(st.name) && !this.ensureStreet(st)) return;
      const spots = [];
      for (const [i, j] of st.tiles) for (const d of [-1, 1]) {
        const x = st.tiles[0][1] === st.tiles[1][1] ? i : i + d, y = st.tiles[0][1] === st.tiles[1][1] ? j + d : j;
        if (x > 24) continue; // 东边留给作坊
        if (this.fits('house', x, y) && this.roadOK('house', x, y)) spots.push([x, y]);
      }
      if (!spots.length) continue;
      const take = spots.slice(0, n);
      if (!this.can(take.length * 12, 200)) return;
      const r = this.s.apply('house', take);
      if (r.placed) { this.log(`在${st.name}划出 ${r.placed} 块宅地`); return; }
    }
  }

  markets() {
    const s = this.s, hs = this.houses.filter(h => h.level > 0);
    for (const h of hs) this.hungry.set(h.id, h.food + (h.rice || 0) + (h.wheat || 0) <= 0 ? (this.hungry.get(h.id) || 0) + 1 : 0);
    const starving = hs.filter(h => (this.hungry.get(h.id) || 0) >= 4);
    const markets = this.B('market');
    const want = Math.max(1, Math.ceil(hs.length / 16));
    const anyStock = markets.some(m => m.stock.food > 40);
    if (markets.length < want || (starving.length >= 3 && anyStock && markets.length < 5)) {
      const [ci, cj] = this.centroid(starving.length >= 3 ? starving : hs);
      if (this.build('market', ci, cj, 8, starving.length >= 3 ? `${starving.length} 户久未买到粮` : '民居多了')) starving.forEach(h => this.hungry.set(h.id, 0));
    }
  }

  religionAndFun() {
    const s = this.s, hs = this.houses;
    const temples = this.B('temple'), teas = this.B('teahouse');
    if (!temples.length && hs.length >= 8) { const [ci, cj] = this.centroid(hs); this.build('temple', ci, cj + 3, 10, '百姓需要祭祀'); return; }
    for (const h of hs) {
      this.faithless.set(h.id, h.level >= 2 && !h.faith ? (this.faithless.get(h.id) || 0) + 1 : 0);
      this.funless.set(h.id, h.level >= 3 && !h.fun ? (this.funless.get(h.id) || 0) + 1 : 0);
    }
    const noFaith = hs.filter(h => (this.faithless.get(h.id) || 0) >= 6);
    if (noFaith.length >= 4 && temples.length < Math.ceil(hs.length / 18) + 1) {
      const [ci, cj] = this.centroid(noFaith);
      if (this.build('temple', ci, cj, 8, `${noFaith.length} 户缺祭祀`)) noFaith.forEach(h => this.faithless.set(h.id, 0));
    }
    const l3 = hs.filter(h => h.level >= 3);
    if (s.stage >= 1 && l3.length >= 2) {
      const noFun = hs.filter(h => (this.funless.get(h.id) || 0) >= 6);
      if (!teas.length || (noFun.length >= 4 && teas.length < Math.ceil(hs.length / 18) + 1)) {
        const [ci, cj] = this.centroid(teas.length ? noFun : l3);
        if (this.build('teahouse', ci, cj, 8, teas.length ? `${noFun.length} 户缺娱乐` : '宅院要听书')) noFun.forEach(h => this.funless.set(h.id, 0));
      }
    }
  }

  // 税课司：税吏走不到的人家只交四成税；巡检司：瓦舍以上的人家第二年起招贼
  taxAndPolice() {
    const s = this.s, hs = this.houses.filter(h => h.level > 0);
    for (const h of hs) this.untaxed.set(h.id, h.taxUntil <= s.t ? (this.untaxed.get(h.id) || 0) + 1 : 0);
    const tx = this.B('taxoffice'), po = this.B('police');
    const missed = hs.filter(h => (this.untaxed.get(h.id) || 0) >= 6);
    if ((!tx.length && hs.length >= 8) || (missed.length >= 4 && tx.length < Math.ceil(hs.length / 20) + 1 && tx.every(t => t.staff > 0))) {
      const [ci, cj] = this.centroid(tx.length ? missed : hs);
      if (this.build('taxoffice', ci, cj, 8, tx.length ? `${missed.length} 户税吏没登门` : '派税吏收税')) { missed.forEach(h => this.untaxed.set(h.id, 0)); return; }
    }
    if (s.year < 2) return;
    const risky = hs.filter(h => h.crime > 50 || h.robbedUntil > s.t);
    if ((!po.length && hs.some(h => h.level >= 2)) || (risky.length >= 4 && po.length < Math.ceil(hs.length / 22) + 1 && po.every(p => p.staff > 0))) {
      const [ci, cj] = this.centroid(risky.length ? risky : hs);
      this.build('police', ci, cj, 8, risky.length ? `${risky.length} 户招了贼` : '防盗贼');
    }
  }

  // 药圃 → 药铺：第三年起会闹疫病；府邸要郎中照看才能升大宅
  health() {
    const s = this.s, hs = this.houses.filter(h => h.level > 0);
    const needed = s.year >= 3 && s.population >= 150 || hs.some(h => h.level >= 4);
    if (!needed) return;
    for (const h of hs) this.unwell.set(h.id, h.ill || (h.level >= 4 && !h.health) ? (this.unwell.get(h.id) || 0) + 1 : 0);
    const ap = this.B('apothecary'), hb = this.B('herbs');
    if (hb.length < Math.max(1, Math.ceil(ap.length / 2))) {
      for (const [ai, aj] of [[24, 30], [24, 20], [10, 13]]) if (this.build('herbs', ai, aj, 10, ap.length ? '药铺缺草药' : '药铺要草药')) return;
    }
    const sick = hs.filter(h => (this.unwell.get(h.id) || 0) >= 6 || h.ill);
    if (!ap.length || (sick.length >= 3 && ap.length < Math.ceil(hs.length / 20) + 1 && ap.every(a => a.staff > 0))) {
      const [ci, cj] = this.centroid(ap.length ? sick : hs);
      if (this.build('apothecary', ci, cj, 8, ap.length ? `${sick.length} 户缺郎中照看` : '防疫病，府邸要郎中')) sick.forEach(h => this.unwell.set(h.id, 0));
    }
  }

  // 冶铁、酿酒：不是升级条件，但瓦舍有铁器、府邸有酒都多交税，商队也收
  ironAndWine() {
    const s = this.s;
    if (s.stage < 3 || !this.B('lumber').length) return;
    if (!this.street('北山路') || !this.street('山前街')) return;
    if (!this.pace('ironwine', 1.5)) return;
    const n = t => this.B(t).length, ok = k => this.affordJobs(k);
    // 石料：牌坊、宝塔、假山、石狮都要
    if (n('quarry') < 1 + (s.storageStock('stone') < 30 && s.money > 4000 ? 1 : 0) && n('quarry') < 2 && (ok('quarry') || !n('quarry')) && this.build('quarry', 21, 9, 12, '修牌坊宝塔要石料')) return;
    const ironT = this.pops(2) * 0.012 * 1.3 + 4, wineT = this.pops(4) * 0.03 * 1.3 + 4;
    if (n('mine') < Math.max(1, n('smithy')) && n('mine') < 2 && ok('mine') && this.build('mine', 30, 8, 14, '冶铁坊要矿石')) return;
    if (n('smithy') < Math.min(2, Math.ceil(ironT / 8)) && n('mine') && ok('smithy') && this.build('smithy', 34, 12, 10, `铁器目标 ${Math.round(ironT)}/月`)) return;
    // 铁匠铺：铁器有富余就打工具，作坊产出多两成
    if (n('smithy') && !n('toolsmith') && s.storageStock('iron') > 20 && ok('toolsmith') && this.build('toolsmith', 30, 20, 12, '打工具，作坊干活快')) return;
    // 马场：草场有富余就养马，推车换马车
    if (n('meadow') && !n('stable') && ok('stable') && this.build('stable', 33, 9, 12, '养马换马车')) return;
    // 冶铁坊也吃木料：每座多配半个伐木场
    if (n('smithy') && n('lumber') < 1 + Math.ceil(n('smithy') / 2) && ok('lumber')) {
      for (const [ai, aj] of [[17, 11], [12, 35], [24, 34], [8, 12]]) if (this.build('lumber', ai, aj, 10, '冶铁坊缺木料')) return;
    }
    if (n('brewery') < Math.min(2, Math.ceil(wineT / 10)) && ok('brewery') && this.build('brewery', 20, 14, 12, `米酒目标 ${Math.round(wineT)}/月`)) return;
  }

  // 第五阶段：建鼓楼（材料：石料、木料、铁器），码头的漕船多做买卖
  monuments() {
    const s = this.s;
    if (s.stage < 2) return;
    if (!this.B('dock').length && s.money > 3000 && this.affordJobs('dock')) { if (this.build('dock', 33, 22, 10, '漕船做买卖')) return; }
    if (s.stage < 4) return;
    const dt = this.B('drumtower')[0];
    if (!dt) {
      if (!this.can(BUILDINGS.drumtower.cost, 800)) return;
      const [ci, cj] = this.centroid(this.houses.filter(h => h.level >= 5));
      if (this.build('drumtower', ci, cj, 8, '千秋之志：建鼓楼') || this.build('drumtower', 24, 20, 12, '千秋之志：建鼓楼') || this.makeRoom('drumtower', ci, cj)
        || this.build('drumtower', 13, 44, 26, '千秋之志：建鼓楼（城里没地方，往南边新地找）')) return;
      // 再找不到：以平民宅为中心往外大范围找（要在工人走得到的地方）
      const [hi, hj] = this.centroid(this.houses.filter(h => !h.elite && h.pop > 0));
      if (this.build('drumtower', hi, hj, 34, '千秋之志：建鼓楼（往外找）')) return;
      return;
    }
    // 进口的货卸不下（货栈满了）：再建货栈
    const stuck = [...this.B('tradepost'), ...this.B('dock')].some(b => b.icon === '满仓' || Object.values(b.out).some(v => v >= 1));
    if (stuck && this.B('warehouse').length < 7 && this.pace('wh5', 2) && this.build('warehouse', 27, 26, 12, '进口的货卸不下')) return;
    // 缺什么料就多建一处出料的地方
    if (dt.stage < 3 && this.pace('monument', 2)) {
      const need = s.monumentNeed(dt), have = g => s.storageStock(g);
      // 缺铁：先开矿（不等劳力富余，大工程优先）
      if (need.iron > have('iron') && !this.B('mine').length && this.can(BUILDINGS.mine.cost, 300) && this.build('mine', 30, 8, 14, '鼓楼要铁器')) return;
      if (need.iron > have('iron') && this.B('mine').length && !this.B('smithy').length && (this.build('smithy', 34, 12, 12, '鼓楼要铁器') || this.build('smithy', 30, 16, 22, '鼓楼要铁器'))) return;
      if (need.wood > have('wood') && this.B('lumber').length < 4 && this.affordJobs('lumber')) for (const [ai, aj] of [[12, 35], [24, 34], [8, 12], [17, 11]]) if (this.build('lumber', ai, aj, 10, '鼓楼要木料')) return;
      if (need.stone > have('stone') && this.B('quarry').length < 3 && (this.affordJobs('quarry') || !this.B('quarry').length)) { if (this.build('quarry', 21, 9, 14, '鼓楼要石料') || this.build('quarry', 12, 60, 14, '鼓楼要石料（南山）')) return; }
      if (need.iron > have('iron') && this.B('smithy').length < 3 && this.B('mine').length && this.affordJobs('smithy')) this.build('smithy', 34, 12, 12, '鼓楼要铁器');
    }
  }

  fengshui() {
    let n = 0;
    for (const h of this.houses) {
      if (n >= 2) break;
      if (h.level < 2) continue;
      const need = h.level === 2 ? FENGSHUI_L3 : h.level === 3 ? FENGSHUI_L4 : h.level === 4 ? FENGSHUI_L5 : 0;
      if (!need || h.fs >= need + 0.2) continue;
      if (h.level >= 3 && this.s.stage < 1) continue;
      if (this.build('garden', h.i, h.j, 2, `风水不足（${h.fs.toFixed(1)} < ${need}）`, (i, j) => !this.isFrontage(i, j))) { n++; this.w.recomputeAll(); }
    }
  }

  industry() {
    const s = this.s;
    if (s.stage < 1 && s.population < 130) return;
    if (!this.builtStreets.has('东大街') && !this.ensureStreet(STREETS.find(t => t.name === '东大街'))) return;
    // 早早把北山路修好，免得被农田占了路线
    if (!this.builtStreets.has('北山路')) this.ensureStreet(STREETS.find(t => t.name === '北山路'));
    if (!this.B('kiln').length && this.build('kiln', 33, 25, 8, '烧陶')) return;
    if (!this.B('warehouse').length && this.build('warehouse', 27, 22, 10, '存放陶器丝绸')) return;
    if (!this.builtStreets.has('作坊巷') && !this.ensureStreet(STREETS.find(t => t.name === '作坊巷'))) return;
    if (!this.B('mulberry').length && this.build('mulberry', 30, 19, 10, '种桑养蚕')) return;
    if (!this.B('silk').length && this.build('silk', 30, 27, 10, '缫丝织绸')) return;
    // 按目标与消耗定产能：一座窑约 13 陶/月，一座丝坊约 11 丝/月（配一片桑园）
    const A = s.avgStats(3);
    const rich3 = this.houses.filter(h => h.level >= 3).reduce((a, h) => a + h.pop, 0);
    const rich4 = this.houses.filter(h => h.level >= 4).reduce((a, h) => a + h.pop, 0);
    const exportPush = s.stage === 2 && !s.goalsDone.has('trade') ? 22 : 0; // 为商队多烧一窑
    const potTarget = Math.max(s.stage === 1 ? 28 : 0, rich3 * 0.05 * 1.3 + 4) + exportPush;
    const silkTarget = Math.max(s.stage === 1 ? 18 : 0, rich4 * 0.04 * 1.3 + 4);
    const kilns = this.B('kiln').length, silks = this.B('silk').length, muls = this.B('mulberry').length;
    if (kilns < Math.min(6, Math.ceil(potTarget / 12)) && (this.build('kiln', 32, 22 + kilns * 2, 10, `陶器目标 ${Math.round(potTarget)}/月`) || this.build('kiln', 30, 29, 12, `陶器目标 ${Math.round(potTarget)}/月`))) return;
    if (muls < silks && (this.build('mulberry', 30, 19, 10, '给丝坊供蚕茧') || this.build('mulberry', 25, 18, 14, '给丝坊供蚕茧'))) return;
    if (silks < Math.min(4, Math.ceil(silkTarget / 10)) && (this.build('silk', 30, 27, 10, `丝绸目标 ${Math.round(silkTarget)}/月`) || this.build('silk', 24, 30, 14, `丝绸目标 ${Math.round(silkTarget)}/月`))) return;
    const whs = this.B('warehouse');
    if (whs.length < 3 && whs.every(w => w.goods.pottery + w.goods.silk > 300)) this.build('warehouse', 27, 26, 10, '货栈快满了');
  }

  // 节奏：同一类事每隔几个月才做一次；新产业要等收支为正、劳力有富余
  pace(key, months) { const t = this.s.t; if (t - (this.last?.[key] ?? -99) < months) return false; (this.last ||= {})[key] = t; return true; }
  affordJobs(kind) {
    const s = this.s, w = BUILDINGS[kind].workers || 0;
    return s.lastTax > 30 && s.money > 1500 && s.workforce - s.demand >= Math.ceil(w * 0.6);
  }
  // 劳力紧张时，把库存过剩的作坊停掉一半（玩家同样可以在详情里调工人），库存降下来再复工
  manageLabor() {
    const s = this.s;
    if (s.stage < 3) return;
    const short = s.demand > s.workforce;
    for (const [types, good, hi, lo] of [[['kiln'], 'pottery', 150, 60], [['silk', 'mulberry'], 'silk', 120, 40], [['quarry'], 'stone', 260, 120], [['lumber'], 'wood', 280, 120]]) {
      const stock = s.storageStock(good);
      for (const t of types) {
        const list = this.B(t).sort((a, b) => a.id - b.id);
        if (short && stock > hi) list.slice(Math.ceil(list.length / 2)).forEach(b => { if (b.want !== 0) { s.setWorkers(b, 0); this.log(`${BUILDINGS[t].name}（${b.i},${b.j}）停工：${GOOD[good]}积压，劳力让给别处`); } });
        else if (stock < lo || !short) list.forEach(b => { if (b.want === 0) s.setWorkers(b, s.maxWorkers(b)); });
      }
    }
  }

  street(name) { return this.builtStreets.has(name) || this.ensureStreet(STREETS.find(t => t.name === name)); }
  pops(minLevel) { return this.houses.filter(h => h.level >= minLevel).reduce((a, h) => a + h.pop, 0); }

  // 副食：宅院以上的人家吃鱼肉，多交税；园第要一种，世家两种
  provisions() {
    const s = this.s;
    if (s.stage < 3) return;
    if (!this.street('北山路') || !this.street('山前街')) return;
    // 每种副食的目标月产；鱼、奶（牧场配草场）、蛋（禽舍）、肉（猪圈）轮着建
    const want = this.pops(3) * 0.04 * 1.25 + 4;
    const n = t => this.B(t).length;
    if (!this.pace('side', 1)) return;
    if (n('fishery') < Math.min(3, Math.ceil(want / 24)) && this.affordJobs('fishery')) {
      if (this.street('河滨路') && this.build('fishery', 37, 12 + n('fishery') * 2, 8, `鱼不够（目标 ${Math.round(want)}/月）`)) return;
    }
    if (n('meadow') < Math.ceil(n('pasture') * 0.6) + (n('pasture') ? 0 : 1) && this.affordJobs('meadow') && this.build('meadow', 31, 8, 12, '牧场要草料')) return;
    if (n('pasture') < Math.min(3, Math.ceil(want / 28)) && n('meadow') && this.affordJobs('pasture') && this.build('pasture', 33, 12, 10, `奶不够（目标 ${Math.round(want)}/月）`)) return;
    if (n('coop') < Math.min(3, Math.ceil(want / 35)) && this.affordJobs('coop') && this.build('coop', 24, 13, 10, `蛋不够（目标 ${Math.round(want)}/月）`)) return;
    if (n('pigsty') < Math.min(3, Math.ceil(want / 30)) && this.affordJobs('pigsty') && this.build('pigsty', 31, 13, 10, `肉不够（目标 ${Math.round(want)}/月）`)) return;
    // 牧场的羊毛：每两座牧场配一座纺织坊
    if (n('pasture') && n('textile') < Math.ceil(n('pasture') / 2) && this.affordJobs('textile') && this.build('textile', 27, 14, 10, '牧场的羊毛要纺成毛布')) return;
  }

  // 茶与漆器：大宅以上要用，园第的条件
  luxury() {
    const s = this.s;
    if (s.stage < 3) return;
    if (!this.street('北山路') || !this.street('山前街')) return;
    if (!this.pace('luxury', 0.8)) return;
    // 第一座总是要建（园第离不开茶和漆器），再多的等劳力有富余
    const ok = k => this.affordJobs(k) || !this.B(k).length;
    const rich = this.pops(5);
    const teaT = rich * 0.03 * 1.3 + 4, lacT = rich * 0.012 * 1.3 + 3;
    const tg = this.B('teagarden').length, gr = this.B('grove').length, lq = this.B('lacquer').length;
    if (tg < Math.min(5, Math.ceil(teaT / 14)) && tg <= lq && ok('teagarden') && this.build('teagarden', 28, 8, 12, `茶叶目标 ${Math.round(teaT)}/月`)) return;
    // 漆坊要木料做木胎：先在林边建伐木场
    if (!this.B('lumber').length && ok('lumber')) {
      for (const [ai, aj] of [[17, 11], [12, 35], [24, 34]]) if (this.build('lumber', ai, aj, 10, '漆坊要木料')) return;
    }
    if (gr < lq + 1 && ok('grove') && this.build('grove', 18, 12, 10, '给漆坊供生漆')) return;
    if (lq < Math.min(4, Math.ceil(lacT / 7)) && gr > lq && ok('lacquer') && this.build('lacquer', 22, 12, 10, `漆器目标 ${Math.round(lacT)}/月`)) return;
    const whs = this.B('warehouse');
    if (whs.length < 4 && whs.every(w => Object.values(w.goods).reduce((a, c) => a + c, 0) > 300)) { this.build('warehouse', 30, 12, 10, '货栈快满了'); return; }
    // 离货栈太远的集市，就近再建一座货栈，免得挑夫来回跑断腿
    const far = this.B('market').find(m => !whs.some(w => Math.hypot(w.i - m.i, w.j - m.j) < 12));
    if (far && whs.length < 5) this.build('warehouse', far.i, far.j, 8, '集市离货栈太远');
  }

  // 书院（园第）、戏楼（世家）
  culture() {
    const s = this.s, hs = this.houses;
    if (s.stage < 3) return;
    const l5 = hs.filter(h => h.level >= 5), l6 = hs.filter(h => h.level >= 6);
    for (const h of hs) {
      this.eduless.set(h.id, h.level >= 5 && !h.edu ? (this.eduless.get(h.id) || 0) + 1 : 0);
      this.operaless.set(h.id, h.level >= 6 && !h.opera ? (this.operaless.get(h.id) || 0) + 1 : 0);
    }
    const ac = this.B('academy'), op = this.B('opera');
    const noEdu = hs.filter(h => (this.eduless.get(h.id) || 0) >= 6);
    const staffed = list => list.every(b => b.staff > 0);
    if (l5.length && (!ac.length || (noEdu.length >= 4 && ac.length < 4 && staffed(ac)))) {
      const [ci, cj] = this.centroid(ac.length ? noEdu : l5);
      const close = (i, j) => Math.hypot(i - ci, j - cj) <= 13;
      if (this.build('academy', ci, cj, 10, ac.length ? `${noEdu.length} 户缺教化` : '大宅子弟要读书') || this.build('academy', ci, cj, 14, '大宅子弟要读书（附近没空地，往外找）', close)
        || (this.can(BUILDINGS.academy.cost + 200, 600) && this.makeRoom('academy', ci, cj))) { noEdu.forEach(h => this.eduless.set(h.id, 0)); return; }
    }
    const noOp = hs.filter(h => (this.operaless.get(h.id) || 0) >= 6);
    if ((l6.length || (l5.length >= 6 && !op.length)) && (!op.length || (noOp.length >= 3 && op.length < 3 && staffed(op)))) {
      const [ci, cj] = this.centroid(op.length ? noOp : (l6.length ? l6 : l5));
      // 戏班只走三十几步：戏楼要建在园第附近，太远了演不到
      const close = (i, j) => Math.hypot(i - ci, j - cj) <= 13;
      if (this.build('opera', ci, cj, 10, op.length ? `${noOp.length} 户想看戏` : '园第要看戏') || this.build('opera', ci, cj, 14, '园第要看戏（附近没空地，往外找）', close)) noOp.forEach(h => this.operaless.set(h.id, 0));
      else if (this.can(BUILDINGS.opera.cost + 200, 600)) this.makeRoom('opera', ci, cj);
    }
  }

  // 附近没空地：拆掉一两件装饰或一块空宅地腾出 2×2 的地方（玩家也会这么做）
  makeRoom(kind, ci, cj) {
    const W = this.w, size = BUILDINGS[kind].size;
    // 可以拆的：装饰、园林、府邸以下的民居；按损失（民居等级之和）挑最便宜的地方
    const loss = b => BUILDINGS[b.type].deco || b.type === 'garden' ? 0.5 : b.type === 'house' && b.level <= 4 ? 1 + b.level : 99;
    let best = null;
    for (let j = cj - 7; j <= cj + 7; j++) for (let i = ci - 7; i <= ci + 7; i++) {
      const tiles = W.footprint(i, j, size);
      if (!tiles.every(([x, y]) => W.inside(x, y) && !W.road[W.idx(x, y)] && W.type[W.idx(x, y)] === 0)) continue;
      if (!this.roadOK(kind, i, j)) continue;
      const blockers = [...new Set(tiles.map(([x, y]) => W.buildingAt(x, y)).filter(Boolean))];
      if (!blockers.length || blockers.some(b => b.size > 1)) continue;
      const cost = blockers.reduce((a, b) => a + loss(b), 0) + Math.hypot(i - ci, j - cj) * 0.2;
      if (cost < 20 && (!best || cost < best.cost)) best = { i, j, blockers, cost };
    }
    if (!best) return false;
    for (const b of best.blockers) this.s.apply('clear', W.footprint(b.i, b.j, b.size));
    return this.place(kind, best.i, best.j, `拆了 ${best.blockers.map(b => this.s.nameOf(b)).join('、')} 腾地方`);
  }

  // 装饰：对风水还差一点的大宅、园第，试几种装饰和附近的空地，按「有用的风水增益 ÷ 造价」挑最划算的
  decorate() {
    const s = this.s;
    if (s.stage < 3) return;
    const targets = this.houses.filter(h => h.level >= 5 && h.level < 7 && h.fs < FS_NEED[h.level + 1] + 0.15);
    if (!targets.length || !this.can(60, 600)) return;
    targets.sort((a, b) => (FS_NEED[b.level + 1] - b.fs) - (FS_NEED[a.level + 1] - a.fs));
    let best = null;
    const tried = new Set();
    for (const h of targets.slice(0, 4)) {
      for (const kind of this.B('pagoda').length < 3 ? [...DECOS, 'pagoda'] : DECOS) {
        if (!this.can(BUILDINGS[kind].cost, 500) || s.storageStock('stone') < (BUILDINGS[kind].stone || 0)) continue;
        const R = kind === 'pagoda' ? 5 : 3;
        for (let y = h.j - R; y <= h.j + R; y++) for (let x = h.i - R; x <= h.i + R; x++) {
          const key = `${kind}${x},${y}`;
          if (tried.has(key)) continue; tried.add(key);
          if (!this.fits(kind, x, y) || this.isFrontage(x, y)) continue;
          const pv = fengshuiPreview(this.w, s, kind, x, y);
          if (pv.bad) continue;
          let gain = 0;
          for (const a of pv.affected) {
            const hh = a.h;
            if (hh.level < 3) continue;
            const goal = FS_NEED[Math.min(7, hh.level + 1)];
            const gap = Math.max(0, goal + 0.15 - hh.fs);
            gain += a.delta > 0 ? Math.min(a.delta, gap + 0.3) * (hh.level >= 5 ? 1 : 0.3) : a.delta * 2;
          }
          const score = gain / BUILDINGS[kind].cost;
          if (gain > 0.4 && (!best || score > best.score)) best = { kind, x, y, score, gain };
        }
      }
    }
    if (best && this.place(best.kind, best.x, best.y, `风水（预计 +${best.gain.toFixed(1)}）`)) this.w.recomputeAll();
  }

  safety() {
    const all = [...this.w.buildings.values()].filter(b => b.type !== 'ruin' && b.type !== 'levee');
    const fh = this.B('firehouse'), rp = this.B('repair');
    const risky = all.filter(b => b.fireRisk > 55 || b.burning);
    if ((all.length >= 15 && fh.length < Math.ceil(all.length / 24)) || (risky.length >= 4 && fh.length < Math.ceil(all.length / 14))) {
      const [ci, cj] = this.centroid(risky.length ? risky : all);
      this.build('firehouse', ci, cj, 8, risky.length ? `${risky.length} 处火险高` : '防火');
    }
    const shaky = all.filter(b => b.cond < 55);
    if ((all.length >= 20 && rp.length < Math.ceil(all.length / 26)) || (shaky.length >= 4 && rp.length < Math.ceil(all.length / 15))) {
      const [ci, cj] = this.centroid(shaky.length ? shaky : all);
      this.build('repair', ci, cj, 8, shaky.length ? `${shaky.length} 座房子失修` : '修缮');
    }
  }

  trade() {
    const s = this.s;
    if (s.stage < 1) return;
    if (!this.B('tradepost').length) {
      for (const [ai, aj] of [[3, 22], [3, 26], [16, 21], [24, 27]]) if (this.build('tradepost', ai, aj, 10, '与商队往来')) break;
      return;
    }
    // 出口多余的，进口缺的；贸易目标没完成时卖得更积极
    const T = s.trade, push = !s.goalsDone.has('trade');
    const pot = s.storageStock('pottery'), silk = s.storageStock('silk'), food = s.storageStock('food');
    T.pottery = pot > (push ? 50 : 140) ? { mode: 'export', keep: push ? 30 : 80 } : { mode: 'none', keep: 80 };
    const rich4 = this.houses.filter(h => h.level >= 4).length;
    T.silk = silk > (push ? 50 : 140) ? { mode: 'export', keep: push ? 30 : 80 } : rich4 >= 2 && s.avgStats(3).prod.silk < 8 ? { mode: 'import', keep: 40 } : { mode: 'none', keep: 60 };
    T.food = food > (push ? 500 : 900) ? { mode: 'export', keep: push ? 350 : 500 } : { mode: 'none', keep: 300 };
    // 茶、漆器、鱼肉：多了就卖；第四阶段自产不够时向商队进口补缺
    for (const g of ['rice', 'wheat']) { const have = s.storageStock(g); T[g] = have > 600 ? { mode: 'export', keep: 300 } : s.stage >= 2 && have < 30 && s.money > 2500 ? { mode: 'import', keep: 120 } : { mode: 'none', keep: 200 }; }
    for (const g of ['iron', 'wine', 'ore', 'herb']) { const have = s.storageStock(g); T[g] = have > 140 ? { mode: 'export', keep: 80 } : { mode: 'none', keep: 60 }; }
    // 大工程缺的料：向商队、漕船进口补上
    const mon = this.B('drumtower').find(b => b.stage < 3) || this.B('wenmiao').find(b => b.stage < 3);
    if (mon) for (const [g, n] of Object.entries(s.monumentNeed(mon))) if (s.storageStock(g) < n) T[g] = { mode: 'import', keep: Math.ceil(n) + 20 };
    for (const g of ['tea', 'lacquer', 'fish', 'meat', 'milk', 'egg', 'cloth', 'wool']) {
      const have = s.storageStock(g);
      T[g] = have > 160 ? { mode: 'export', keep: 100 }
        : g === 'wool' || g === 'cloth' ? { mode: 'none', keep: 60 }
        : s.stage >= 3 && s.money > 3000 && have < 40 && (['fish', 'meat', 'milk', 'egg'].includes(g) || this.B({ tea: 'teagarden', lacquer: 'lacquer' }[g]).length) ? { mode: 'import', keep: 90 }
        : { mode: 'none', keep: 60 };
    }
  }
}

export { STREETS };
void N; void T_WATER;
