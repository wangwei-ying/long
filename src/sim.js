// 城市模拟：建造花费、劳力、产业链（粮、蚕茧、丝绸、陶器）、步行者、移民、民居五级升降、阶段目标、存档
import {
  BUILDINGS, HOUSE_LEVELS, LOT_IMMIGRANTS, FOOD_PER_POP, FARM_MONTHS, FARM_YIELD,
  FAITH_MONTHS, FUN_MONTHS, FENGSHUI_L3, FENGSHUI_L4, FENGSHUI_L5, GOODS_PER_POP,
  MULBERRY_MONTHS, MULBERRY_YIELD, SILK_BATCH, SILK_MONTHS, KILN_MONTHS, KILN_YIELD,
  MONTH_SECONDS, MONTHS, START_MONEY, STAGES, WORK_SHARE, LABOR_PRIORITY, WAGE, UPKEEP, PRICE,
  FIRE_RATE, BURN_MONTHS, SPREAD_PER_MONTH, DECAY_RATE, FLOOD, TRADE, DEADLINE_YEARS, DEBT_LIMIT, DEBT_MONTHS,
  FENGSHUI_L6, FENGSHUI_L7, MAX_LEVEL, FOODS, SIDE_FOODS, WARES, ALL_GOODS, GOOD_NAME, SIDE_PER_POP, SIDE_SAVE, SIDE_TAX, WANT_FROM,
  FISH_MONTHS, FISH_YIELD, MEADOW_MONTHS, MEADOW_YIELD, HERDS, TEA_MONTHS, TEA_YIELD, GROVE_MONTHS, GROVE_YIELD,
  LACQUER_BATCH, LACQUER_MONTHS, LACQUER_OUT, LACQUER_WOOD, LUMBER_MONTHS, LUMBER_YIELD, SILK_OUT,
  EDU_MONTHS, OPERA_MONTHS, BLD_MAX_LEVEL, LV_MULT, UPGRADE, WEAVE_BATCH, WEAVE_MONTHS, CLOTH_OUT, BONUS_GOODS,
  MINE_MONTHS, MINE_YIELD, HERB_MONTHS, HERB_YIELD, SMELT_BATCH, SMELT_WOOD, SMELT_OUT, SMELT_MONTHS, BREW_BATCH, BREW_OUT, BREW_MONTHS,
  STAPLES, STAPLE_TAX, TAX_MONTHS, UNTAXED, CRIME, PADDY_MONTHS, PADDY_YIELD, WHEAT_MONTHS, WHEAT_YIELD,
  COMMON_MAX, ELITE_MIN, ELITE_GRACE, LABOR_CATS, LABOR_CAT_OF, LABOR_REACH, STALL_MONTHS,
  MONUMENTS, MONUMENT_HAULERS, MONUMENT_TRIP, DAY_SECONDS, WORK_START, WORK_END, NIGHT_SHIFT, NIGHT_WALKERS, PAVED_SPEED,
  HORSE_NEED, HORSE_SPEED, TOOL_WEAR, TOOL_BONUS, TOOL_IRON, TOOL_WOOD, TOOL_OUT, TOOL_MONTHS,
  SEASON_NAMES, seasonGrowth,
  PLAGUE, HEALTH_MONTHS, QUARRY_MONTHS, QUARRY_YIELD, FELL_PER_HARVEST, REGROW_MONTHS, FELL_RADIUS, BRIDGE_COST, BRIDGE_STONE, T_WATER, T_GRASS,
} from './config.js';

const SPEED = { hauler: 1.25, immigrant: 1.7, cart: 1.25, porter: 1.6, peddler: 1.5, priest: 1.3, teller: 1.35, scholar: 1.3, actor: 1.35, fireman: 2.4, watchman: 1.35, mason: 1.3, caravan: 1.15, doctor: 1.35, boat: 1.6, taxman: 1.35, constable: 1.4 };
// 每种货存在哪类建筑里：粮仓（粮鱼肉）、货栈（陶丝茶漆器），半成品直接进作坊
const STORE_OF = { rice: 'granary', wheat: 'granary', tools: 'warehouse', stone: 'warehouse', ore: 'smithy', herb: 'apothecary', iron: 'warehouse', wine: 'warehouse', wool: 'textile', cloth: 'warehouse', milk: 'granary', egg: 'granary', hay: 'pasture', food: 'granary', fish: 'granary', meat: 'granary', pottery: 'warehouse', silk: 'warehouse', tea: 'warehouse', lacquer: 'warehouse', wood: 'warehouse', cocoon: 'silk', sap: 'lacquer' };
const SILK_COCOON_CAP = 120, KILN_OUT_CAP = 60, SAP_CAP = 120, WOOD_CAP = 30, FEED_CAP = 60, ORE_CAP = 120, GRAIN_CAP = 90;
// 半成品存在作坊的哪个字段里
const FIELD = { cocoon: 'cocoon', hay: 'feed', wool: 'wool', sap: 'sap', ore: 'ore', herb: 'herb', wood: 'wood' };
// 作坊的工艺：原料字段、每批用量、断料时的说明；产出；运工去哪取料
const CRAFTS = {
  smithy: { ins: [['ore', SMELT_BATCH, '等待铁矿送来矿石'], ['wood', SMELT_WOOD, '缺木料（伐木场 → 货栈，运工去取）']], out: 'iron', n: SMELT_OUT, months: SMELT_MONTHS, busy: '炉火正旺，打制铁器', slow: '人手不足，炉火不旺', full: '铁器' },
  brewery: { ins: [['grain', BREW_BATCH, '缺粮（运工去粮仓拉）']], out: 'wine', n: BREW_OUT, months: BREW_MONTHS, busy: '蒸粮发酵，酿酒中', slow: '人手不足，酿得慢', full: '米酒' },
  toolsmith: { ins: [['iron', TOOL_IRON, '缺铁器（冶铁坊 → 货栈，运工去取）'], ['wood', TOOL_WOOD, '缺木料（伐木场 → 货栈，运工去取）']], out: 'tools', n: TOOL_OUT, months: TOOL_MONTHS, busy: '叮叮当当打工具', slow: '人手不足，打得慢', full: '工具' },
};
// 按作息干活的产出建筑（日班白天干、夜里歇；工具够用时产出多两成）
const PRODUCERS = new Set(['farm', 'paddy', 'wheatfield', 'mulberry', 'fishery', 'meadow', 'teagarden', 'grove', 'lumber', 'mine', 'herbs', 'quarry', 'silk', 'lacquer', 'textile', 'kiln', 'smithy', 'brewery', 'toolsmith', 'drumtower', 'wenmiao']);
const STORES = new Set(['granary', 'warehouse']);
const CONS_OF = { grain: 'food' };
// 运工：去哪类仓库取什么、存进自家哪个字段、自家最多存多少、一趟拉多少（一处可以有几样）
function haulSpecs(home) {
  if (home.type === 'lacquer' || home.type === 'smithy') return [{ good: 'wood', from: 'warehouse', field: 'wood', cap: WOOD_CAP, trip: 20 }];
  if (home.type === 'toolsmith') return [{ good: 'iron', from: 'warehouse', field: 'iron', cap: 24, trip: 12 }, { good: 'wood', from: 'warehouse', field: 'wood', cap: 20, trip: 12 }];
  if (home.type === 'brewery') return [{ good: 'food', from: 'granary', field: 'grain', cap: GRAIN_CAP, trip: 40 }];
  if (HERDS[home.type] && HERDS[home.type].feed === 'food') return [{ good: 'food', from: 'granary', field: 'feed', cap: FEED_CAP, trip: 40 }];
  return [];
}
function haulSpec(home, good) { const l = haulSpecs(home); return good ? l.find(h => h.good === good) : l[0]; }
const MARKET_WANT = { rice: 120, wheat: 120, iron: 40, wine: 50, cloth: 50, milk: 60, egg: 60, food: 240, fish: 60, meat: 60, pottery: 80, silk: 80, tea: 50, lacquer: 40 };
const MARKET_GOODS = Object.keys(MARKET_WANT);
const MARKET_WARES = WARES.filter(g => g in MARKET_WANT); // 木料不进集市
const zeros = keys => Object.fromEntries(keys.map(k => [k, 0]));
// 种养类：类型 → [月数, 产量, 货, 状态名]
const GROWERS = {
  farm: [FARM_MONTHS, FARM_YIELD, 'food', '庄稼'], paddy: [PADDY_MONTHS, PADDY_YIELD, 'rice', '稻子'], wheatfield: [WHEAT_MONTHS, WHEAT_YIELD, 'wheat', '麦子'], mulberry: [MULBERRY_MONTHS, MULBERRY_YIELD, 'cocoon', '桑蚕'],
  fishery: [FISH_MONTHS, FISH_YIELD, 'fish', '渔获'], meadow: [MEADOW_MONTHS, MEADOW_YIELD, 'hay', '牧草'],
  teagarden: [TEA_MONTHS, TEA_YIELD, 'tea', '茶树'], grove: [GROVE_MONTHS, GROVE_YIELD, 'sap', '漆树'],
  lumber: [LUMBER_MONTHS, LUMBER_YIELD, 'wood', '伐木'],
  mine: [MINE_MONTHS, MINE_YIELD, 'ore', '采矿'], quarry: [QUARRY_MONTHS, QUARRY_YIELD, 'stone', '采石'], herbs: [HERB_MONTHS, HERB_YIELD, 'herb', '草药'],
};
// 巡游类：类型 → [步行者, 标志, 冷却, 步数, 出门时状态, 在家时状态]
const ROAMERS = {
  temple: ['priest', 'priestOut', 5, 38, '祭司巡游中', '香火供奉中'], teahouse: ['teller', 'tellerOut', 5, 36, '说书人上街了', '茶客满座'],
  academy: ['scholar', 'scholarOut', 5, 38, '塾师上街讲学', '书声琅琅'], opera: ['actor', 'actorOut', 5, 36, '戏班沿街演出', '后台排戏'],
  repair: ['mason', 'masonOut', 4, 40, '匠人出门修缮', '匠人待命'],
  taxoffice: ['taxman', 'taxOut', 5, 40, '税吏上街收税', '核对账簿'], police: ['constable', 'copOut', 4, 40, '巡捕巡街', '巡捕待命'],
};
const staple = b => STAPLES.reduce((a, g) => a + (b[g] || 0), 0);
const stapleKinds = b => STAPLES.filter(g => b[g] > 0).length;

export class Sim {
  constructor(world) {
    this.w = world;
    this.money = START_MONEY;
    this.t = 2.0;          // 以月为单位的游戏时间，从第一年三月开始
    this.speed = 1;
    this.walkers = [];
    this.nextWalker = 1;
    this.population = 0;
    this.workforce = 0;
    this.demand = 0;
    this.eff = 1;
    this.immTimer = 2;
    this.stage = 0;
    this.goalsDone = new Set();
    this.lastTax = 0;
    this.listeners = {};
    this.fsDirty = false;
    this.employed = 0;
    this.idle = 0;
    this.cur = this.blankStats();
    this.last = this.blankStats();
    this.record = { fires: 0, firesOut: 0, burnt: 0, collapses: 0, floods: 0, floodHits: 0, trades: 0, tradeIncome: 0, tradeCost: 0, maxPop: 0, plagues: 0, plagueDeaths: 0, cured: 0 };
    this.trade = Object.fromEntries(ALL_GOODS.map(g => [g, { mode: 'none', keep: g === 'food' ? 300 : g === 'cocoon' || g === 'sap' ? 40 : 60 }]));
    this.nextCaravan = null;
    this.flood = null;
    this.floodComing = null;
    this.debtMonths = 0;
    this.won = false;
    this.over = false;
    this.lastTrade = null;
    this.regrow = [];      // 砍过的树：[格子, 长回来的时间, 树种]
    this.dayTime = 0.3;    // 一天里的时刻（0 子夜，0.5 正午）
    this.toolsOk = false;  // 上月工具够不够用
    this.laborPrio = {};   // 玩家设的用工优先：行业 → 'high' / 'low'
    this.laborDist = null; this.laborDistAt = -1;
    this.nextBoat = null;
  }
  get deadlineT() { return DEADLINE_YEARS * 12; }

  // 近 n 个月的平均（产量、消耗按月平均）
  avgStats(n = 3) {
    const h = (this.history || []).slice(-n);
    const out = this.blankStats();
    if (!h.length) return out;
    for (const s of h) for (const g in out.prod) { out.prod[g] += s.prod[g] / h.length; out.cons[g] += s.cons[g] / h.length; }
    return out;
  }
  // 某建筑里存着多少某种货（仓库与作坊原料）
  held(b, g) {
    if (b.type !== STORE_OF[g]) return 0;
    if (b.type === 'granary') return b[g] || 0;
    if (b.type === 'warehouse') return b.goods[g] || 0;
    return b[FIELD[g]] || 0;
  }
  takeFrom(b, g, n) {
    if (b.type === 'granary') b[g] -= n;
    else if (b.type === 'warehouse') b.goods[g] -= n;
    else b[FIELD[g]] -= n;
  }
  stockOf(g) {
    let n = 0;
    const OUT = { kiln: 'pottery', silk: 'silk', lacquer: 'lacquer', textile: 'cloth', smithy: 'iron', brewery: 'wine', toolsmith: 'tools' };
    for (const b of this.w.buildings.values()) {
      n += this.held(b, g);
      if (b.type === 'market' && b.stock[g] != null) n += b.stock[g];
      if (OUT[b.type] === g) n += b.out;
      if (g === 'wood' && b.type === 'lacquer') n += b.wood;   // 冶铁坊的木料已由 held 算进去
    }
    return Math.round(n);
  }

  blankStats() {
    return { prod: zeros(ALL_GOODS), cons: zeros(ALL_GOODS), tax: 0, commerce: 0, wages: 0, upkeep: 0, tradeIn: 0, tradeOut: 0, byType: {} };
  }

  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, data) { (this.listeners[ev] || []).forEach(fn => fn(data)); }
  msg(text, kind = 'info') { this.emit('msg', { text, kind }); }

  get year() { return Math.floor(this.t / 12) + 1; }
  get monthName() { return MONTHS[Math.floor(this.t) % 12]; }
  dateText() { return `第${toCN(this.year)}年 ${this.monthName}`; }
  get seasonName() { return SEASON_NAMES[Math.floor(this.t) % 12]; }
  countHouses(level) { let n = 0; for (const b of this.w.buildings.values()) if (b.type === 'house' && b.level >= level) n++; return n; }
  isWorkTime() { return this.dayTime >= WORK_START && this.dayTime < WORK_END; }
  horses() { let n = 0; for (const b of this.w.buildings.values()) if (b.type === 'stable') n += Math.floor(b.herd); return n; }
  horsePower() { return this.horses() >= HORSE_NEED; }
  storeMode(b, g) { return b.store?.[g]?.mode || 'accept'; }
  storeCap(b, g) { const c = b.store?.[g]?.cap; return c == null ? null : c; }
  setStore(b, g, mode, cap) {
    b.store ||= {};
    const cur = b.store[g] || {};
    const next = { mode: mode ?? cur.mode ?? 'accept', cap: cap === undefined ? (cur.cap ?? null) : cap };
    if (next.mode === 'accept' && next.cap == null) delete b.store[g]; else b.store[g] = next;
  }
  monumentsDone() { let n = 0; for (const b of this.w.buildings.values()) if (MONUMENTS[b.type] && b.stage >= 3) n++; return n; }
  countType(t) { let n = 0; for (const b of this.w.buildings.values()) if (b.type === t) n++; return n; }
  totalFood() { let f = 0; for (const b of this.w.buildings.values()) if (b.type === 'granary') f += FOODS.reduce((a, g) => a + b[g], 0); return Math.round(f); }
  totalGoods(g) { let f = 0; for (const b of this.w.buildings.values()) if (b.type === 'warehouse') f += b.goods[g]; return Math.round(f); }
  get stageInfo() { return STAGES[Math.min(this.stage, STAGES.length - 1)]; }

  // ---------- 玩家指令 ----------
  costOf(kind, tiles) {
    const def = BUILDINGS[kind];
    let cost = 0, ok = 0, reason = null;
    if (kind === 'clear') {
      for (const [i, j] of tiles) {
        if (!this.w.inside(i, j)) continue;
        const k = this.w.idx(i, j);
        if (this.w.occ[k] >= 0 || (this.w.road[k] && !this.w.protectedRoad[k]) || this.w.tree[k]) { cost += def.cost; ok++; }
        else if (this.w.protectedRoad[k]) reason = '官道不可拆除';
      }
      return { cost, ok, reason: ok ? null : (reason || '没有可拆除的东西') };
    }
    let stone = 0;
    for (const [i, j] of tiles) {
      const r = this.w.canPlace(kind, i, j);
      if (r.ok) { cost += this.tileCost(kind, i, j) + r.trees * 2; stone += this.tileStone(kind, i, j); ok++; } else reason = reason || r.reason;
    }
    if (ok && stone > this.storageStock('stone')) return { cost, stone, ok: 0, reason: `石料不足（要 ${stone}，货栈里有 ${Math.floor(this.storageStock('stone'))}；先建采石场）` };
    return { cost, stone, ok, reason: ok ? null : reason };
  }
  // 每格造价：河面上的路是石桥
  tileCost(kind, i, j) { return kind === 'road' && this.w.type[this.w.idx(i, j)] === T_WATER ? BRIDGE_COST : BUILDINGS[kind].cost; }
  tileStone(kind, i, j) { if (kind === 'pave') return BUILDINGS.pave.stone; return kind === 'road' ? (this.w.type[this.w.idx(i, j)] === T_WATER ? BRIDGE_STONE : 0) : (BUILDINGS[kind].stone || 0); }

  apply(kind, tiles) {
    const def = BUILDINGS[kind];
    if (kind === 'clear') return this.demolish(tiles);
    let placed = 0, spent = 0, lastReason = null, broke = false, roads = false;
    let noStone = false;
    for (const [i, j] of tiles) {
      const r = this.w.canPlace(kind, i, j);
      if (!r.ok) { lastReason = r.reason; continue; }
      const cost = this.tileCost(kind, i, j) + r.trees * 2, stone = this.tileStone(kind, i, j);
      if (this.money < cost) { broke = true; break; }
      if (stone && this.storageStock('stone') < stone) { noStone = true; break; }
      if (stone) { this.storageTake('stone', stone); this.cur.cons.stone += stone; }
      this.money -= cost; spent += cost; placed++;
      if (kind === 'road') { this.w.placeRoad(i, j); roads = true; }
      else if (kind === 'pave') { this.w.road[this.w.idx(i, j)] = 2; roads = true; }
      else if (kind === 'roadblock') { this.w.block[this.w.idx(i, j)] = 1; roads = true; }
      else {
        const b = this.w.placeBuilding(kind === 'manor' ? 'house' : kind, i, j);
        if (kind === 'manor') b.elite = true;   // 宅邸：富户住的宅地
        this.initState(b);
        this.w.emit('build', b);
      }
    }
    if (placed) { this.w.recomputeAll(); if (roads) this.w.emit('roads'); }
    if (broke) this.msg('铜钱不足', 'warn');
    else if (noStone) this.msg(`石料不足（货栈里要有石料；先在山崖下建采石场）`, 'warn');
    else if (!placed && lastReason) this.msg(lastReason, 'warn');
    return { placed, spent };
  }

  demolish(tiles) {
    const cost = BUILDINGS.clear.cost;
    let n = 0, roads = false, broke = false;
    for (const [i, j] of tiles) {
      if (this.money < cost) { broke = true; break; }
      const res = this.w.removeAt(i, j);
      if (!res) continue;
      this.money -= cost; n++;
      if (res.kind === 'building') this.onRemoved(res.b);
      if (res.kind === 'road') roads = true;
    }
    if (n) { this.w.recomputeAll(); if (roads) this.w.emit('roads'); }
    if (broke) this.msg('铜钱不足', 'warn');
    return { placed: n };
  }

  onRemoved(b) {
    for (const wk of this.walkers) if (wk.home === b.id || wk.target === b.id) this.kill(wk);
    this.w.emit('remove', b);
  }

  initState(b) {
    Object.assign(b, { cond: 100, fireRisk: 0, burning: false, burnT: 0, fireTeam: false });
    if (BUILDINGS[b.type]?.workers) Object.assign(b, { lvl: 1, want: null }); // want：玩家设定的工人数，null 为按上限
    switch (b.type) {
      case 'house': Object.assign(b, { level: 0, pop: 0, incoming: 0, ...zeros(MARKET_GOODS), taxUntil: -1, crime: 0, robbedUntil: -1, faithUntil: -1, funUntil: -1, eduUntil: -1, operaUntil: -1, healthUntil: -1, sick: 0, ill: false, illT: 0, illLoss: 0, evo: 0, down: 0 }); break;
      case 'farm': case 'paddy': case 'wheatfield': case 'mulberry': case 'fishery': case 'meadow': case 'teagarden': case 'grove': case 'lumber': case 'mine': case 'herbs': case 'quarry': Object.assign(b, { growth: 0, cartOut: false }); break;
      case 'taxoffice': Object.assign(b, { taxOut: false, cd: 1 }); break;
      case 'police': Object.assign(b, { copOut: false, cd: 1 }); break;
      case 'smithy': Object.assign(b, { ore: 0, wood: 0, prog: 0, out: 0, cartOut: false, haulOut: false }); break;
      case 'brewery': Object.assign(b, { grain: 0, prog: 0, out: 0, cartOut: false, haulOut: false }); break;
      case 'apothecary': Object.assign(b, { herb: 0, doctorOut: false, cd: 1 }); break;
      case 'pasture': case 'pigsty': case 'coop': case 'stable': Object.assign(b, { herd: HERDS[b.type].start, feed: 0, milk: 0, egg: 0, wool: 0, meat: 0, hunger: 0, cartOut: false, haulOut: false }); break;
      case 'textile': Object.assign(b, { wool: 0, prog: 0, out: 0, cartOut: false }); break;
      case 'lacquer': Object.assign(b, { sap: 0, wood: 0, prog: 0, out: 0, cartOut: false, haulOut: false }); break;
      case 'academy': Object.assign(b, { scholarOut: false, cd: 1 }); break;
      case 'opera': Object.assign(b, { actorOut: false, cd: 1 }); break;
      case 'silk': Object.assign(b, { cocoon: 0, prog: 0, out: 0, cartOut: false }); break;
      case 'kiln': Object.assign(b, { prog: 0, out: 0, cartOut: false }); break;
      case 'granary': Object.assign(b, zeros(FOODS), { store: {}, haulOut: false }); break;
      case 'warehouse': Object.assign(b, { goods: zeros(WARES), store: {}, haulOut: false }); break;
      case 'toolsmith': Object.assign(b, { iron: 0, wood: 0, prog: 0, out: 0, cartOut: false, haulOut: false, haulNext: 0 }); break;
      case 'market': Object.assign(b, { stock: zeros(MARKET_GOODS), porterOut: false, peddlers: 0, cd: 1 }); break;
      case 'temple': Object.assign(b, { priestOut: false, cd: 1 }); break;
      case 'teahouse': Object.assign(b, { tellerOut: false, cd: 1 }); break;
      case 'firehouse': Object.assign(b, { watchOut: false, teamOut: false, cd: 1 }); break;
      case 'repair': Object.assign(b, { masonOut: false, cd: 1 }); break;
      case 'tradepost': case 'dock': Object.assign(b, { out: zeros(ALL_GOODS), cartOut: false }); break;
      case 'drumtower': case 'wenmiao': Object.assign(b, { stage: 0, level: 0, prog: 0, mat: { stone: 0, wood: 0, iron: 0, lacquer: 0 }, inbound: {}, haulers: 0 }); break;
    }
  }

  // ---------- 存档 ----------
  serialize() {
    const W = this.w;
    const roads = []; for (let k = 0; k < W.road.length; k++) if (W.road[k]) roads.push(k);
    return {
      v: 5, N: W.N, laborPrio: this.laborPrio, regrow: this.regrow, nextBoat: this.nextBoat, dayTime: this.dayTime, toolsOk: this.toolsOk,
      paved: [...W.road.keys()].filter(k => W.road[k] === 2), blocks: [...W.block.keys()].filter(k => W.block[k]), seed: W.seed, money: this.money, t: this.t, stage: this.stage, goalsDone: [...this.goalsDone],
      record: this.record, trade: this.trade, history: this.history || [], cur: this.cur, nextCaravan: this.nextCaravan, floodComing: this.floodComing, debtMonths: this.debtMonths, won: this.won, over: this.over,
      nextId: W.nextId, roads, trees: Array.from(W.tree).join(''),
      buildings: [...W.buildings.values()].map(b => { const o = { ...b }; delete o.status; delete o.wxInfo; return o; }),
    };
  }
  restore(d) {
    const W = this.w;
    W.road.fill(0);
    for (let k = 0; k < W.road.length; k++) if (W.protectedRoad[k]) W.road[k] = 1;
    // 旧存档的地图是 48 格：按坐标换算到现在的大地图（老城区位置不变，新开的地保留原样的树）
    const oldN = d.N || 48, map = k => oldN === W.N ? k : W.idx(k % oldN, (k / oldN) | 0);
    for (const k of d.roads) W.road[map(k)] = 1;
    for (let k = 0; k < oldN * oldN; k++) W.tree[map(k)] = +d.trees[k] || 0;
    this.regrow = (d.regrow || []).map(([k, at, kind]) => [map(k), at, kind]);
    for (const k of d.paved || []) W.road[map(k)] = 2;
    W.block.fill(0); for (const k of d.blocks || []) W.block[map(k)] = 1;
    this.dayTime = d.dayTime ?? 0.3; this.toolsOk = !!d.toolsOk; this.laborPrio = d.laborPrio || {}; this.laborDist = null;
    W.occ.fill(-1);
    W.buildings.clear();
    for (const o of d.buildings) {
      const b = { ...o };
      const fresh = { id: b.id, type: b.type }; this.initState(fresh);
      for (const key of ['goods', 'stock', 'out', 'store']) if (fresh[key] && typeof fresh[key] === 'object' && b[key]) b[key] = { ...fresh[key], ...b[key] };
      if (b.type === 'house' && b.level >= ELITE_MIN) b.elite = true;
      const merged = Object.assign(fresh, b, { outTo: null, haulOut: false, cartOut: false, porterOut: false, peddlers: 0, priestOut: false, tellerOut: false, scholarOut: false, actorOut: false, doctorOut: false, taxOut: false, copOut: false, watchOut: false, teamOut: false, masonOut: false, fireTeam: false, incoming: 0, haulers: 0, inbound: {} });
      W.buildings.set(merged.id, merged);
      for (const [x, y] of W.footprint(merged.i, merged.j, merged.size)) W.occ[W.idx(x, y)] = merged.id;
    }
    W.nextId = d.nextId;
    this.money = d.money; this.t = d.t; this.stage = d.stage || 0;
    this.goalsDone = new Set(d.goalsDone || []);
    if (d.record) this.record = { ...this.record, ...d.record };
    if (d.trade) this.trade = { ...this.trade, ...d.trade };
    this.history = d.history || [];
    const fix = st => { const o = { ...this.blankStats(), ...st }; o.prod = { ...zeros(ALL_GOODS), ...st.prod }; o.cons = { ...zeros(ALL_GOODS), ...st.cons }; return o; };
    this.history = this.history.map(fix);
    if (d.cur) this.cur = fix(d.cur);
    this.nextCaravan = d.nextCaravan ?? null; this.nextBoat = d.nextBoat ?? null; this.floodComing = d.floodComing ?? null; this.flood = null;
    this.debtMonths = d.debtMonths || 0; this.won = !!d.won; this.over = !!d.over;
    if (W.flooded) W.flooded.fill(0);
    this.walkers = [];
    W.recomputeAll();
  }

  // ---------- 主循环 ----------
  update(dtReal) {
    const dt = dtReal * this.speed;
    if (dt <= 0) return;
    const dm = dt / MONTH_SECONDS;
    this.dayTime = (this.dayTime + dt / DAY_SECONDS) % 1;
    const prev = Math.floor(this.t);
    this.t += dm;
    if (Math.floor(this.t) > prev) this.monthTick();

    this.allocateLabor();

    for (const b of this.w.buildings.values()) {
      switch (b.type) {
        case 'house': this.updateHouse(b, dt); break;
        case 'pasture': case 'pigsty': case 'coop': case 'stable': this.updateRanch(b, dm); break;
        case 'farm': case 'paddy': case 'wheatfield': case 'mulberry': case 'fishery': case 'meadow': case 'teagarden': case 'grove': case 'lumber': case 'mine': case 'herbs': case 'quarry': {
          const [mo, yld, good, label] = GROWERS[b.type];
          this.updateGrower(b, dm, mo, good, yld, label); break;
        }
        case 'silk': this.updateSilk(b, dm); break;
        case 'lacquer': this.updateLacquer(b, dm); break;
        case 'textile': this.updateTextile(b, dm); break;
        case 'kiln': this.updateKiln(b, dm); break;
        case 'smithy': case 'brewery': case 'toolsmith': this.updateCraft(b, dm, CRAFTS[b.type]); break;
        case 'apothecary': this.updateApothecary(b, dt); break;
        case 'market': this.updateMarket(b, dt); break;
        case 'temple': case 'teahouse': case 'academy': case 'opera': case 'repair': case 'taxoffice': case 'police': this.updateRoamer(b, dt, ...ROAMERS[b.type]); break;
        case 'firehouse': this.updateRoamer(b, dt, 'watchman', 'watchOut', 4, 40, '巡更人上街了', '水龙待命'); this.dispatchFire(b); break;
        case 'tradepost': case 'dock': this.updateTradepost(b); break;
        case 'drumtower': case 'wenmiao': this.updateMonument(b, dm); break;
        case 'granary': case 'warehouse': {
          this.storeFetch(b);
          const full = this.room({ ...b, need: 0 }, b.type === 'granary' ? 'food' : 'pottery') <= 1 && this.storeMode(b, b.type === 'granary' ? 'food' : 'pottery') !== 'refuse';
          b.active = b.staff > 0;
          b.icon = !this.w.isConnected(b) ? '无路' : b.staff <= 0 ? '缺工' : full ? '满仓' : null;
          b.status = b.staff <= 0 ? '无人当值，不收货' : full ? '已满' : '收货中';
          break;
        }
      }
      if (b.paused && !b.burning) { b.icon = '停工'; b.status = '已停工（在详情里把工人调回来）'; b.active = false; }
      else if (b.noLabor && !b.burning) { b.icon = '缺工'; b.status = `附近没有住人的平民宅，招不到工（工人最远走 ${LABOR_REACH} 步上工，现在 ${Number.isFinite(b.laborSteps) ? b.laborSteps : '走不到'}）`; b.active = false; }
      // 停工待料的时长：断料、满仓、田里过冬、大工程备料
      if (BUILDINGS[b.type]?.workers) {
        const stuck = b.icon === '断料' || b.icon === '满仓' || /过冬|备料/.test(b.status || '');
        b.stallT = stuck ? (b.stallT || 0) + dm : 0;
        if (b.lent && stuck) b.status += `（停工待料，${b.lent} 名工人先调去别处）`;
      }
      if (b.resting && !b.burning && !b.paused && !b.noLabor) { b.status = '夜里收工歇息（卯时开工；详情里可改成昼夜两班）'; b.active = false; if (b.icon === '缺工') b.icon = null; }
    }
    this.doomed = [];
    for (const b of this.w.buildings.values()) this.updateHazards(b, dm);
    for (const [b, why] of this.doomed) this.destroy(b, why);
    if (this.flood && this.t >= this.flood.until) this.endFlood();
    this.updateImmigration(dt);
    for (const wk of this.walkers) if (!wk.dead) this.advance(wk, dt);
    if (this.walkers.some(wk => wk.dead)) this.walkers = this.walkers.filter(wk => !wk.dead);
    if (this.fsDirty) { this.fsDirty = false; this.w.computeFengshui(); this.w.emit('tiles'); }
    this.checkGoals();
  }

  // 劳力：各户按等级出工，按优先级分到各作坊；每座建筑的产出按在岗比例计
  // 上工路程：从住了人的平民宅沿路走，每段路离最近的平民宅几步（多源广度优先）
  computeLaborDist() {
    const W = this.w, dist = new Int16Array(W.N * W.N).fill(-1), q = [];
    for (const h of W.buildings.values()) {
      if (h.type !== 'house' || h.elite || !h.level || !(h.pop > 0)) continue;
      for (const k of W.roadsNear(h, 2)) if (dist[k] < 0) { dist[k] = 0; q.push(k); }
    }
    for (let qi = 0; qi < q.length; qi++) {
      const k = q[qi];
      for (const n of W.roadNeighbors(k)) if (dist[n] < 0) { dist[n] = dist[k] + 1; q.push(n); }
    }
    this.laborDist = dist; this.laborDistAt = this.t;
  }
  laborSteps(b) {
    if (!this.laborDist || Math.abs(this.t - this.laborDistAt) > 0.25) this.computeLaborDist();
    let best = Infinity;
    for (const k of this.w.roadsNear(b)) { const d = this.laborDist[k]; if (d >= 0 && d < best) best = d; }
    return best;
  }
  setLaborPrio(cat, v) { if (v === 'high' || v === 'low') this.laborPrio[cat] = v; else delete this.laborPrio[cat]; }
  allocateLabor() {
    let pop = 0, pool = 0;
    const jobs = [];
    for (const b of this.w.buildings.values()) {
      if (b.type === 'house') { pop += b.pop; pool += b.pop * WORK_SHARE[b.level]; continue; }
      const base = BUILDINGS[b.type].workers || 0;
      const done = MONUMENTS[b.type] && b.stage >= 3;   // 大工程建成后工匠散了
      let need = base && !done ? Math.min(this.maxWorkers(b), b.want ?? Infinity) : 0;
      b.paused = !!base && b.want === 0;
      // 停工待料太久：留一人看守，其余先调去别处
      b.lent = 0;
      if (need > 1 && (b.stallT || 0) > STALL_MONTHS) { b.lent = need - 1; need = 1; }
      b.need = need; b.staff = 0; b.eff = base ? 0 : 1; b.resting = false;
      // 上工路程：40 步内没有住人的平民宅，招不到工
      b.noLabor = false;
      if (need && !b.burning && this.w.isConnected(b)) {
        b.laborSteps = this.laborSteps(b);
        if (b.laborSteps > LABOR_REACH) b.noLabor = true; else jobs.push(b);
      }
    }
    pool = Math.floor(pool);
    // 大工程还缺的料：出这种料的作坊优先分到工人
    const urgent = new Set();
    if ((this.laborTick = (this.laborTick || 0) + 1) % 20 === 1 || !this.urgentTypes) {
      const PRODUCERS = { iron: ['smithy', 'mine'], stone: ['quarry'], wood: ['lumber'], lacquer: ['lacquer', 'grove'] };
      for (const g in PRODUCERS) if (this.reserved(g) > this.storageStock(g)) PRODUCERS[g].forEach(t => urgent.add(t));
      this.urgentTypes = urgent;
    }
    // 玩家在账簿里设的行业优先 > 大工程缺料的作坊 > 默认顺序
    const prio = b => { const p = this.laborPrio[LABOR_CAT_OF[b.type]]; return p === 'high' ? -1 + (LABOR_PRIORITY[b.type] ?? 9) * 0.01 : p === 'low' ? 20 + (LABOR_PRIORITY[b.type] ?? 9) * 0.01 : this.urgentTypes.has(b.type) ? 1.5 : (LABOR_PRIORITY[b.type] ?? 9); };
    jobs.sort((a, b) => prio(a) - prio(b) || a.id - b.id);
    let left = pool, demand = 0;
    for (const b of jobs) {
      demand += b.need;
      b.staff = Math.min(b.need, left);
      left -= b.staff;
      // 效率按 1 级满员算：升级后多招的人让产出更快
      b.eff = b.staff / BUILDINGS[b.type].workers;
    }
    // 作息：日班的产出建筑白天干得快、夜里歇；昼夜两班一直干、多三成半；工具够用再多两成
    const work = this.isWorkTime(), dayMul = 1 / (WORK_END - WORK_START);
    for (const b of jobs) {
      b.resting = false;
      if (!PRODUCERS.has(b.type)) continue;
      const night = b.shift === 'night';
      b.resting = !night && !work && b.staff > 0;
      b.eff *= (night ? NIGHT_SHIFT.out : work ? dayMul : 0) * (this.toolsOk ? 1 + TOOL_BONUS : 1);
    }
    this.population = pop;
    this.workforce = pool;
    this.demand = demand;
    this.employed = pool - left;
    this.idle = left;
    this.eff = demand ? Math.min(1, pool / demand) : 1;
  }

  monthTick() {
    let tax = 0, wages = 0, upkeep = 0;
    const c = this.cur;
    const eat = (b, f, amt) => { const n = Math.min(b[f], amt); b[f] -= n; c.cons[f] += n; };
    for (const b of this.w.buildings.values()) {
      if (b.type !== 'house') {
        wages += (b.staff || 0) * WAGE * (b.shift === 'night' ? NIGHT_SHIFT.wage : 1);
        upkeep += BUILDINGS[b.type].cost * UPKEEP * (LV_MULT[b.lvl || 1] || 1);
        continue;
      }
      // 副食：每有一种，主食少吃一些，赋税多一成半
      const side = b.level >= WANT_FROM.fish ? SIDE_FOODS.filter(f => b[f] > 0) : [];
      b.sideKinds = side.length;
      // 毛布、铁器、米酒：家里有就多交税
      const bonus = Object.entries(BONUS_GOODS).reduce((a, [g, t]) => a + (b.level >= WANT_FROM[g] && b[g] > 0 ? t : 0), 0);
      const kinds = stapleKinds(b);
      const full = b.pop * HOUSE_LEVELS[b.level].tax * (1 + SIDE_TAX * side.length + bonus + STAPLE_TAX * Math.max(0, kinds - 1));
      // 税吏半年内没登门：只交四成
      const paid = b.taxUntil > this.t ? full : full * UNTAXED;
      tax += paid; c.taxLost = (c.taxLost || 0) + full - paid;
      // 主食按家里各样的存量分着吃
      const need = b.pop * (FOOD_PER_POP - SIDE_SAVE * side.length), have = staple(b);
      for (const g of STAPLES) if (b[g] > 0) eat(b, g, need * (b[g] / have));
      for (const f of side) eat(b, f, b.pop * SIDE_PER_POP);
      for (const g in GOODS_PER_POP) if (b.level >= WANT_FROM[g]) eat(b, g, b.pop * GOODS_PER_POP[g]);
    }
    // 工具磨损：按产出建筑的在岗人数，从货栈里扣；够扣就算「工具充足」
    let toolNeed = 0;
    for (const b of this.w.buildings.values()) if (PRODUCERS.has(b.type)) toolNeed += (b.staff || 0) * TOOL_WEAR;
    if (toolNeed > 0 && this.storageStock('tools') >= toolNeed) { this.storageTake('tools', toolNeed); c.cons.tools += toolNeed; this.toolsOk = true; }
    else this.toolsOk = false;
    tax = Math.round(tax); wages = Math.round(wages); upkeep = Math.round(upkeep);
    this.money += tax - wages - upkeep;
    c.tax = tax; c.wages = wages; c.upkeep = upkeep;
    c.tradeIn = Math.round(c.tradeIn); c.tradeOut = Math.round(c.tradeOut);
    c.commerce = Math.round(c.commerce); c.taxLost = Math.round(c.taxLost || 0);
    this.last = c;
    (this.history ||= []).push(c);
    if (this.history.length > 12) this.history.shift();
    this.cur = this.blankStats();
    const net = tax + c.commerce + c.tradeIn - c.tradeOut - wages - upkeep;
    this.lastTax = net;
    if (this.money < 0 && !this.inDebt) { this.inDebt = true; this.msg('国库亏空：工钱与维护入不敷出', 'warn'); }
    if (this.money >= 0) this.inDebt = false;
    this.emit('month', net);
    this.record.maxPop = Math.max(this.record.maxPop, this.population);
    this.regrowTrees();
    this.monthEvents();
  }

  checkGoals() {
    if (this.stage >= STAGES.length || this.over) return;
    const st = STAGES[this.stage];
    for (const g of st.goals) {
      if (!this.goalsDone.has(g.id) && g.check(this)) {
        this.goalsDone.add(g.id);
        this.msg(`目标达成：${g.text}`, 'good');
      }
    }
    if (st.goals.every(g => this.goalsDone.has(g.id))) {
      this.stage++;
      if (this.stage >= STAGES.length) { this.won = true; this.emit('victory', this.summary()); }
      else this.emit('stage', st);
    }
  }

  nameOf(b) { return b.type === 'house' ? (b.elite && !b.level ? '宅邸地' : HOUSE_LEVELS[b.level].name) : BUILDINGS[b.type].name; }
  // 宅邸地能不能招来富户：城里有府邸、有水、风水到大宅的门槛
  eliteReady(b) {
    const out = [];
    if (!this.w.isConnected(b)) out.push('道路未与官道连通');
    if (!b.hasWater) out.push('需要水源（水井或临河）');
    if ((b.fs ?? 0) < FENGSHUI_L5) out.push(`风水需达到 ${FENGSHUI_L5}（当前 ${(b.fs ?? 0).toFixed(1)}）`);
    let common4 = false; for (const o of this.w.buildings.values()) if (o.type === 'house' && !o.elite && o.level >= COMMON_MAX) { common4 = true; break; }
    if (!common4) out.push('城里要先有府邸（平民宅升到府邸）');
    return out;
  }

  // ---------- 灾害：火、年久失修、洪水 ----------
  updateHazards(b, dm) {
    if (b.type === 'ruin' || b.type === 'levee') return;
    if (b.type === 'house' && b.level > 0) { this.updatePlague(b, dm); this.updateCrime(b, dm); }
    let fr = b.type === 'house' ? FIRE_RATE.house[b.level] : (FIRE_RATE[b.type] || 0);
    if (fr && this.drumCover && this.drumCover(b)) fr *= 0.5;   // 鼓楼更鼓报警，火险涨得慢
    if (fr && b.shift === 'night') fr *= NIGHT_SHIFT.fire;
    if (fr && !b.burning) {
      b.fireRisk = Math.min(100, b.fireRisk + fr * dm * (0.6 + Math.random() * 0.8));
      // 火险越高越可能出意外：即使有巡更，偶尔也会走水
      const accident = Math.pow(b.fireRisk / 100, 2) * 0.12 * (fr / 4) * dm;
      if (b.fireRisk >= 100 || Math.random() < accident) this.ignite(b);
    }
    if (b.type !== 'well' && b.type !== 'garden' && !BUILDINGS[b.type].deco && !(b.type === 'house' && b.level === 0)) {
      b.cond -= (DECAY_RATE[b.type] ?? DECAY_RATE.default) * dm;
      if (b.cond <= 0) { this.doomed.push([b, 'collapse']); return; }
    }
    if (b.burning) {
      b.burnT += dm; b.active = false; b.icon = '火';
      if (Math.random() < SPREAD_PER_MONTH * dm) {
        const W = this.w, near = [];
        for (let y = b.j - 1; y <= b.j + b.size; y++) for (let x = b.i - 1; x <= b.i + b.size; x++) {
          const n = W.buildingAt(x, y);
          if (n && n !== b && !n.burning && !near.includes(n)) {
            const r = n.type === 'house' ? FIRE_RATE.house[n.level] : (FIRE_RATE[n.type] || 0);
            if (r) near.push(n);
          }
        }
        if (near.length) this.ignite(near[(Math.random() * near.length) | 0], true);
      }
      if (b.burnT >= BURN_MONTHS) this.doomed.push([b, 'burnt']);
      return;
    }
    if (b.cond < 30) b.icon = '危';
    else if (b.fireRisk > 80 && !b.icon) b.icon = '险';
  }

  // 疫病：人烟越稠密、越缺水，隐患涨得越快；染病的人家每月折损人口，还会传给邻居
  updatePlague(b, dm) {
    const W = this.w;
    if (b.ill) {
      b.illT += dm;
      b.illLoss += b.pop * PLAGUE.loss * dm;
      while (b.illLoss >= 1 && b.pop > 1) { b.pop--; b.illLoss--; this.record.plagueDeaths = (this.record.plagueDeaths || 0) + 1; }
      if (Math.random() < PLAGUE.spread * dm) {
        const near = [];
        for (let y = b.j - 1; y <= b.j + 1; y++) for (let x = b.i - 1; x <= b.i + 1; x++) {
          const n = W.buildingAt(x, y);
          if (n && n !== b && n.type === 'house' && n.pop > 0 && !n.ill && n.healthUntil <= this.t) near.push(n);
        }
        if (near.length) this.infect(near[(Math.random() * near.length) | 0], true);
      }
      if (b.illT >= PLAGUE.lasts) { b.ill = false; b.sick = 0; b.illLoss = 0; }
      else b.icon = '病';
      return;
    }
    if (this.year < PLAGUE.fromYear || b.pop <= 0) return;
    let crowd = 0;
    for (let y = b.j - 2; y <= b.j + 2; y++) for (let x = b.i - 2; x <= b.i + 2; x++) {
      const n = W.buildingAt(x, y);
      if (n && n !== b && n.type === 'house' && n.pop > 0) crowd++;
    }
    const rate = PLAGUE.rate[b.level] * (1 + crowd * PLAGUE.crowd) * (b.hasWater ? 1 : PLAGUE.dry);
    b.sick = Math.min(100, b.sick + rate * dm * (0.6 + Math.random() * 0.8));
    const accident = Math.pow(b.sick / 100, 3) * 0.1 * dm;
    if (b.sick >= 100 || Math.random() < accident) this.infect(b);
    else if (b.sick > 80 && !b.icon) b.icon = '疫';
  }
  // 盗贼：越富越招贼，衰败中的人家更甚；巡捕路过就压下去
  updateCrime(b, dm) {
    if (this.year < CRIME.fromYear || b.pop <= 0 || !CRIME.rate[b.level]) { b.crime = 0; return; }
    b.crime = Math.min(100, b.crime + CRIME.rate[b.level] * (b.down > 0 ? CRIME.decline : 1) * dm * (0.6 + Math.random() * 0.8));
    const chance = Math.pow(b.crime / 100, 3) * 0.08 * dm;
    if (b.crime >= 100 || Math.random() < chance) this.robbery(b);
    else if (b.robbedUntil > this.t) b.icon ||= '盗';
    else if (b.crime > 80 && !b.icon) b.icon = '贼';
  }
  robbery(b) {
    const amt = Math.round(Math.min(Math.max(0, this.money), b.pop * b.level * CRIME.steal));
    this.money -= amt;
    for (const g of ['silk', 'lacquer', 'tea', 'cloth', 'wine', 'iron', 'pottery']) b[g] = (b[g] || 0) * CRIME.goods;
    b.crime = 0; b.robbedUntil = this.t + 1;
    this.record.thefts = (this.record.thefts || 0) + 1; this.record.stolen = (this.record.stolen || 0) + amt;
    this.cur.stolen = (this.cur.stolen || 0) + amt;
    if (this.t - (this.lastTheftMsg ?? -9) > 1) { this.lastTheftMsg = this.t; this.msg(`一座${this.nameOf(b)}遭了贼：国库失窃 ${amt} 文，家里细软丢了一半。建巡检司派巡捕巡街`, 'warn'); }
    this.emit('theft', b);
  }
  infect(b, spread = false) {
    if (b.ill) return;
    b.ill = true; b.illT = 0; b.illLoss = 0; b.sick = 100;
    this.record.plagues = (this.record.plagues || 0) + 1;
    if (this.t - (this.lastPlagueMsg ?? -9) > 1) {
      this.lastPlagueMsg = this.t;
      this.msg(spread ? `疫病传到了邻近的${this.nameOf(b)}` : `一座${this.nameOf(b)}闹起了疫病！郎中（药铺）能治`, 'warn');
    }
    this.emit('plague', b);
  }

  ignite(b, spread = false) {
    if (b.burning) return;
    b.burning = true; b.burnT = 0; b.fireTeam = false; b.fireRisk = 100;
    this.record.fires++;
    this.msg(spread ? `火势蔓延到${this.nameOf(b)}！` : `${this.nameOf(b)}起火了！`, 'warn');
    this.emit('fire', b);
  }

  // 水龙局：把水龙队派往最近的火场
  dispatchFire(fh) {
    if (fh.teamOut || !fh.staff || !this.w.isConnected(fh)) return;
    let best = null;
    for (const b of this.w.buildings.values()) {
      if (!b.burning || b.fireTeam) continue;
      const path = this.w.findPath(this.w.roadsNear(fh), this.w.roadsNear(b, b.type === 'house' ? 2 : 1));
      if (path && (!best || path.length < best.path.length)) best = { b, path };
    }
    if (!best) return;
    fh.teamOut = true;
    best.b.fireTeam = true;
    this.spawn('fireman', fh, best.path, { target: best.b.id });
  }

  destroy(b, why) {
    const W = this.w;
    if (!W.buildings.has(b.id)) return;
    const name = this.nameOf(b);
    for (const [x, y] of W.footprint(b.i, b.j, b.size)) W.occ[W.idx(x, y)] = -1;
    W.buildings.delete(b.id);
    this.onRemoved(b);
    const r = W.placeBuilding('ruin', b.i, b.j, b.size);
    this.initState(r);
    W.emit('build', r);
    W.recomputeAll();
    if (why === 'burnt') { this.record.burnt++; this.msg(`${name}被大火烧成废墟`, 'warn'); }
    else if (why === 'flood') this.msg(`${name}被洪水冲毁`, 'warn');
    else { this.record.collapses++; this.msg(`${name}年久失修，倒塌了`, 'warn'); }
  }

  monthEvents() {
    const tm = Math.floor(this.t), m = tm % 12, W = this.w;
    if (m === FLOOD.warnMonth && this.year >= FLOOD.fromYear && !this.floodComing && Math.random() < FLOOD.chance) {
      this.floodComing = { at: tm + (FLOOD.month - FLOOD.warnMonth) };
      let n = 0; for (const b of W.buildings.values()) if (b.type !== 'ruin' && b.type !== 'levee' && W.inFloodZone(b)) n++;
      this.msg(`河水上涨：两个月后（六月）汛期将至，河边三格内有 ${n} 座建筑可能被淹。沿河筑堤可保护周围三格。`, 'warn');
      this.emit('floodWarn', n);
    }
    if (this.floodComing && tm >= this.floodComing.at) { this.floodComing = null; this.startFlood(); }
    // 商队
    const tps = [...W.buildings.values()].filter(b => b.type === 'tradepost' && b.staff > 0 && W.isConnected(b));
    if (tps.length) {
      if (this.nextCaravan == null) this.nextCaravan = tm + 1;
      if (tm >= this.nextCaravan && !this.walkers.some(w => w.kind === 'caravan')) { this.spawnCaravan(tps[0]); this.nextCaravan = tm + TRADE.every; }
    }
    // 漕船：有码头就每几个月来一船
    const docks = [...W.buildings.values()].filter(b => b.type === 'dock' && b.staff > 0 && W.isConnected(b));
    if (docks.length) {
      if (this.nextBoat == null) this.nextBoat = tm + 2;
      if (tm >= this.nextBoat && !this.walkers.some(w => w.kind === 'boat')) { this.spawnBoat(docks[0]); this.nextBoat = tm + TRADE.boatEvery; }
    }
    // 亏空与期限
    if (this.money < DEBT_LIMIT) {
      this.debtMonths++;
      if (this.debtMonths < DEBT_MONTHS) this.msg(`国库亏空超过 ${-DEBT_LIMIT} 文已 ${this.debtMonths} 个月，连续 ${DEBT_MONTHS} 个月将被革职`, 'warn');
    } else this.debtMonths = 0;
    if (!this.won && !this.over) {
      if (this.debtMonths >= DEBT_MONTHS) this.lose('国库亏空太久，朝廷将你革职查办。');
      else if (this.t >= this.deadlineT) this.lose(`期限已到（第${toCN(DEADLINE_YEARS)}年腊月），城池未能如期兴盛。`);
    }
  }

  startFlood() {
    const W = this.w, S = W.N * W.N;
    for (let k = 0; k < S; k++) W.flooded[k] = W.floodRisk[k];
    let hits = 0;
    const doomed = [];
    for (const b of W.buildings.values()) {
      if (b.type === 'ruin' || b.type === 'levee' || !W.footprint(b.i, b.j, b.size).some(([x, y]) => W.flooded[W.idx(x, y)])) continue;
      hits++;
      b.cond -= FLOOD.damage;
      if (b.type === 'farm' || b.type === 'mulberry' || b.type === 'wheatfield') b.growth = 0;   // 水田不怕淹
      if (b.type === 'house') for (const g of STAPLES) b[g] = 0;
      if (b.type === 'granary') for (const f of FOODS) b[f] *= 0.6;
      if (b.type === 'warehouse') for (const g in b.goods) b.goods[g] *= 0.7;
      if (b.type === 'market') for (const g in b.stock) b.stock[g] *= 0.7;
      if (b.type === 'silk') b.cocoon *= 0.6;
      if (b.type === 'lacquer') b.sap *= 0.6;
      if (b.type === 'brewery') b.grain *= 0.6;
      if (b.type === 'mine' || b.type === 'herbs') b.growth = 0;
      if (b.cond <= 0) doomed.push(b);
    }
    for (const b of doomed) this.destroy(b, 'flood');
    this.flood = { until: this.t + 1 };
    this.record.floods++; this.record.floodHits += hits;
    this.msg(hits ? `汛期到了：洪水淹了 ${hits} 座建筑` : '汛期到了：河堤挡住了洪水，城里无恙', hits ? 'warn' : 'good');
    W.emit('flood');
  }
  endFlood() {
    this.w.flooded.fill(0);
    this.flood = null;
    this.msg('洪水退去了');
    this.w.emit('flood');
  }

  // ---------- 商队 ----------
  storageStock(g) {
    let n = 0;
    for (const b of this.w.buildings.values()) n += this.held(b, g);
    return n;
  }
  storageTake(g, amt) {
    for (const b of this.w.buildings.values()) {
      if (amt <= 0) break;
      const n = Math.min(this.held(b, g), amt);
      if (n > 0) { this.takeFrom(b, g, n); amt -= n; }
    }
  }
  spawnCaravan(tp) {
    const W = this.w;
    const path = W.findPath([W.idx(W.entry.i, W.entry.j)], W.roadsNear(tp));
    if (!path) return;
    const wk = this.spawn('caravan', null, path, { target: tp.id, load: zeros(ALL_GOODS) });
    wk.approach = 8; // 先从地图外的官道走进来
    this.msg('西边官道来了一支商队', 'info');
  }
  // 漕船沿河中线从南边地图外驶来，停在码头旁
  spawnBoat(dock) {
    const W = this.w, pts = [], jy = dock.j + dock.size / 2;
    for (let v = W.N + 10; v >= jy; v -= 0.5) pts.push([W.riverCenter(v), v]);
    // 不走路网：自己按河道折线走
    const wk = { id: this.nextWalker++, kind: 'boat', home: dock.id, target: dock.id, path: [0], idx: 0, prog: 0, speed: SPEED.boat, carry: 0, good: null,
      load: zeros(ALL_GOODS), phase: 'sail', steps: 0, served: new Set(), visited: new Set(), dead: false, pts, s: 0, wait: 0 };
    this.walkers.push(wk);
    this.msg('南边河上来了一船漕船', 'info');
    return wk;
  }
  advanceBoat(wk, dt) {
    const L = wk.pts.length - 1;
    if (wk.phase === 'sail') {
      wk.s = Math.min(L, wk.s + wk.speed * dt * 2);
      if (wk.s >= L) { wk.phase = 'moored'; wk.wait = 3; const d = this.w.buildings.get(wk.target); if (d) this.doTrade(d, wk, true); }
    } else if (wk.phase === 'moored') {
      wk.wait -= dt;
      if (wk.wait <= 0) wk.phase = 'away';
    } else {
      wk.s -= wk.speed * dt * 2;
      if (wk.s <= 0) wk.dead = true;
    }
  }
  doTrade(tp, wk, boat = false) {
    let income = 0, cost = 0;
    const capOf = g => Math.round(TRADE.cap[g] * (boat ? TRADE.boatCap : 1)), sellOf = g => TRADE.sell[g] * (boat ? TRADE.boatSell : 1);
    const sold = {}, bought = {};
    for (const g of ALL_GOODS) {
      const set = this.trade[g], have = this.storageStock(g);
      if (set.mode === 'export') {
        const amt = Math.floor(Math.min(capOf(g), have - set.keep));
        if (amt > 0) { this.storageTake(g, amt); income += amt * sellOf(g); sold[g] = amt; wk.load[g] = (wk.load[g] || 0) + amt; }
      } else if (set.mode === 'import') {
        const amt = Math.floor(Math.min(capOf(g), set.keep - have - tp.out[g]));
        const c = amt * TRADE.buy[g];
        if (amt > 0 && this.money - c >= 0) { this.money -= c; cost += c; tp.out[g] += amt; bought[g] = amt; }
      }
    }
    income = Math.round(income); cost = Math.round(cost);
    this.money += income;
    this.cur.tradeIn += income; this.cur.tradeOut += cost;
    this.record.tradeIncome += income; this.record.tradeCost += cost;
    const names = o => Object.entries(o).map(([g, n]) => `${GOOD_NAME[g]} ${n}`).join('、');
    if (income || cost) {
      this.record.trades++;
      this.msg(`${boat ? '漕船' : '商队'}成交：${income ? `卖出 ${names(sold)}，得 ${income} 文` : ''}${income && cost ? '；' : ''}${cost ? `买进 ${names(bought)}，花 ${cost} 文` : ''}`, 'coin');
    } else this.msg(`${boat ? '漕船' : '商队'}来了，但没有可买卖的货（在「商队」面板设定出口、进口）`);
    this.lastTrade = { date: this.dateText(), sold, bought, income, cost };
  }
  updateTradepost(b) {
    if (!this.w.isConnected(b)) { b.status = '未与官道连通'; b.icon = '无路'; b.active = false; return; }
    b.active = b.staff > 0;
    b.icon = b.staff > 0 ? null : '缺工';
    const pending = Object.values(b.out).reduce((a, c) => a + c, 0);
    const who = b.type === 'dock' ? '漕船' : '商队', next = b.type === 'dock' ? this.nextBoat : this.nextCaravan;
    b.status = b.staff <= 0 ? `无人做工，${who}不会来` : pending > 0 ? '正把进口的货送进仓库' : `等候${who}（${next != null ? Math.max(0, next - Math.floor(this.t)) + ' 个月后' : '下月'}）`;
    if (!b.cartOut && b.staff > 0) for (const g of ALL_GOODS) {
      if (b.out[g] < 1) continue;
      const amt = Math.min(b.out[g], 100);
      if (this.sendCart(b, g, amt)) { b.out[g] -= amt; break; }
      else { b.icon = '满仓'; b.status = `进口的${GOOD_NAME[g]}没处放：需要可达的${BUILDINGS[STORE_OF[g]].name}`; }
    }
  }

  lose(reason) {
    this.over = true;
    this.speed = 0;
    this.emit('defeat', { reason, ...this.summary() });
  }
  summary() {
    this.record.maxPop = Math.max(this.record.maxPop, this.population);
    return {
      date: this.dateText(), years: Math.max(0, (this.t - 2) / 12), population: this.population, money: Math.round(this.money),
      record: { ...this.record }, levels: HOUSE_LEVELS.slice(1).map((_, k) => this.countHouses(k + 1) - this.countHouses(k + 2)),
    };
  }

  // ---------- 货物流转 ----------
  room(b, good) {
    if (BUILDINGS[b.type]?.workers && !b.staff) return 0;
    if (good === 'wood' && (b.type === 'lacquer' || b.type === 'smithy')) return WOOD_CAP - b.wood;
    if (good === 'hay' && b.type === 'pasture') return FEED_CAP - b.feed;
    if (good === 'wool' && b.type === 'textile') return 120 - b.wool;
    if (good === 'hay' && b.type === 'stable') return FEED_CAP - b.feed;
    if (b.type !== STORE_OF[good]) return 0;
    if (STORES.has(b.type)) {
      // 存放设置：不收的货一概不收；设了上限的按上限
      if (this.storeMode(b, good) === 'refuse') return 0;
      const cap = this.storeCap(b, good), held = this.held(b, good);
      const free = this.capacity(b) - (b.type === 'granary' ? FOODS.reduce((a, f) => a + b[f], 0) : WARES.reduce((a, g) => a + (b.goods[g] || 0), 0));
      if (cap != null) return Math.min(free, cap - held);
      // 木料、石料各最多占货栈三成，免得把陶丝茶漆挤没地方放
      return good === 'wood' || good === 'stone' ? Math.min(free, Math.round(this.capacity(b) * 0.3) - held) : free;
    }
    if (b.type === 'silk') return SILK_COCOON_CAP - b.cocoon;
    if (b.type === 'smithy') return ORE_CAP - b.ore;
    if (b.type === 'apothecary') return PLAGUE.herbCap - b.herb;
    return SAP_CAP - b.sap;
  }
  deposit(b, good, amt) {
    const n = Math.min(amt, Math.max(0, this.room(b, good)));
    if (b.type === 'granary') b[good] += n;
    else if (b.type === 'warehouse') b.goods[good] = (b.goods[good] || 0) + n;
    else b[FIELD[good]] += n;
    return n;
  }
  // 「调入」：派运工去别的仓库（没设调入的）把这种货拉过来
  storeFetch(b) {
    if (b.haulOut || !(b.staff > 0) || !b.store) return;
    for (const g in b.store) {
      if (b.store[g].mode !== 'get' || this.room(b, g) < 10) continue;
      const r = this.route(b, o => o.type === b.type && o !== b && this.storeMode(o, g) !== 'get' && this.held(o, g) >= 5);
      if (r) { b.haulOut = true; this.spawn('hauler', b, r.path, { target: r.target, good: g }); return; }
    }
  }
  capacity(b) { return Math.round((BUILDINGS[b.type].capacity || 0) * (LV_MULT[b.lvl || 1] || 1)); }

  // ---------- 工人与升级（玩家指令） ----------
  maxWorkers(b) { return Math.round((BUILDINGS[b.type].workers || 0) * (LV_MULT[b.lvl || 1] || 1)); }
  setWorkers(b, n) {
    const max = this.maxWorkers(b);
    if (!max) return;
    n = Math.max(0, Math.min(max, Math.round(n)));
    b.want = n >= max ? null : n;
  }
  upgradeCost(b) {
    const next = (b.lvl || 1) + 1, u = UPGRADE[next];
    if (!BUILDINGS[b.type].workers || !u) return null;
    return { level: next, money: Math.round(BUILDINGS[b.type].cost * u.money), wood: u.wood, stone: u.stone || 0, iron: u.iron || 0 };
  }
  // 返回 null 表示成功，否则返回原因
  upgrade(b) {
    const c = this.upgradeCost(b);
    if (!c) return '已是最高等级';
    if (this.money < c.money) return `铜钱不足（要 ${c.money} 文）`;
    if (this.storageStock('wood') < c.wood) return `木料不足（货栈里要有 ${c.wood}，先建伐木场）`;
    if (c.stone && this.storageStock('stone') < c.stone) return `石料不足（货栈里要有 ${c.stone}，先建采石场）`;
    if (c.iron && this.storageStock('iron') < c.iron) return `铁器不足（货栈里要有 ${c.iron}，铁矿 → 冶铁坊）`;
    this.money -= c.money;
    this.storageTake('wood', c.wood);
    this.cur.cons.wood += c.wood;
    if (c.iron) { this.storageTake('iron', c.iron); this.cur.cons.iron += c.iron; }
    if (c.stone) { this.storageTake('stone', c.stone); this.cur.cons.stone += c.stone; }
    const keepFull = b.want == null;
    b.lvl = c.level;
    if (!keepFull) b.want = Math.min(b.want, this.maxWorkers(b));
    this.w.emit('update', b);
    this.msg(`${BUILDINGS[b.type].name}升到 ${c.level} 级：工人上限 ${this.maxWorkers(b)}${BUILDINGS[b.type].capacity ? `，容量 ${this.capacity(b)}` : ''}`, 'good');
    return null;
  }
  // 从 from 出发沿路找最近的、满足 test 的建筑，返回 { path, target }
  route(from, test) {
    const goals = new Map();
    for (const g of this.w.buildings.values()) {
      if (g === from || !test(g)) continue;
      for (const k of this.w.roadsNear(g)) if (!goals.has(k)) goals.set(k, g.id);
    }
    const path = this.w.findPath(this.w.roadsNear(from), new Set(goals.keys()));
    return path ? { path, target: goals.get(path[path.length - 1]) } : null;
  }
  sendCart(b, good, amount) {
    const need = Math.min(amount, 40);
    const r = this.route(b, g => this.room(g, good) >= need);
    if (!r) return false;
    b.cartOut = true;
    this.spawn('cart', b, r.path, { target: r.target, carry: amount, good });
    return true;
  }

  updateGrower(b, dm, months, good, yieldAmt, label) {
    if (!this.w.isConnected(b)) { b.status = '未与官道连通'; b.icon = '无路'; b.active = false; return; }
    if (b.type === 'lumber' && b.growth < 1 && !this.w.treesAround(b.i, b.j, b.size, FELL_RADIUS)) {
      b.active = false; b.icon = '断料'; b.status = `附近三格的树砍光了，等树长回来（约 ${REGROW_MONTHS} 个月），或在别的林边另建`; return;
    }
    if (b.growth < 1) {
      const sg = seasonGrowth(b.type, this.t);   // 冬天田里停长，其余月份快些
      b.growth = Math.min(1, b.growth + dm / months * b.eff * sg);
      b.active = b.eff > 0 && sg > 0;
      b.icon = b.eff <= 0 ? '缺工' : null;
      if (sg <= 0 && b.staff > 0) { b.status = `${label}过冬，开春再长（正月过后）`; b.icon = null; return; }
      const BUSY = { mine: '矿工开采中', quarry: '石匠凿石中', lumber: '伐木中', fishery: '撒网捕鱼中', grove: '割漆中', teagarden: '采茶制茶中', meadow: '牧草生长中' };
      b.status = b.eff <= 0 ? (b.type === 'farm' || b.type === 'mulberry' ? '无人做工，庄稼停长' : '无人做工') : b.staff < b.need ? '人手不足，进度缓慢' : (BUSY[b.type] || `${label}生长中`);
      return;
    }
    b.active = false;
    if (b.cartOut) { b.status = '推车运送中'; b.icon = null; return; }
    if (this.sendCart(b, good, yieldAmt)) { b.growth = 0; b.status = '推车运送中'; b.icon = null; this.cur.prod[good] += yieldAmt; if (b.type === 'lumber') this.fellTrees(b, FELL_PER_HARVEST); }
    else if (good === 'herb' && this.countType('apothecary')) { b.status = '药铺的草药还够用，晒好的先存着'; b.icon = null; }
    else { b.status = `已收获，${BUILDINGS[STORE_OF[good]].name}满了或到不了`; b.icon = '满仓'; }
  }

  // 伐木场砍掉最近的几棵树；树桩过些月份长回来
  fellTrees(b, n) {
    const W = this.w, R = FELL_RADIUS, cands = [];
    for (let y = b.j - R; y < b.j + b.size + R; y++) for (let x = b.i - R; x < b.i + b.size + R; x++) {
      if (!W.inside(x, y)) continue;
      const k = W.idx(x, y);
      if (W.tree[k]) cands.push([Math.hypot(x + 0.5 - b.i - b.size / 2, y + 0.5 - b.j - b.size / 2), k]);
    }
    cands.sort((a, c) => a[0] - c[0]);
    for (const [, k] of cands.slice(0, n)) { this.regrow.push([k, this.t + REGROW_MONTHS * (0.85 + Math.random() * 0.3), W.tree[k]]); W.tree[k] = 0; }
    if (cands.length) { W.emit('trees'); this.fsDirty = true; }
  }
  regrowTrees() {
    const W = this.w;
    let changed = false;
    this.regrow = this.regrow.filter(([k, at, kind]) => {
      if (at > this.t) return true;
      if (!W.road[k] && W.occ[k] < 0 && W.type[k] === T_GRASS) { W.tree[k] = kind || 1; changed = true; }
      return false;
    });
    if (changed) { W.emit('trees'); this.fsDirty = true; }
  }

  updateSilk(b, dm) {
    if (!this.w.isConnected(b)) { b.status = '未与官道连通'; b.icon = '无路'; b.active = false; return; }
    b.active = false; b.icon = null;
    if (b.eff <= 0) { b.status = '无人做工'; b.icon = '缺工'; }
    else if (b.cocoon >= SILK_BATCH && b.out < 40) {
      b.prog += dm / SILK_MONTHS * b.eff;
      b.active = true;
      if (b.prog >= 1) { b.prog = 0; b.cocoon -= SILK_BATCH; b.out += SILK_OUT; this.cur.cons.cocoon += SILK_BATCH; this.cur.prod.silk += SILK_OUT; }
      b.status = b.staff < b.need ? '人手不足，织得慢' : '缫丝织绸中';
    } else if (b.cocoon < SILK_BATCH) { b.status = '断料：等待桑园送来蚕茧'; b.icon = '断料'; }
    else { b.status = '丝绸堆满，等待运走'; b.icon = '满仓'; }
    if (b.out >= SILK_OUT && !b.cartOut) {
      if (this.sendCart(b, 'silk', b.out)) b.out = 0;
      else { b.status = '货栈满了或到不了'; b.icon = '满仓'; }
    }
  }

  // ---------- 畜牧 ----------
  herdCap(b) { return Math.round(HERDS[b.type].cap * (LV_MULT[b.lvl || 1] || 1)); }
  updateRanch(b, dm) {
    if (!this.w.isConnected(b)) { b.status = '未与官道连通'; b.icon = '无路'; b.active = false; return; }
    const H = HERDS[b.type], cap = this.herdCap(b), tend = Math.min(1, b.eff);
    b.active = false; b.icon = null;
    // 喂料：按存栏头数吃
    const want = b.herd * H.eat * dm;
    const fed = b.herd > 0 && b.feed >= want;
    if (fed) { b.feed -= want; this.cur.cons[H.feed] += want; b.hunger = 0; }
    else { this.cur.cons[H.feed] += b.feed; b.feed = 0; b.hunger += dm; }
    if (b.staff <= 0) { b.status = '无人照料'; b.icon = '缺工'; }
    else if (!fed) {
      b.status = H.feed === 'hay' ? '断料：没有草料（草场 → 牧场）' : '断料：没有饲料粮（运工去粮仓拉）';
      b.icon = '饿';
      // 饿上一个月就开始掉膘、病死、贱卖，存栏减少
      if (b.hunger > 1) b.herd = Math.max(1, b.herd - b.herd * 0.15 * dm);
    } else {
      b.active = true;
      if (b.herd >= 2) b.herd += b.herd * H.breed * dm * tend;
      if (H.milk) b.milk += b.herd * H.milk * dm * tend;
      if (H.egg) b.egg += b.herd * H.egg * dm * tend;
      if (H.wool) b.wool += b.herd * H.wool * dm * tend;
      b.status = b.staff < b.need ? '人手不足，出产少' : H.milk ? '放牧挤奶中' : H.egg ? '下蛋中' : H.sell ? `养马中（全城 ${this.horses()} 匹${this.horsePower() ? '，已换马车' : `，够 ${HORSE_NEED} 匹换马车`}）` : '育肥中';
    }
    // 出栏：存栏接近上限就宰杀一批成肉；马卖给官府作军马
    if (b.herd > cap * 0.9 && b.staff > 0) {
      const k = Math.floor(b.herd - cap * 0.7);
      if (k > 0 && H.sell) { b.herd -= k; const coin = k * H.sell; this.money += coin; this.cur.commerce += coin; this.record.horsesSold = (this.record.horsesSold || 0) + k; }
      else if (k > 0) { b.herd -= k; b.meat += k * H.meat; }
    }
    b.herd = Math.min(b.herd, cap);
    for (const g of ['milk', 'egg', 'wool', 'meat']) b[g] = Math.min(b[g], 120);
    // 送货：奶、蛋、肉送粮仓，羊毛送纺织坊；攒够一车就走
    if (!b.cartOut) for (const g of ['milk', 'egg', 'wool', 'meat']) {
      if (b[g] < 15) continue;
      const amt = Math.floor(b[g]);
      if (this.sendCart(b, g, amt)) { b[g] -= amt; this.cur.prod[g] += amt; break; }
      if (g === 'wool') continue; // 没有纺织坊，羊毛先堆着
      b.icon = '满仓'; b.status = '粮仓满了或到不了';
    }
    // 饲料粮：不够一个半月的量就派运工去粮仓拉
    if (H.feed === 'food' && !b.haulOut && b.staff > 0 && b.feed < b.herd * H.eat * 1.5) {
      const r = this.route(b, g => g.type === 'granary' && g.food >= 5);
      if (r) { b.haulOut = true; this.spawn('hauler', b, r.path, { target: r.target, good: 'food' }); }
    }
  }

  updateTextile(b, dm) {
    if (!this.w.isConnected(b)) { b.status = '未与官道连通'; b.icon = '无路'; b.active = false; return; }
    b.active = false; b.icon = null;
    if (b.eff <= 0) { b.status = '无人做工'; b.icon = '缺工'; }
    else if (b.wool >= WEAVE_BATCH && b.out < 40) {
      b.prog += dm / WEAVE_MONTHS * b.eff;
      b.active = true;
      if (b.prog >= 1) { b.prog = 0; b.wool -= WEAVE_BATCH; b.out += CLOTH_OUT; this.cur.cons.wool += WEAVE_BATCH; this.cur.prod.cloth += CLOTH_OUT; }
      b.status = b.staff < b.need ? '人手不足，织得慢' : '纺线织布中';
    } else if (b.wool < WEAVE_BATCH) { b.status = '断料：等待牧场送来羊毛'; b.icon = '断料'; }
    else { b.status = '毛布堆满，等待运走'; b.icon = '满仓'; }
    if (b.out >= CLOTH_OUT && !b.cartOut) {
      if (this.sendCart(b, 'cloth', b.out)) b.out = 0;
      else { b.status = '货栈满了或到不了'; b.icon = '满仓'; }
    }
  }

  updateLacquer(b, dm) {
    if (!this.w.isConnected(b)) { b.status = '未与官道连通'; b.icon = '无路'; b.active = false; return; }
    b.active = false; b.icon = null;
    if (b.eff <= 0) { b.status = '无人做工'; b.icon = '缺工'; }
    else if (b.sap >= LACQUER_BATCH && b.wood >= LACQUER_WOOD && b.out < 40) {
      b.prog += dm / LACQUER_MONTHS * b.eff;
      b.active = true;
      if (b.prog >= 1) {
        b.prog = 0; b.sap -= LACQUER_BATCH; b.wood -= LACQUER_WOOD; b.out += LACQUER_OUT;
        this.cur.cons.sap += LACQUER_BATCH; this.cur.cons.wood += LACQUER_WOOD; this.cur.prod.lacquer += LACQUER_OUT;
      }
      b.status = b.staff < b.need ? '人手不足，髹漆慢' : '髹漆制器中';
    } else if (b.sap < LACQUER_BATCH) { b.status = b.wood < LACQUER_WOOD ? '断料：缺生漆和木料' : '断料：等待漆林送来生漆'; b.icon = '断料'; }
    else if (b.wood < LACQUER_WOOD) { b.status = '断料：缺木料（伐木场 → 货栈，运工去取）'; b.icon = '断料'; }
    else { b.status = '漆器堆满，等待运走'; b.icon = '满仓'; }
    // 木料不够两批时，派运工去最近的货栈取
    if (b.wood < LACQUER_WOOD * 2 && !b.haulOut && b.staff > 0) {
      const r = this.route(b, g => g.type === 'warehouse' && (g.goods.wood || 0) >= 1);
      if (r) { b.haulOut = true; this.spawn('hauler', b, r.path, { target: r.target, good: 'wood' }); }
    }
    if (b.out >= LACQUER_OUT && !b.cartOut) {
      if (this.sendCart(b, 'lacquer', b.out)) b.out = 0;
      else { b.status = '货栈满了或到不了'; b.icon = '满仓'; }
    }
  }

  // 冶铁坊、酒坊：原料够一批就开工，产出攒够一车送货栈；缺料派运工去仓库取
  updateCraft(b, dm, C) {
    if (!this.w.isConnected(b)) { b.status = '未与官道连通'; b.icon = '无路'; b.active = false; return; }
    b.active = false; b.icon = null;
    const lack = C.ins.filter(([f, n]) => b[f] < n);
    if (b.eff <= 0) { b.status = '无人做工'; b.icon = '缺工'; }
    else if (!lack.length && b.out < 40) {
      b.prog += dm / C.months * b.eff;
      b.active = true;
      if (b.prog >= 1) {
        b.prog = 0;
        for (const [f, n] of C.ins) { b[f] -= n; this.cur.cons[CONS_OF[f] || f] += n; }
        b.out += C.n; this.cur.prod[C.out] += C.n;
      }
      b.status = b.staff < b.need ? C.slow : C.busy;
    } else if (lack.length) { b.status = '断料：' + lack.map(l => l[2]).join('；'); b.icon = '断料'; }
    else { b.status = `${C.full}堆满，等待运走`; b.icon = '满仓'; }
    // 最缺的那样原料先去拉
    const specs = haulSpecs(b).map(H => ({ H, ratio: b[H.field] / C.ins.find(([f]) => f === H.field)[1] })).filter(x => x.ratio < 2 && b[x.H.field] < x.H.cap - 5).sort((x, y) => x.ratio - y.ratio);
    if (specs.length && !b.haulOut && b.staff > 0) for (const { H } of specs) {
      const r = this.route(b, g => g.type === H.from && (H.from === 'granary' ? g.food >= 5 : this.spare(g, H.good) >= 1));
      if (r) { b.haulOut = true; this.spawn('hauler', b, r.path, { target: r.target, good: H.good }); break; }
    }
    if (b.out >= C.n && !b.cartOut) {
      if (this.sendCart(b, C.out, b.out)) b.out = 0;
      else { b.status = '货栈满了或到不了'; b.icon = '满仓'; }
    }
  }

  // ---------- 大工程：分期运料、动工 ----------
  // 货栈里这种货能拿走多少（大工程要的先留着）
  spare(wh, g) { return Math.max(0, Math.min(wh.goods[g] || 0, this.storageStock(g) - this.reserved(g))); }
  // 在建大工程还缺的料：货栈里先替它留着
  reserved(g) {
    let n = 0;
    // 派出的运工还没到货栈时，料也得留着，所以按还差的全数留
    for (const b of this.w.buildings.values()) if (MONUMENTS[b.type] && b.stage < 3) n += this.monumentNeed(b)[g] || 0;
    return n;
  }
  monumentNeed(b) {
    const st = MONUMENTS[b.type].stages[b.stage];
    if (!st) return {};
    const out = {};
    for (const g in st) if (b.mat[g] < st[g]) out[g] = st[g] - b.mat[g];
    return out;
  }
  updateMonument(b, dm) {
    const M = MONUMENTS[b.type];
    if (!this.w.isConnected(b)) { b.status = '未与官道连通'; b.icon = '无路'; b.active = false; return; }
    b.active = false; b.icon = null;
    if (b.stage >= 3) { b.status = '已经建成'; b.active = true; return; }
    const need = this.monumentNeed(b), lack = Object.keys(need);
    // 已在路上的料不再重复派人去拉
    const todo = {}; for (const g of lack) { const left = need[g] - (b.inbound[g] || 0); if (left > 0) todo[g] = left; }
    const nm = g => GOOD_NAME[g];
    if (b.staff <= 0) { b.status = `第${'一二三'[b.stage]}期：没有工匠`; b.icon = '缺工'; }
    else if (lack.length) {
      b.status = `第${'一二三'[b.stage]}期备料：还差 ${lack.map(g => `${nm(g)} ${Math.ceil(need[g])}`).join('、')}`;
      // 运工去货栈拉料，最多几路同时跑
      for (let n = b.haulers || 0; n < MONUMENT_HAULERS; n++) {
        const want = Object.keys(todo);
        if (!want.length) break;
        const r = this.route(b, g => g.type === 'warehouse' && want.some(x => (g.goods[x] || 0) >= 1));
        if (!r) { if (!b.haulers) { b.icon = '断料'; b.status += '（货栈里没有）'; } break; }
        const wh = this.w.buildings.get(r.target), good = want.sort((x, y) => todo[y] - todo[x]).find(x => (wh.goods[x] || 0) >= 1);
        const plan = Math.min(MONUMENT_TRIP, Math.ceil(todo[good]));
        b.haulers = (b.haulers || 0) + 1;
        b.inbound[good] = (b.inbound[good] || 0) + plan;
        this.spawn('hauler', b, r.path, { target: r.target, good, monument: true, plan });
        todo[good] -= plan;
        if (todo[good] <= 0) delete todo[good];
      }
    } else {
      b.prog += dm / M.months * Math.min(1.5, b.eff);
      b.active = true;
      b.status = `第${'一二三'[b.stage]}期动工中：${Math.round(b.prog * 100)}%`;
      if (b.prog >= 1) {
        b.prog = 0;
        for (const g in b.mat) { this.cur.cons[g] += b.mat[g]; b.mat[g] = 0; }
        b.stage++;
        b.level = b.stage >= 3 ? 2 : 1;
        this.w.emit('update', b);
        if (b.stage >= 3) { this._drum = this._wen = undefined; this.fsDirty = true; this.w.recomputeAll(); this.msg(`${BUILDINGS[b.type].name}落成！`, 'good'); this.emit('monument', b); }
        else this.msg(`${BUILDINGS[b.type].name}第${'一二三'[b.stage - 1]}期完工`, 'good');
      }
    }
  }
  // 鼓楼建成后，十格内的建筑火险涨得慢
  drumCover(b) {
    const d = this._drum === undefined || this._drumT !== Math.floor(this.t * 4) ? (this._drumT = Math.floor(this.t * 4), this._drum = [...this.w.buildings.values()].find(x => x.type === 'drumtower' && x.stage >= 3) || null) : this._drum;
    return d && Math.hypot(b.i - d.i, b.j - d.j) <= MONUMENTS.drumtower.fireRadius;
  }
  wenmiaoCover(b) {
    const d = this._wen === undefined || this._wenT !== Math.floor(this.t * 4) ? (this._wenT = Math.floor(this.t * 4), this._wen = [...this.w.buildings.values()].find(x => x.type === 'wenmiao' && x.stage >= 3) || null) : this._wen;
    return d && Math.hypot(b.i - d.i - 1.5, b.j - d.j - 1.5) <= MONUMENTS.wenmiao.eduRadius;
  }

  // 药铺：有草药郎中才出诊，每趟用掉几份
  updateApothecary(b, dt) {
    if (!this.w.isConnected(b)) { b.status = '未与官道连通'; b.icon = '无路'; b.active = false; return; }
    if (b.staff > 0 && !b.doctorOut && b.herb < PLAGUE.herbPerTrip) { b.status = '断药：等待药圃送来草药'; b.icon = '断料'; b.active = false; return; }
    const was = b.doctorOut;
    this.updateRoamer(b, dt, 'doctor', 'doctorOut', 5, 38, '郎中出诊', '坐堂问诊');
    if (!was && b.doctorOut) { b.herb -= PLAGUE.herbPerTrip; this.cur.cons.herb += PLAGUE.herbPerTrip; }
  }

  updateKiln(b, dm) {
    if (!this.w.isConnected(b)) { b.status = '未与官道连通'; b.icon = '无路'; b.active = false; return; }
    b.active = false; b.icon = null;
    if (b.eff <= 0) { b.status = '无人做工，窑火已熄'; b.icon = '缺工'; }
    else if (b.out < KILN_OUT_CAP) {
      b.prog += dm / KILN_MONTHS * b.eff;
      b.active = true;
      if (b.prog >= 1) { b.prog = 0; b.out += KILN_YIELD; this.cur.prod.pottery += KILN_YIELD; }
      b.status = b.staff < b.need ? '人手不足，窑火不旺' : '烧制陶器中';
    } else { b.status = '陶器堆满，等待运走'; b.icon = '满仓'; }
    if (b.out >= KILN_YIELD && !b.cartOut) {
      if (this.sendCart(b, 'pottery', b.out)) b.out = 0;
      else { b.status = '货栈满了或到不了'; b.icon = '满仓'; }
    }
  }

  updateMarket(b, dt) {
    if (!this.w.isConnected(b)) { b.status = '未与官道连通'; b.icon = '无路'; b.active = false; return; }
    b.active = b.staff > 0;
    b.icon = b.staff > 0 ? null : '缺工';
    if (b.staff <= 0) { b.status = '无人做工'; return; }
    const s = b.stock;
    b.status = s.food > 0 ? '营业中' : '缺粮，等待挑夫';
    if (!this.isWorkTime()) { b.status = '夜里收市'; return; }
    // 两名挑夫：一个跑粮仓、一个跑货栈，可以同时在路上；找不到可取的货就歇一秒再找
    const out = (b.outTo ||= { granary: false, warehouse: false });
    b.pcd = (b.pcd || 0) - dt;
    if ((!out.granary || !out.warehouse) && b.pcd <= 0) {
      const lack = g => s[g] < MARKET_WANT[g];
      // 粮食优先：缺粮时先去粮仓，其次轮流取货
      const toGranary = () => FOODS.some(lack) ? this.route(b, g => g.type === 'granary' && FOODS.some(f => lack(f) && g[f] >= 1)) : null;
      const free = w => this.storageStock(w) - this.reserved(w) >= 1;
      const toWarehouse = () => MARKET_WARES.some(lack) ? this.route(b, g => g.type === 'warehouse' && MARKET_WARES.some(w => lack(w) && g.goods[w] >= 1 && free(w))) : null;
      const foodFirst = s.food < MARKET_WANT.food * 0.6 || b.lastTrip === 'warehouse';
      const g1 = () => out.granary ? null : toGranary(), w1 = () => out.warehouse ? null : toWarehouse();
      const r = foodFirst ? (g1() || w1()) : (w1() || g1());
      if (r) {
        const ty = this.w.buildings.get(r.target).type;
        b.lastTrip = ty; out[ty] = true; b.porterOut = out.granary && out.warehouse;
        this.spawn('porter', b, r.path, { target: r.target }).tripType = ty;
      } else b.pcd = 1;
    }
    b.cd -= dt;
    if ((b.peddlers || 0) < ((b.lvl || 1) >= 3 ? 3 : 2) && b.cd <= 0 && MARKET_GOODS.some(g => s[g] > 0)) {
      const starts = this.w.roadsNear(b);
      if (starts.length) {
        b.peddlers = (b.peddlers || 0) + 1;
        b.cd = 6 / b.eff * (WORK_END - WORK_START);   // 夜里收市，白天出得勤些
        // 货郎真的挑货出门：从集市货存里分走一担
        const load = Object.fromEntries(MARKET_GOODS.map(g => [g, Math.min(s[g], g === 'food' ? 200 : STAPLES.includes(g) ? 120 : 40)]));
        for (const g in load) s[g] -= load[g];
        const wk = this.spawn('peddler', b, [starts[(Math.random() * starts.length) | 0]], { roam: 40, load });
        void wk;
      }
    }
  }

  updateRoamer(b, dt, kind, flag, cd, steps, busy, idle) {
    if (!this.w.isConnected(b)) { b.status = '未与官道连通'; b.icon = '无路'; b.active = false; return; }
    b.active = b.staff > 0;
    b.icon = b.staff > 0 ? null : '缺工';
    if (b.staff <= 0) { b.status = '无人做工'; return; }
    b.status = b[flag] ? busy : idle;
    b.cd -= dt;
    if (!this.isWorkTime() && !NIGHT_WALKERS.includes(kind)) { if (!b[flag]) b.status = '夜里歇息，天亮再上街'; return; }
    if (!b[flag] && b.cd <= 0) {
      const starts = this.w.roadsNear(b);
      if (starts.length) {
        b[flag] = true;
        // 只在白天出门的，白天出得勤些，一天下来巡游的趟数不变
        b.cd = cd / b.eff * (NIGHT_WALKERS.includes(kind) ? 1 : WORK_END - WORK_START);
        this.spawn(kind, b, [starts[(Math.random() * starts.length) | 0]], { roam: steps });
      }
    }
  }

  // ---------- 民居 ----------
  // 返回 [可达等级, 下一级缺什么]
  houseEval(b) {
    const out = [];
    let lv = 1;
    const need = (ok, text) => { if (!ok) out.push(text); return ok; };
    const l2 = need(b.hasWater, '需要水源（水井或临河）') & need(staple(b) > 0, '需要集市货郎送粮');
    if (!l2) return [lv, out];
    lv = 2;
    const l3 = need(b.faith, '需要祭司巡游（祠庙）') & need(b.fs >= FENGSHUI_L3, `风水需达到 ${FENGSHUI_L3}（当前 ${b.fs.toFixed(1)}）`);
    if (!l3) return [lv, out];
    lv = 3;
    const l4 = need(b.pottery > 0, '需要陶器（陶窑 → 货栈 → 集市）') & need(b.fun, '需要说书人巡游（茶楼）') & need(b.fs >= FENGSHUI_L4, `风水需达到 ${FENGSHUI_L4}（当前 ${b.fs.toFixed(1)}）`);
    if (!l4) return [lv, out];
    lv = 4;
    if (!b.elite) return [COMMON_MAX, []];   // 平民宅最高到府邸
    const kinds = stapleKinds(b);
    const l5 = need(b.silk > 0, '需要丝绸（桑园 → 丝坊 → 货栈 → 集市）') & need(b.health, '需要郎中行医（药圃 → 药铺）') & need(kinds >= 2, `需要两种主食（粟米、稻米、麦子任两种，现有 ${kinds} 种：河边建稻田、旱地建麦田）`) & need(b.fs >= FENGSHUI_L5, `风水需达到 ${FENGSHUI_L5}（当前 ${b.fs.toFixed(1)}）`);
    if (!l5) return [lv, out];
    lv = 5;
    const side = SIDE_FOODS.filter(f => b[f] > 0).length;
    const l6 = need(b.tea > 0, '需要茶叶（山脚茶园 → 货栈 → 集市）') & need(b.lacquer > 0, '需要漆器（漆林 → 漆坊 → 货栈 → 集市）')
      & need(b.edu, '需要塾师讲学（书院）') & need(side >= 1, '需要副食：鱼或肉（渔坊、牧场 → 粮仓 → 集市）')
      & need(b.fs >= FENGSHUI_L6, `风水需达到 ${FENGSHUI_L6}（当前 ${b.fs.toFixed(1)}）`);
    if (!l6) return [lv, out];
    lv = 6;
    const l7 = need(side >= 3, `需要三种副食（鱼、肉、奶、蛋任三种，现有 ${side} 种）`) & need(kinds >= 3, `需要三种主食（粟米、稻米、麦子，现有 ${kinds} 种）`) & need(b.opera, '需要戏班演出（戏楼）')
      & need(b.fs >= FENGSHUI_L7, `风水需达到 ${FENGSHUI_L7}（当前 ${b.fs.toFixed(1)}）`);
    if (!l7) return [lv, out];
    return [MAX_LEVEL, []];
  }

  houseNeeds(b) {
    if (!this.w.hasAccess(b)) return ['两格内需要道路'];
    if (!this.w.isConnected(b)) return ['道路未与官道连通'];
    if (b.level === 0) return b.elite ? (this.eliteReady(b).length ? this.eliteReady(b) : ['等富户搬来']) : ['等待移民入住'];
    return this.houseEval(b)[1];
  }

  updateHouse(b, dt) {
    const k = this.w.idx(b.i, b.j);
    b.hasWater = this.w.water[k] > 0;
    // 风水 = 形势（山水、园林、作坊远近）+ 五行（坐向与周边的生克）
    b.wxInfo = this.w.houseWuxing(b);
    b.fsBase = this.w.fengshui[k];
    b.fs = b.fsBase + b.wxInfo.delta;
    b.faith = b.faithUntil > this.t;
    b.fun = b.funUntil > this.t;
    b.edu = b.eduUntil > this.t || !!this.wenmiaoCover(b);   // 文庙附近的人家都算有教化
    b.opera = b.operaUntil > this.t;
    b.health = b.healthUntil > this.t;
    let target;
    if (b.level === 0) target = 0;
    else if (!this.w.isConnected(b)) target = b.elite ? 0 : 1;
    else target = this.houseEval(b)[0];
    // 富户：条件不够大宅时不降成平民宅，而是陆续搬走（刚搬来几个月内不走）
    if (b.elite && b.level >= ELITE_MIN && target < ELITE_MIN) {
      b.evo = 0;
      if (this.t < (b.grace ?? -1)) { b.icon = b.icon || '升'; return; }
      b.icon = '衰'; b.down += dt;
      if (b.down > 12) {
        b.down = 0;
        b.pop = Math.max(0, b.pop - Math.max(1, Math.ceil(b.pop * 0.2)));
        if (this.t - (this.lastEliteMsg ?? -9) > 1) { this.lastEliteMsg = this.t; this.msg(`一户${HOUSE_LEVELS[b.level].name}的富户嫌这里不够体面，陆续搬走：${this.houseEval(b)[1][0] || ''}`, 'warn'); }
        if (b.pop <= 0) { b.level = 0; this.fsDirty = true; this.w.emit('update', b); }
      }
      return;
    }
    b.icon = b.level === 0 ? null : !b.hasWater ? '渴' : b.pop > 0 && staple(b) <= 0 ? '饥' : null;
    if (target > b.level) {
      b.down = 0; b.evo += dt;
      if (!b.icon) b.icon = '升';
      if (b.evo > 3) {
        b.evo = 0; b.level++;
        this.w.emit('update', b);
        if (b.level >= 3) { this.fsDirty = true; this.msg(`一座民居升为${HOUSE_LEVELS[b.level].name}`, 'good'); }
      }
    } else if (target < b.level) {
      b.evo = 0; b.down += dt;
      if (!b.icon || b.icon === '升') b.icon = '衰';
      if (b.down > 12) {
        b.down = 0;
        if (b.level >= 3) this.fsDirty = true;
        b.level--;
        const cap = HOUSE_LEVELS[b.level].cap;
        if (b.pop > cap) b.pop = cap;
        this.w.emit('update', b);
        if (this.t - (this.lastDownMsg ?? -9) > 0.5) {
          this.lastDownMsg = this.t;
          const why = this.houseEval(b)[1][0] || '需求未满足';
          this.msg(`${HOUSE_LEVELS[b.level + 1].name}衰败为${HOUSE_LEVELS[b.level].name}：${why}`, 'warn');
        }
      }
    } else { b.evo = 0; b.down = 0; }
  }

  updateImmigration(dt) {
    this.immTimer -= dt;
    if (this.immTimer > 0) return;
    this.immTimer = 1.0;
    if (this.walkers.filter(w => w.kind === 'immigrant').length >= 16) return;
    const entryK = this.w.idx(this.w.entry.i, this.w.entry.j);
    const cands = [];
    for (const b of this.w.buildings.values()) {
      if (b.type !== 'house') continue;
      const cap = b.level === 0 ? (b.elite ? HOUSE_LEVELS[ELITE_MIN].cap : LOT_IMMIGRANTS) : HOUSE_LEVELS[b.level].cap;
      const vac = cap - b.pop - b.incoming;
      if (b.elite && b.level === 0 && this.eliteReady(b).length) continue;   // 宅邸地条件不够，富户不来
      if (vac > 0 && !b.ill && this.w.isConnected(b)) cands.push([b, vac]);   // 闹疫病的人家没人敢搬进去
    }
    if (!cands.length) return;
    cands.sort((a, b) => (b[0].level > 0) - (a[0].level > 0) || b[1] - a[1]);
    const [house, vac] = cands[Math.floor(Math.random() * Math.min(4, cands.length))];
    const path = this.w.findPath([entryK], this.w.roadsNear(house, 2));
    if (!path) return;
    const n = Math.min(vac, 1 + Math.floor(Math.random() * 4));
    house.incoming += n;
    this.spawn('immigrant', null, path, { target: house.id, carry: n });
  }

  // ---------- 步行者 ----------
  spawn(kind, home, path, opt = {}) {
    const wk = {
      id: this.nextWalker++, kind, home: home ? home.id : -1, target: opt.target ?? -1,
      path, idx: 0, prog: 0, speed: SPEED[kind] * (0.9 + Math.random() * 0.2) * ((kind === 'cart' || kind === 'hauler') && this.horsePower() ? HORSE_SPEED : 1),
      horse: (kind === 'cart' || kind === 'hauler') && this.horsePower(),
      carry: opt.carry || 0, good: opt.good || null, load: opt.load || zeros(MARKET_GOODS),
      phase: opt.roam ? 'roam' : 'out', steps: opt.roam || 0,
      served: new Set(), visited: new Set([path[0]]), dead: false, monument: !!opt.monument, plan: opt.plan || 0,
    };
    this.walkers.push(wk);
    if (wk.phase === 'roam') this.serve(wk, path[0]);
    if (path.length === 1) this.reachEnd(wk);
    return wk;
  }

  advance(wk, dt) {
    if (wk.kind === 'boat') { this.advanceBoat(wk, dt); return; }
    if (wk.approach > 0) { wk.approach = Math.max(0, wk.approach - wk.speed * dt); return; }
    if (wk.phase === 'gone') { wk.depart += wk.speed * dt; if (wk.depart > 8) wk.dead = true; return; }
    const here = wk.path[Math.min(wk.idx, wk.path.length - 1)];
    wk.prog += wk.speed * dt * (this.w.road[here] === 2 || this.w.isBridge(here) ? PAVED_SPEED : 1);
    let guard = 0;
    while (wk.prog >= 1 && !wk.dead && guard++ < 8) {
      if (wk.idx >= wk.path.length - 1) { this.reachEnd(wk); continue; }
      wk.prog -= 1;
      wk.idx++;
      const k = wk.path[wk.idx];
      if (!this.w.road[k]) { this.kill(wk); return; }
      if (wk.phase === 'roam') { wk.visited.add(k); this.serve(wk, k); }
      if (wk.idx >= wk.path.length - 1) this.reachEnd(wk);
    }
  }

  current(wk) { return wk.path[Math.min(wk.idx, wk.path.length - 1)]; }
  setPath(wk, path) { wk.path = path; wk.idx = 0; if (path.length === 1) this.reachEnd(wk); }

  goHome(wk) {
    const home = this.w.buildings.get(wk.home);
    if (!home) { this.kill(wk); return; }
    const path = this.w.findPath([this.current(wk)], this.w.roadsNear(home));
    if (!path) { this.kill(wk); return; }
    wk.phase = 'back';
    this.setPath(wk, path);
  }

  reachEnd(wk) {
    if (wk.dead) return;
    const W = this.w;
    if (wk.phase === 'roam') {
      if (wk.steps-- > 0) {
        const cur = this.current(wk);
        const prev = wk.idx > 0 ? wk.path[wk.idx - 1] : -1;
        const nb = W.roadNeighbors(cur);
        const open = nb.filter(k => !W.block[k]);   // 路障挡住巡游的人
        let opts = open.filter(k => k !== prev && !wk.visited.has(k));
        if (!opts.length) opts = open.filter(k => k !== prev);
        if (!opts.length) opts = open.length ? open : nb.filter(k => k === prev);
        if (!opts.length) { this.goHome(wk); return; }
        wk.path.push(this.pickRoam(wk, opts));
        if (wk.idx > 64) { wk.path = wk.path.slice(wk.idx - 1); wk.idx = 1; }
        return;
      }
      this.goHome(wk);
      return;
    }
    if (wk.phase === 'leave') { wk.phase = 'gone'; wk.depart = 0; return; }
    if (wk.phase === 'out' && wk.kind === 'caravan') {
      const tp = W.buildings.get(wk.target);
      if (tp) this.doTrade(tp, wk);
      const back = W.findPath([this.current(wk)], [W.idx(W.entry.i, W.entry.j)]);
      if (!back) { wk.dead = true; return; }
      wk.phase = 'leave';
      this.setPath(wk, back);
      return;
    }
    if (wk.phase === 'out' && wk.kind === 'fireman') {
      const tgt = W.buildings.get(wk.target);
      if (tgt && tgt.burning) {
        tgt.burning = false; tgt.fireRisk = 0; tgt.burnT = 0; tgt.fireTeam = false;
        tgt.cond = Math.max(5, tgt.cond - 15);
        this.record.firesOut++;
        this.msg(`水龙队扑灭了${this.nameOf(tgt)}的大火`, 'good');
      }
      this.goHome(wk);
      return;
    }
    if (wk.phase === 'out') {
      const tgt = W.buildings.get(wk.target);
      if (wk.kind === 'immigrant') {
        if (tgt) {
          tgt.incoming = Math.max(0, tgt.incoming - wk.carry);
          const cap = tgt.level === 0 ? (tgt.elite ? HOUSE_LEVELS[ELITE_MIN].cap : LOT_IMMIGRANTS) : HOUSE_LEVELS[tgt.level].cap;
          tgt.pop = Math.min(cap, tgt.pop + wk.carry);
          if (tgt.level === 0 && tgt.elite) {
            // 富户带着家当搬来，直接住成大宅；几个月内等货郎、郎中上门
            tgt.level = ELITE_MIN; tgt.grace = this.t + ELITE_GRACE;
            Object.assign(tgt, { food: Math.max(tgt.food, 30), silk: Math.max(tgt.silk, 4), pottery: Math.max(tgt.pottery, 4), healthUntil: Math.max(tgt.healthUntil, this.t + 2), faithUntil: Math.max(tgt.faithUntil, this.t + 2), funUntil: Math.max(tgt.funUntil, this.t + 2) });
            this.fsDirty = true; W.emit('update', tgt);
            this.msg('一户富户搬进了宅邸，住成大宅', 'good');
          } else if (tgt.level === 0) { tgt.level = 1; W.emit('update', tgt); }
        }
        wk.carry = 0; wk.dead = true;
        return;
      }
      if (wk.kind === 'hauler' && wk.monument) {
        const home = W.buildings.get(wk.home);
        if (tgt && home && tgt.type === 'warehouse') {
          const n = Math.max(0, Math.min(wk.plan || MONUMENT_TRIP, tgt.goods[wk.good] || 0));
          tgt.goods[wk.good] -= n; wk.carry = n;
        }
        this.goHome(wk);
        return;
      }
      if (wk.kind === 'hauler' && (W.buildings.get(wk.home)?.type === 'warehouse' || W.buildings.get(wk.home)?.type === 'granary')) {
        const home = W.buildings.get(wk.home);
        if (tgt && tgt.type === home.type) { const n = Math.max(0, Math.min(30, this.held(tgt, wk.good), this.room(home, wk.good))); this.takeFrom(tgt, wk.good, n); wk.carry = n; }
        this.goHome(wk);
        return;
      }
      if (wk.kind === 'hauler') {
        const home = W.buildings.get(wk.home), H = home && haulSpec(home, wk.good);
        if (tgt && H && tgt.type === H.from) {
          const have = H.from === 'granary' ? tgt[H.good] : this.spare(tgt, H.good);
          const n = Math.max(0, Math.min(H.trip, have, H.cap - home[H.field]));
          if (H.from === 'granary') tgt[H.good] -= n; else tgt.goods[H.good] -= n;
          wk.carry = n;
        }
        this.goHome(wk);
        return;
      }
      if (wk.kind === 'cart') {
        if (tgt) wk.carry -= this.deposit(tgt, wk.good, wk.carry);
        // 没卸完：改送下一处有空位的仓库
        if (wk.carry >= 1 && (wk.reroutes = (wk.reroutes || 0) + 1) <= 3) {
          const goals = new Map();
          for (const g of W.buildings.values()) if (g !== tgt && this.room(g, wk.good) >= 1) for (const k of W.roadsNear(g)) if (!goals.has(k)) goals.set(k, g.id);
          const path = W.findPath([this.current(wk)], new Set(goals.keys()));
          if (path) { wk.target = goals.get(path[path.length - 1]); this.setPath(wk, path); return; }
        }
      } else if (wk.kind === 'porter' && tgt) {
        const home = W.buildings.get(wk.home);
        const s = home ? home.stock : { food: 0, pottery: 0, silk: 0 };
        if (tgt.type === 'granary') for (const f of FOODS) {
          const big = STAPLES.includes(f);
          const n = Math.min(f === 'food' ? 160 : big ? 100 : 60, tgt[f], Math.max(0, MARKET_WANT[f] + (big ? 60 : 20) - s[f]));
          tgt[f] -= n; wk.load[f] = n;
        }
        if (tgt.type === 'warehouse') for (const g of MARKET_WARES) {
          // 大工程还缺的料先留着，挑夫只拿多出来的
          const spare = Math.max(0, Math.min(tgt.goods[g], this.storageStock(g) - this.reserved(g)));
          const n = Math.min(60, spare, Math.max(0, MARKET_WANT[g] + 20 - s[g]));
          tgt.goods[g] -= n; wk.load[g] = n;
        }
      }
      this.goHome(wk);
      return;
    }
    const home = W.buildings.get(wk.home);
    if (home && (wk.kind === 'porter' || wk.kind === 'peddler')) for (const g of MARKET_GOODS) { home.stock[g] += wk.load[g] || 0; wk.load[g] = 0; }
    if (home && wk.kind === 'hauler' && wk.monument && wk.carry > 0) { home.mat[wk.good] = (home.mat[wk.good] || 0) + wk.carry; wk.carry = 0; }
    else if (home && wk.kind === 'hauler' && wk.carry > 0 && STORES.has(home.type)) { wk.carry -= this.deposit(home, wk.good, wk.carry); wk.carry = 0; }
    else if (home && wk.kind === 'hauler' && wk.carry > 0) { const H = haulSpec(home, wk.good); if (H) home[H.field] += wk.carry; wk.carry = 0; }
    if (home && wk.kind === 'cart' && wk.carry >= 1) {
      if (home.out && typeof home.out === 'object') home.out[wk.good] = (home.out[wk.good] || 0) + wk.carry;
      else if (typeof home.out === 'number') home.out += wk.carry;
      else if (typeof home[wk.good] === 'number') home[wk.good] += wk.carry;
      wk.carry = 0;
    }
    this.kill(wk);
  }

  // 路口选择：偏向附近有需要的民居的那条路（按需求加权随机）
  houseWants(wk, b) {
    if (wk.served.has(b.id)) return false;
    if (wk.kind === 'watchman') return b.fireRisk > 40;
    if (wk.kind === 'mason') return b.cond < 75 && b.type !== 'ruin';
    if (b.type !== 'house' || b.pop <= 0) return false;
    if (wk.kind === 'doctor') return b.ill || b.sick > 40 || (b.level >= 4 && b.healthUntil - this.t < 3);
    if (wk.kind === 'constable') return b.type === 'house' && b.crime > 40;
    if (wk.kind === 'taxman') return b.type === 'house' && b.pop > 0 && b.taxUntil - this.t < 2;
    if (wk.kind === 'peddler') return staple(b) < b.pop * 1.2 || (b.level >= 4 && STAPLES.some(g => b[g] < b.pop * 0.3)) || (b.level >= 2 && b.iron < b.pop * 0.03) || (b.level >= 4 && b.wine < b.pop * 0.06) || (b.level >= 3 && (b.pottery < b.pop * 0.1 || SIDE_FOODS.reduce((a, f) => a + b[f], 0) < b.pop * 0.1)) || (b.level >= 4 && (b.silk < b.pop * 0.08 || b.cloth < b.pop * 0.04)) || (b.level >= 5 && (b.tea < b.pop * 0.06 || b.lacquer < b.pop * 0.05));
    if (wk.kind === 'priest') return b.faithUntil - this.t < 3;
    if (wk.kind === 'teller') return b.level >= 3 && b.funUntil - this.t < 3;
    if (wk.kind === 'scholar') return b.level >= 5 && b.eduUntil - this.t < 3;
    if (wk.kind === 'actor') return b.level >= 6 && b.operaUntil - this.t < 3;
    return false;
  }
  pickRoam(wk, opts) {
    if (opts.length === 1) return opts[0];
    const W = this.w;
    const w = opts.map(k => {
      const i = k % W.N, j = (k / W.N) | 0;
      let score = 1;
      for (let y = j - 3; y <= j + 3; y++) for (let x = i - 3; x <= i + 3; x++) {
        const b = W.buildingAt(x, y);
        if (b && this.houseWants(wk, b)) score += 3;
      }
      return score;
    });
    let r = Math.random() * w.reduce((a, b) => a + b, 0);
    for (let n = 0; n < opts.length; n++) { r -= w[n]; if (r <= 0) return opts[n]; }
    return opts[opts.length - 1];
  }

  serve(wk, k) {
    const W = this.w, i = k % W.N, j = (k / W.N) | 0;
    const home = W.buildings.get(wk.home);
    if (!home) return;
    for (let y = j - 2; y <= j + 2; y++) for (let x = i - 2; x <= i + 2; x++) {
      const b = W.buildingAt(x, y);
      if (!b || wk.served.has(b.id)) continue;
      if (wk.kind === 'watchman') { wk.served.add(b.id); b.fireRisk = 0; continue; }
      if (wk.kind === 'mason') { wk.served.add(b.id); if (b.type !== 'ruin') b.cond = 100; continue; }
      if (b.type !== 'house') continue;
      wk.served.add(b.id);
      if (wk.kind === 'peddler') {
        const s = wk.load;
        const give = (field, want) => {
          const n = Math.min(Math.max(0, want - b[field]), s[field]);
          if (n <= 0) return;
          b[field] += n; s[field] -= n;
          const coin = n * PRICE[field];
          this.money += coin; this.cur.commerce += coin;
        };
        // 主食：各样都给一些，凑出多样；只有一样时给足
        const kindsHere = STAPLES.filter(g => s[g] > 0).length || 1;
        for (const g of STAPLES) give(g, b.pop * 2.2 / kindsHere * (kindsHere > 1 ? 1.2 : 1));
        if (b.level >= WANT_FROM.iron) give('iron', b.pop * 0.1);
        if (b.level >= WANT_FROM.wine) give('wine', b.pop * 0.25);
        if (b.level >= 3) { for (const f of SIDE_FOODS) give(f, b.pop * 0.4); give('pottery', b.pop * 0.35); }
        if (b.level >= 4) { give('silk', b.pop * 0.3); give('cloth', b.pop * 0.2); }
        if (b.level >= 5) { give('tea', b.pop * 0.25); give('lacquer', b.pop * 0.2); }
      } else if (wk.kind === 'priest') b.faithUntil = this.t + FAITH_MONTHS;
      else if (wk.kind === 'teller') b.funUntil = this.t + FUN_MONTHS;
      else if (wk.kind === 'scholar') b.eduUntil = this.t + EDU_MONTHS;
      else if (wk.kind === 'actor') b.operaUntil = this.t + OPERA_MONTHS;
      else if (wk.kind === 'taxman') b.taxUntil = this.t + TAX_MONTHS;
      else if (wk.kind === 'constable') b.crime = 0;
      else if (wk.kind === 'doctor') {
        b.sick = 0; b.healthUntil = this.t + HEALTH_MONTHS;
        if (b.ill) { b.ill = false; b.illLoss = 0; this.record.cured = (this.record.cured || 0) + 1; }
      }
    }
  }

  kill(wk) {
    if (wk.dead) return;
    wk.dead = true;
    const home = this.w.buildings.get(wk.home);
    if (home) {
      if (wk.kind === 'cart') home.cartOut = false;
      if (wk.kind === 'hauler') {
        if (wk.monument) { home.haulers = Math.max(0, (home.haulers || 1) - 1); if (home.inbound) home.inbound[wk.good] = Math.max(0, (home.inbound[wk.good] || 0) - (wk.plan || 0)); }
        else home.haulOut = false;
      }
      if (wk.kind === 'porter') { if (home.outTo && wk.tripType) home.outTo[wk.tripType] = false; home.porterOut = false; }
      if (wk.kind === 'peddler') home.peddlers = Math.max(0, (home.peddlers || 1) - 1);
      if (wk.kind === 'priest') home.priestOut = false;
      if (wk.kind === 'teller') home.tellerOut = false;
      if (wk.kind === 'scholar') home.scholarOut = false;
      if (wk.kind === 'actor') home.actorOut = false;
      if (wk.kind === 'doctor') home.doctorOut = false;
      if (wk.kind === 'taxman') home.taxOut = false;
      if (wk.kind === 'constable') home.copOut = false;
      if (wk.kind === 'watchman') home.watchOut = false;
      if (wk.kind === 'mason') home.masonOut = false;
      if (wk.kind === 'fireman') home.teamOut = false;
    }
    if (wk.kind === 'fireman') { const t = this.w.buildings.get(wk.target); if (t) t.fireTeam = false; }
    if (wk.kind === 'immigrant') {
      const t = this.w.buildings.get(wk.target);
      if (t) t.incoming = Math.max(0, t.incoming - wk.carry);
    }
  }

  walkerPose(wk) {
    const N = this.w.N;
    if (wk.kind === 'boat') {
      const L = wk.pts.length - 1, a = Math.min(L, Math.floor(wk.s)), b = Math.min(L, a + 1), t = wk.s - a;
      const [ax, az] = wk.pts[a], [bx, bz] = wk.pts[b];
      const dir = wk.phase === 'away' ? -1 : 1;
      return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, dx: (bx - ax) * dir || 0, dz: (bz - az) * dir || -dir };
    }
    const a = wk.path[Math.min(wk.idx, wk.path.length - 1)];
    const b = wk.path[Math.min(wk.idx + 1, wk.path.length - 1)];
    const t = Math.min(1, wk.prog);
    if (wk.approach > 0 || wk.phase === 'gone') {
      const e = this.w.entry, off = wk.approach > 0 ? wk.approach : wk.depart;
      return { x: e.i + 0.5 - off, z: e.j + 0.5, dx: wk.approach > 0 ? 1 : -1, dz: 0 };
    }
    const ax = a % N + 0.5, az = ((a / N) | 0) + 0.5;
    const bx = b % N + 0.5, bz = ((b / N) | 0) + 0.5;
    return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, dx: bx - ax, dz: bz - az };
  }
}

export { GOOD_NAME };

function toCN(n) {
  const d = '〇一二三四五六七八九';
  if (n < 10) return d[n];
  if (n < 20) return '十' + (n % 10 ? d[n % 10] : '');
  if (n < 100) return d[Math.floor(n / 10)] + '十' + (n % 10 ? d[n % 10] : '');
  return String(n);
}
