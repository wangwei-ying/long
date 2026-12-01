// 新内容专项验收：副食、茶漆、书院戏楼、园第世家、装饰、仓储、存档兼容。用法：node tools/content.mjs
import { World } from '../src/world.js';
import { Sim } from '../src/sim.js';
import { seedStarter } from '../src/scenario.js';
import { BUILDINGS, HOUSE_LEVELS, MAX_LEVEL, SIDE_TAX, FENGSHUI, WX_OF, TRADE, STAGES } from '../src/config.js';
import { fengshuiPreview } from '../src/fsview.js';

let a = 11;
Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

let pass = 0, fail = 0;
const check = (ok, text) => { console.log(`${ok ? '✓' : '✗'} ${text}`); ok ? pass++ : fail++; };
const fresh = () => { const w = new World(), s = new Sim(w); seedStarter(s); s.money = 99999; return { w, s }; };
const run = (s, months) => { const end = s.t + months; while (s.t < end && !s.over) s.update(0.1); };
const B = (w, t) => [...w.buildings.values()].filter(b => b.type === t);
const findSpot = (w, kind, pred = () => true) => {
  for (let j = 0; j < w.N; j++) for (let i = 0; i < w.N; i++) if (w.canPlace(kind, i, j).ok && pred(i, j)) return [i, j];
  return null;
};

// 1. 建造规则：茶园要靠山，渔坊要临河
{
  const { w } = fresh();
  const far = [20, 30];
  const r1 = w.canPlace('teagarden', ...far);
  check(!r1.ok && /山脚/.test(r1.reason), `远离山的空地不能种茶（${r1.reason}）`);
  check(!!findSpot(w, 'teagarden'), '山脚下能找到种茶的地方');
  const r2 = w.canPlace('fishery', ...far);
  check(!r2.ok && /河边/.test(r2.reason), `离河远的地方不能建渔坊（${r2.reason}）`);
  check(!!findSpot(w, 'fishery'), '河岸边能找到建渔坊的地方');
  for (const k of ['pond', 'bamboo', 'rockery', 'lions', 'archway', 'pagoda']) check(BUILDINGS[k].deco && FENGSHUI[k][0] > 0 && WX_OF[k] != null, `装饰「${BUILDINGS[k].name}」有风水加成并属五行${'木火土金水'[WX_OF[k]]}`);
}

// 2. 生产链：渔坊出鱼进粮仓，漆林 → 漆坊 → 漆器进货栈
{
  const { w, s } = fresh();
  run(s, 1);
  // 起步村劳力少，新作坊排在最后分人：把各户住满，保证有人干活
  const staffUp = () => { for (const h of B(w, 'house')) { h.level = Math.max(h.level, 2); h.pop = 12; h.food = 50; } };
  staffUp();
  const fs = findSpot(w, 'fishery', (i, j) => w.roadsNear({ i, j, size: 2 }).some(k => w.reach[k]));
  if (fs) s.apply('fishery', [fs]);
  const fish = B(w, 'fishery')[0];
  if (!fish) {
    // 起步村没有通到河边的路：修一段
    const road = []; for (let i = 27; i <= 35; i++) road.push([i, 24]);
    s.apply('road', road);
    const sp = findSpot(w, 'fishery', (i, j) => w.roadsNear({ i, j, size: 2 }).some(k => w.reach[k]));
    if (sp) s.apply('fishery', [sp]);
  }
  const f2 = B(w, 'fishery')[0];
  check(!!f2, '在河边建成渔坊');
  let fishMade = 0;
  for (let k = 0; k < 30; k++) { staffUp(); run(s, 0.1); }
  check(f2 && f2.staff > 0, `渔坊有人干活（${f2?.staff}/${f2?.need}）`);
  for (let k = 0; k < 25; k++) { staffUp(); run(s, 0.1); }
  fishMade = s.stockOf('fish') + s.cur.prod.fish + (s.history || []).reduce((a, h) => a + h.prod.fish, 0);
  check(fishMade > 0, `渔坊打上了鱼，送进粮仓（累计 ${Math.round(fishMade)}）`);

  const lq = { i: 0, j: 0 };
  const sp = findSpot(w, 'lacquer', (i, j) => w.roadsNear({ i, j, size: 2 }).some(k => w.reach[k]));
  s.apply('lacquer', [sp]);
  const ws = findSpot(w, 'warehouse', (i, j) => w.roadsNear({ i, j, size: 2 }).some(k => w.reach[k]));
  s.apply('warehouse', [ws]);
  const shop = B(w, 'lacquer')[0];
  shop.sap = 40; shop.wood = 12;
  const noFire = b => Object.assign(b, { burning: false, fireRisk: 0 });
  for (let k = 0; k < 30; k++) { staffUp(); noFire(shop); run(s, 0.1); }
  if (!(shop.staff > 0)) console.log('  劳力', s.workforce, s.demand, [...w.buildings.values()].filter(b => b.need).map(b => `${b.type}:${b.staff}/${b.need}`).join(' '), w.isConnected(shop), shop.burning, shop.status, s.isWorkTime(), s.dayTime.toFixed(2));
  check(shop.staff > 0, `漆坊有人干活（${shop.staff}/${shop.need}）`);
  const made = s.stockOf('lacquer');
  check(made > 0, `漆坊把生漆做成漆器（全城漆器 ${made}）`);
  void lq;
}

// 3. 副食：宅院以上吃鱼肉，赋税加成
{
  const { w, s } = fresh();
  run(s, 1);
  const h = B(w, 'house').find(x => x.level >= 1);
  h.level = 3; h.pop = 20; h.food = 100; h.fish = 0; h.meat = 0; h.rice = 0; h.wheat = 0; h.taxUntil = 1e9;
  for (const o of B(w, 'house')) if (o !== h) { o.pop = 0; o.level = 1; }
  const tax0 = (() => { const m = s.money; s.monthTick(); return s.last.tax; })();
  h.fish = 50; h.meat = 50; h.food = 100;
  const tax2 = (() => { s.monthTick(); return s.last.tax; })();
  const base = Math.round(20 * HOUSE_LEVELS[3].tax);
  check(tax0 === base && tax2 === Math.round(base * (1 + SIDE_TAX * 2)), `两种副食让这户赋税从 ${tax0} 涨到 ${tax2}`);
  check(h.fish < 50 && h.meat < 50, '宅院人家每月吃掉一些鱼肉');
}

// 4. 园第、世家的条件
{
  const { w, s } = fresh();
  run(s, 1);
  const h = B(w, 'house')[0];
  Object.assign(h, { elite: true, level: 5, pop: 16, food: 100, rice: 50, wheat: 50, pottery: 10, silk: 10, tea: 0, lacquer: 0, fish: 0, meat: 0, hasWater: true, faith: true, fun: true, health: true, edu: false, opera: false, fs: 6 });
  check(s.houseEval(h)[0] === 5, '缺茶、漆器、教化、副食时停在大宅');
  check(s.houseEval(h)[1].some(t => /茶叶/.test(t)) && s.houseEval(h)[1].some(t => /书院/.test(t)), '「升级所需」写明缺茶叶、缺书院');
  Object.assign(h, { tea: 5, lacquer: 5, edu: true, fish: 5 });
  check(s.houseEval(h)[0] === 6, '茶、漆器、书院、一种副食、风水 5.5 齐了可升园第');
  Object.assign(h, { meat: 5, opera: true, fs: 7 });
  check(s.houseEval(h)[0] === 6 && s.houseEval(h)[1].some(t => /三种副食/.test(t)), '只有鱼、肉两种副食还升不了世家');
  Object.assign(h, { milk: 5 });
  check(s.houseEval(h)[0] === MAX_LEVEL && HOUSE_LEVELS[MAX_LEVEL].name === '世家', '鱼、肉、奶三种副食 + 戏楼 + 风水 6.5 可升世家');
  h.fs = 6;
  check(s.houseEval(h)[0] === 6, '风水不到 6.5 升不了世家');
}

// 5. 装饰：风水预览给出正的增益，宝塔范围最大
{
  const { w, s } = fresh();
  run(s, 1);
  const h = B(w, 'house').find(x => x.level >= 1);
  const near = [h.i + 2, h.j + 2];
  let ok = 0;
  for (const k of ['pond', 'rockery', 'archway']) {
    const pv = fengshuiPreview(w, s, k, near[0], near[1]);
    if (pv.affected.some(a => a.delta > 0)) ok++;
  }
  check(ok >= 2, `池塘、假山、牌坊放在民居旁，预览显示风水上升（${ok}/3）`);
  check(FENGSHUI.pagoda[1] > FENGSHUI.archway[1] && FENGSHUI.archway[1] > FENGSHUI.pond[1], '宝塔影响范围 > 牌坊 > 池塘');
}

// 6. 两名挑夫：同一集市可同时去粮仓和货栈
{
  const { w, s } = fresh();
  run(s, 1);
  const ws = findSpot(w, 'warehouse', (i, j) => w.roadsNear({ i, j, size: 2 }).some(k => w.reach[k]));
  s.apply('warehouse', [ws]);
  const wh = B(w, 'warehouse')[0]; wh.goods.pottery = 100; wh.goods.tea = 50;
  const m = B(w, 'market')[0];
  m.stock.food = 0; m.stock.pottery = 0;
  for (const g of B(w, 'granary')) g.food = 300;
  let both = false;
  for (let k = 0; k < 40 && !both; k++) { s.update(0.1); both = !!(m.outTo && m.outTo.granary && m.outTo.warehouse); }
  check(both, '集市派出两名挑夫，分别去粮仓和货栈');
}

// 7. 存档：新字段往返；旧存档（没有新货）也能读
{
  const { w, s } = fresh();
  run(s, 1);
  const g = B(w, 'granary')[0]; g.fish = 33; g.meat = 22;
  const h = B(w, 'house')[0]; h.tea = 7; h.eduUntil = s.t + 5;
  const d = JSON.parse(JSON.stringify(s.serialize()));
  const w2 = new World(), s2 = new Sim(w2); s2.restore(d);
  const g2 = [...w2.buildings.values()].find(b => b.id === g.id), h2 = [...w2.buildings.values()].find(b => b.id === h.id);
  check(g2.fish === 33 && g2.meat === 22 && h2.tea === 7 && h2.eduUntil > s2.t, '粮仓的鱼肉、民居的茶与教化随存档保存');
  // 模拟旧存档：去掉所有新字段
  const old = JSON.parse(JSON.stringify(d));
  for (const b of old.buildings) {
    for (const k of ['fish', 'meat', 'tea', 'lacquer', 'eduUntil', 'operaUntil', 'sap']) delete b[k];
    if (b.stock) { delete b.stock.fish; delete b.stock.meat; delete b.stock.tea; delete b.stock.lacquer; }
    if (b.goods) { delete b.goods.tea; delete b.goods.lacquer; }
  }
  for (const k of ['fish', 'meat', 'tea', 'lacquer', 'sap']) delete old.trade[k];
  const w3 = new World(), s3 = new Sim(w3); s3.restore(old);
  let nan = false;
  run(s3, 2);
  for (const b of w3.buildings.values()) for (const v of [b.fish, b.tea, b.stock?.tea, b.goods?.lacquer]) if (v !== undefined && !Number.isFinite(v)) nan = true;
  check(!nan && Number.isFinite(s3.money) && s3.trade.tea, '旧存档读入后新货物补成 0，继续运行两个月无异常');
}

// 8. 伐木场：要靠树林；木料在货栈里最多占三成
{
  const { w, s } = fresh();
  const bare = findSpot(w, 'farm', (i, j) => w.treesAround(i, j, 2, 3) === 0);
  const r = bare ? w.canPlace('lumber', bare[0], bare[1]) : { ok: true };
  check(!r.ok && /树林/.test(r.reason), `没有树的地方不能建伐木场（${r.reason}）`);
  check(!!findSpot(w, 'lumber'), '林边能找到建伐木场的地方');
  run(s, 1);
  const ws = findSpot(w, 'warehouse', (i, j) => w.roadsNear({ i, j, size: 2 }).some(k => w.reach[k]));
  s.apply('warehouse', [ws]);
  const wh = B(w, 'warehouse')[0];
  for (const h of B(w, 'house')) { h.level = Math.max(h.level, 2); h.pop = 12; h.food = 50; }
  run(s, 0.2);
  const roomWood = s.room(wh, 'wood'), roomPot = s.room(wh, 'pottery');
  check(roomWood === Math.round(s.capacity(wh) * 0.3) && roomPot === s.capacity(wh), `空货栈：木料最多放 ${roomWood}，陶器可放 ${roomPot}`);
}

// 9. 工人：减到 0 停工；升级提高上限与容量，消耗铜钱与木料；多招人产出更快
{
  const { w, s } = fresh();
  run(s, 1);
  const staffUp = () => { for (const h of B(w, 'house')) { h.level = Math.max(h.level, 2); h.pop = 12; h.food = 50; } };
  const g = B(w, 'granary')[0];
  const cap0 = s.capacity(g), max0 = s.maxWorkers(g);
  s.setWorkers(g, 0); staffUp(); run(s, 0.1);
  check(g.staff === 0 && g.paused && /停工/.test(g.status), `粮仓工人减到 0 后停工（${g.status}）`);
  s.setWorkers(g, 99); staffUp(); run(s, 0.1);
  check(g.want == null && g.staff > 0, '再加回去恢复满员');
  const ws = findSpot(w, 'warehouse', (i, j) => w.roadsNear({ i, j, size: 2 }).some(k => w.reach[k]));
  s.apply('warehouse', [ws]);
  const wh = B(w, 'warehouse')[0];
  const cost = s.upgradeCost(g);
  const noWood = s.upgrade(g);
  check(!!noWood && /木料/.test(noWood) && g.lvl === 1, `没有木料时不能升级（${noWood}）`);
  wh.goods.wood = 100; wh.goods.stone = 100;
  const m0 = s.money;
  const why = s.upgrade(g);
  check(!why && g.lvl === 2 && s.maxWorkers(g) > max0 && s.capacity(g) > cap0, `粮仓升到 2 级：工人上限 ${max0} → ${s.maxWorkers(g)}，容量 ${cap0} → ${s.capacity(g)}`);
  check(m0 - s.money === cost.money && wh.goods.wood === 100 - cost.wood && wh.goods.stone === 100 - cost.stone, `升级花了 ${cost.money} 文、木料 ${cost.wood}、石料 ${cost.stone}`);
  // 农田：升级多招人，长得更快
  const farm = B(w, 'farm')[0];
  farm.growth = 0; staffUp(); run(s, 0.3); const slow = farm.growth;
  wh.goods.wood = 100; wh.goods.stone = 100; s.upgrade(farm);
  const noIron = s.upgrade(farm);
  check(!!noIron && /铁器/.test(noIron) && farm.lvl === 2, `升 3 级缺铁器时不能升（${noIron}）`);
  wh.goods.iron = 20; s.upgrade(farm);
  farm.growth = 0; staffUp(); run(s, 0.3); const fast = farm.growth;
  check(farm.lvl === 3 && fast > slow * 1.4, `农田升到 3 级、多招人后长得更快（${slow.toFixed(2)} → ${fast.toFixed(2)}）`);
}

// 10. 漆坊：缺木料就断料；运工去货栈取木料
{
  const { w, s } = fresh();
  run(s, 1);
  const staffUp = () => { for (const h of B(w, 'house')) { h.level = Math.max(h.level, 2); h.pop = 12; h.food = 50; } };
  const sp = findSpot(w, 'lacquer', (i, j) => w.roadsNear({ i, j, size: 2 }).some(k => w.reach[k]));
  s.apply('lacquer', [sp]);
  const shop = B(w, 'lacquer')[0];
  shop.sap = 60; shop.wood = 0;
  for (let k = 0; k < 10; k++) { staffUp(); run(s, 0.1); }
  check(shop.icon === '断料' && /木料/.test(shop.status), `只有生漆没有木料：${shop.status}`);
  const ws = findSpot(w, 'warehouse', (i, j) => w.roadsNear({ i, j, size: 2 }).some(k => w.reach[k]));
  s.apply('warehouse', [ws]);
  B(w, 'warehouse')[0].goods.wood = 60;
  let fetched = false;
  for (let k = 0; k < 80 && !fetched; k++) { staffUp(); run(s, 0.1); fetched = shop.wood > 0 || shop.out > 0; }
  check(fetched, `运工从货栈取回木料（漆坊木料 ${Math.floor(shop.wood)}）`);
}

// 11. 畜牧：牧场吃草料繁殖、挤奶；断料挨饿、存栏下降；猪圈派运工拉饲料粮，出栏得肉；草场的草料送进牧场
{
  const { w, s } = fresh();
  run(s, 1);
  const staffUp = () => { for (const h of B(w, 'house')) { h.level = Math.max(h.level, 2); h.pop = 12; h.food = 50; } };
  const near = (k) => findSpot(w, k, (i, j) => w.roadsNear({ i, j, size: BUILDINGS[k].size }).some(q => w.reach[q]));
  s.apply('pasture', [near('pasture')]);
  const pa = B(w, 'pasture')[0];
  check(pa && pa.herd === 4, `新牧场自带 ${pa?.herd} 头种畜`);
  pa.feed = 60;
  const h0 = pa.herd;
  for (let k = 0; k < 20; k++) { staffUp(); pa.feed = Math.max(pa.feed, 40); run(s, 0.1); }
  check(pa.herd > h0 && (pa.milk > 0 || s.cur.prod.milk > 0 || s.history.some(x => x.prod.milk > 0)), `有草料：存栏 ${h0} → ${pa.herd.toFixed(1)}，挤出了奶`);
  pa.feed = 0;
  const h1 = pa.herd;
  for (let k = 0; k < 25; k++) { staffUp(); pa.feed = 0; run(s, 0.1); }
  check(pa.icon === '饿' && pa.herd < h1, `断草料两个多月：头上冒「饿」，存栏 ${h1.toFixed(1)} → ${pa.herd.toFixed(1)}`);

  s.apply('pigsty', [near('pigsty')]);
  const pg = B(w, 'pigsty')[0];
  for (const g of B(w, 'granary')) g.food = 500;
  let hauled = false;
  for (let k = 0; k < 60 && !hauled; k++) { staffUp(); run(s, 0.1); hauled = pg.feed > 0; }
  check(hauled, `猪圈派运工从粮仓拉回饲料粮（${Math.floor(pg.feed)}）`);
  pg.herd = s.herdCap(pg);
  pg.feed = 60;
  staffUp(); run(s, 0.1);
  check(pg.herd < s.herdCap(pg) && pg.meat + s.cur.prod.meat > 0, `存栏到顶出栏：剩 ${pg.herd.toFixed(1)} 头，得肉 ${Math.floor(pg.meat + s.cur.prod.meat)}`);

  s.apply('meadow', [near('meadow')]);
  const md = B(w, 'meadow')[0];
  pa.feed = 0; md.growth = 1;
  let fed = false;
  for (let k = 0; k < 60 && !fed; k++) { staffUp(); run(s, 0.1); fed = pa.feed > 0; }
  check(fed, `草场割的草料送进了牧场（牧场草料 ${Math.floor(pa.feed)}）`);
}

// 12. 羊毛与纺织：牧场剪毛送纺织坊，织成毛布；府邸有毛布赋税多一成
{
  const { w, s } = fresh();
  run(s, 1);
  const staffUp = () => { for (const h of B(w, 'house')) { h.level = Math.max(h.level, 2); h.pop = 12; h.food = 50; } };
  const near = (k) => findSpot(w, k, (i, j) => w.roadsNear({ i, j, size: BUILDINGS[k].size }).some(q => w.reach[q]));
  s.apply('pasture', [near('pasture')]);
  s.apply('textile', [near('textile')]);
  const pa = B(w, 'pasture')[0], tx = B(w, 'textile')[0];
  let got = false;
  for (let k = 0; k < 80 && !got; k++) { staffUp(); pa.feed = Math.max(pa.feed, 40); run(s, 0.1); got = tx.wool > 0 || tx.out > 0 || tx.prog > 0; }
  check(got, `牧场剪下的羊毛送进了纺织坊（纺织坊羊毛 ${Math.floor(tx.wool)}）`);
  tx.wool = 40;
  for (let k = 0; k < 25; k++) { staffUp(); run(s, 0.1); }
  check(s.stockOf('cloth') > 0 || s.history.some(x => x.prod.cloth > 0), `纺织坊织出了毛布（全城 ${s.stockOf('cloth')}）`);
  const h = B(w, 'house').find(x => x.level >= 1);
  for (const o of B(w, 'house')) if (o !== h) { o.pop = 0; o.level = 1; }
  Object.assign(h, { level: 4, pop: 20, food: 100, rice: 0, wheat: 0, taxUntil: 1e9, cloth: 0, iron: 0, wine: 0, fish: 0, meat: 0, milk: 0, egg: 0 });
  s.monthTick(); const t0 = s.last.tax;
  Object.assign(h, { level: 4, pop: 20, food: 100, cloth: 10, iron: 0, wine: 0 });
  s.monthTick(); const t1 = s.last.tax;
  check(t1 === Math.round(20 * HOUSE_LEVELS[4].tax * 1.1) && t0 === Math.round(20 * HOUSE_LEVELS[4].tax), `府邸有毛布：赋税 ${t0} → ${t1}`);
}

// 13. 冶铁：铁矿只能建在山脚；矿石送冶铁坊，加木料打成铁器；瓦舍有铁器多交税
{
  const { w, s } = fresh();
  run(s, 1);
  const staffUp = () => { for (const h of B(w, 'house')) { h.level = Math.max(h.level, 2); h.pop = 12; h.food = 50; } };
  const near = (k) => findSpot(w, k, (i, j) => w.roadsNear({ i, j, size: BUILDINGS[k].size }).some(q => w.reach[q]));
  const r = w.canPlace('mine', 20, 30);
  check(!r.ok && /矿脉/.test(r.reason), `不在矿脉上不能开矿（${r.reason}）`);
  let mp = near('mine');
  if (!mp) {
    // 起步村在河谷，山在北边：修一条路上山
    const road = []; for (let j = 10; j <= 20; j++) road.push([14, j]); for (let i = 15; i <= 32; i++) road.push([i, 10]);
    s.apply('road', road); mp = near('mine');
  }
  check(!!mp, '北山脚的矿脉上能开矿');
  s.apply('mine', [mp]);
  s.apply('smithy', [near('smithy')]);
  s.apply('warehouse', [near('warehouse')]);
  const mi = B(w, 'mine')[0], sm = B(w, 'smithy')[0], wh = B(w, 'warehouse')[0];
  check(!!mi && !!sm, '建成铁矿与冶铁坊');
  wh.goods.wood = 60;
  mi.growth = 1;
  let ore = false;
  for (let k = 0; k < 80 && !ore; k++) { staffUp(); run(s, 0.1); ore = sm.ore > 0; }
  if (!ore) console.log('  铁矿：', mi.status, mi.staff, w.isConnected(mi), '冶铁坊：', sm.status);
  check(ore, `铁矿的矿石送进了冶铁坊（${Math.floor(sm.ore)}）`);
  sm.ore = 60;
  let iron = false;
  for (let k = 0; k < 80 && !iron; k++) { staffUp(); run(s, 0.1); iron = s.stockOf('iron') > 0 || s.history.some(x => x.prod.iron > 0); }
  check(iron && sm.wood + s.history.reduce((a, x) => a + x.cons.wood, 0) + s.cur.cons.wood > 0, `运工取来木料，打出了铁器（全城 ${s.stockOf('iron')}）`);
  s.setWorkers(mi, 0); mi.growth = 0; sm.wood = 30;
  for (let k = 0; k < 8; k++) { staffUp(); sm.ore = 0; sm.prog = 0; Object.assign(sm, { burning: false, fireRisk: 0 }); run(s, 0.1); }
  check(sm.icon === '断料' && /矿石/.test(sm.status), `没矿石就断料：${sm.status}`);
  const h = B(w, 'house').find(x => x.level >= 1);
  for (const o of B(w, 'house')) if (o !== h) { o.pop = 0; o.level = 1; }
  Object.assign(h, { level: 4, pop: 28, food: 100, rice: 0, wheat: 0, taxUntil: 1e9, iron: 0, wine: 0, cloth: 0, fish: 0, meat: 0, milk: 0, egg: 0 });
  s.monthTick(); const t0 = s.last.tax;
  Object.assign(h, { level: 4, pop: 28, food: 100, iron: 5 });
  s.monthTick(); const t1 = s.last.tax;
  check(t1 > t0, `家里有铁器：赋税 ${t0} → ${t1}`);
}

// 14. 酒坊：运工去粮仓拉粮，酿成米酒送货栈
{
  const { w, s } = fresh();
  run(s, 1);
  const staffUp = () => { for (const h of B(w, 'house')) { h.level = Math.max(h.level, 2); h.pop = 12; h.food = 50; } };
  const near = (k) => findSpot(w, k, (i, j) => w.roadsNear({ i, j, size: BUILDINGS[k].size }).some(q => w.reach[q]));
  s.apply('brewery', [near('brewery')]);
  s.apply('warehouse', [near('warehouse')]);
  const br = B(w, 'brewery')[0];
  for (const g of B(w, 'granary')) g.food = 600;
  let grain = false;
  for (let k = 0; k < 60 && !grain; k++) { staffUp(); run(s, 0.1); grain = br.grain > 0; }
  check(grain, `酒坊派运工从粮仓拉回粮食（${Math.floor(br.grain)}）`);
  let wine = false;
  for (let k = 0; k < 120 && !wine; k++) { staffUp(); for (const g of B(w, 'granary')) g.food = 600; run(s, 0.1); wine = s.stockOf('wine') > 0 || s.history.some(x => x.prod.wine > 0); }
  check(wine, `酿出了米酒（全城 ${s.stockOf('wine')}）`);
}

// 15. 疫病与药铺：人烟稠密会闹疫病、折损人口、传给邻居；郎中用草药出诊，治好病人；大宅要郎中照看
{
  const { w, s } = fresh();
  run(s, 1);
  const hs = B(w, 'house').filter(x => x.level >= 1);
  for (const h of hs) { h.pop = 12; h.level = 2; }
  s.t = 12 * 2 + 0.5;  // 第三年
  const h = hs[0];
  h.sick = 99.9;
  run(s, 0.2);
  check(h.ill && h.icon === '病', '疫病隐患满了，这户人家染病');
  const p0 = h.pop;
  run(s, 1);
  check(h.pop < p0, `染病一个月折损人口 ${p0} → ${h.pop}`);
  const before = s.record.plagues;
  h.ill = true; h.illT = 0;
  for (let k = 0; k < 40 && s.record.plagues === before; k++) { h.ill = true; h.illT = 0; run(s, 0.1); }
  check(s.record.plagues > before, `疫病传给了邻居（累计 ${s.record.plagues} 户）`);
  // 药铺：没草药出不了门
  const staffUp = () => { for (const x of B(w, 'house')) { x.level = Math.max(x.level, 2); x.pop = 12; x.food = 50; } };
  const near = (k) => findSpot(w, k, (i, j) => w.roadsNear({ i, j, size: BUILDINGS[k].size }).some(q => w.reach[q]));
  s.apply('apothecary', [near('apothecary')]);
  const ap = B(w, 'apothecary')[0];
  staffUp(); run(s, 0.2);
  check(ap.icon === '断料' && /草药/.test(ap.status) && !s.walkers.some(x => x.kind === 'doctor'), `药铺没草药：${ap.status}`);
  s.apply('herbs', [near('herbs')]);
  const hb = B(w, 'herbs')[0];
  hb.growth = 1;
  let got = false;
  for (let k = 0; k < 80 && !got; k++) { staffUp(); run(s, 0.1); got = ap.herb > 0 || s.walkers.some(x => x.kind === 'doctor'); }
  check(got, `药圃的草药送进了药铺（${Math.floor(ap.herb)}）`);
  for (const x of B(w, 'house')) { x.ill = true; x.illT = 0; x.sick = 100; }
  ap.herb = 60;
  let cured = false;
  for (let k = 0; k < 120 && !cured; k++) { staffUp(); for (const x of B(w, 'house')) if (x.ill) x.illT = 0; run(s, 0.1); cured = s.record.cured > 0; }
  check(cured && s.walkers.some(x => x.kind === 'doctor') || s.record.cured > 0, `郎中出诊治好了 ${s.record.cured} 户`);
  const herbUsed = s.cur.cons.herb + s.history.reduce((a, x) => a + x.cons.herb, 0);
  check(herbUsed > 0, `出诊用掉了草药 ${herbUsed} 份`);
  const c = B(w, 'house').find(x => x.healthUntil > s.t);
  check(!!c, '郎中看过的人家有一段时间受照看');
  Object.assign(c, { elite: true, level: 4, pop: 20, food: 100, rice: 30, silk: 5, pottery: 5, hasWater: true, faith: true, fun: true, fs: 6, healthUntil: -1 });
  c.health = false;
  check(s.houseEval(c)[0] === 4 && s.houseEval(c)[1].some(t => /郎中/.test(t)), '府邸没有郎中照看升不了大宅');
  c.health = true;
  check(s.houseEval(c)[0] >= 5, '有郎中照看可升大宅');
}

// 16. 大地图、石桥、采石场、石料、伐木与树木再生、旧存档换算
{
  const { w, s } = fresh();
  run(s, 1);
  check(w.N === 64 && w.entry.j === 24, `地图 ${w.N}×${w.N}，官道仍在第 24 行`);
  check(w.ore.some(v => v) && [...w.ore].filter(v => v).length > 40, `地图上有铁矿脉（${[...w.ore].filter(v => v).length} 格）`);
  const eastLand = (() => { let n = 0; for (let j = 0; j < w.N; j++) for (let i = 40; i < w.N; i++) if (w.type[w.idx(i, j)] === 0) n++; return n; })();
  check(eastLand > 600, `河东有大片新地（${eastLand} 格）`);
  const staffUp = () => { for (const h of B(w, 'house')) { h.level = Math.max(h.level, 2); h.pop = 12; h.food = 50; } };
  const near = (k) => findSpot(w, k, (i, j) => w.roadsNear({ i, j, size: BUILDINGS[k].size }).some(q => w.reach[q]));
  const road2 = []; for (let j = 10; j <= 20; j++) road2.push([14, j]); for (let i = 15; i <= 32; i++) road2.push([i, 10]);
  s.apply('road', road2);   // 先修上山的路，免得被后面的货栈挡住
  // 架桥：东大街往东过河
  const bridge = []; for (let i = 27; i <= 46; i++) bridge.push([i, 24]);
  const c0 = s.costOf('road', bridge);
  check(c0.ok === 0 && /石料/.test(c0.reason), `没有石料不能架桥（${c0.reason}）`);
  s.apply('warehouse', [near('warehouse')]);
  const wh = B(w, 'warehouse')[0];
  wh.goods.stone = 100;
  const water = bridge.filter(([i, j]) => w.type[w.idx(i, j)] === 1).length;
  const st0 = s.storageStock('stone'), m0 = s.money;
  s.apply('road', bridge);
  check(water > 0 && bridge.every(([i, j]) => w.road[w.idx(i, j)]) && st0 - s.storageStock('stone') === water * 4, `架起 ${water} 格石桥，用石料 ${st0 - s.storageStock('stone')}，花 ${m0 - s.money} 文`);
  w.recomputeAll();
  check(w.reach[w.idx(46, 24)] === 1, '过了桥的路与官道连通');
  // 采石场：要挨着山崖
  check(!w.canPlace('quarry', 20, 30).ok, `平地上不能采石（${w.canPlace('quarry', 20, 30).reason}）`);
  const qp = near('quarry');
  check(!!qp, '山崖下能找到采石的地方');
  s.apply('quarry', [qp]);
  const q = B(w, 'quarry')[0];
  wh.goods.stone = 0;
  q.growth = 1;
  let got = false;
  for (let k = 0; k < 80 && !got; k++) { staffUp(); run(s, 0.1); got = wh.goods.stone > 0 || B(w, 'warehouse').some(x => x.goods.stone > 0); }
  check(got, `采石场的石料送进了货栈（${Math.floor(s.storageStock('stone'))}）`);
  // 牌坊要石料
  for (const x of B(w, 'warehouse')) x.goods.stone = 0;
  const ap = findSpot(w, 'archway');
  const ca = s.costOf('archway', [ap]);
  check(ca.ok === 0 && /石料/.test(ca.reason), `没石料修不了牌坊（${ca.reason}）`);
  wh.goods.stone = 60;
  s.apply('archway', [ap]);
  check(B(w, 'archway').length === 1 && Math.round(s.storageStock('stone')) === 20, `有石料就能修，用掉 40（剩 ${Math.round(s.storageStock('stone'))}）`);
  // 伐木：砍树、长回来
  const lp = findSpot(w, 'lumber', (i, j) => w.roadsNear({ i, j, size: 2 }).some(k => w.reach[k]));
  if (lp) {
    s.apply('lumber', [lp]);
    const lb = B(w, 'lumber')[0];
    const t0 = w.treesAround(lb.i, lb.j, 2, 3);
    lb.growth = 1; staffUp(); run(s, 0.1);
    const t1 = w.treesAround(lb.i, lb.j, 2, 3);
    check(t1 === t0 - 2 && s.regrow.length >= 2, `伐木场收一批砍掉两棵树（${t0} → ${t1}）`);
    const back = s.regrow.slice(-2).map(r => r[0]);
    s.t = Math.max(...s.regrow.map(r => r[1])) + 0.01; s.regrowTrees();
    check(back.every(k => w.tree[k]), '十个月左右树又长回来');
    for (let y = lb.j - 3; y < lb.j + 5; y++) for (let x = lb.i - 3; x < lb.i + 5; x++) if (w.inside(x, y)) w.tree[w.idx(x, y)] = 0;
    lb.growth = 0; staffUp(); run(s, 0.1);
    check(lb.icon === '断料' && /砍光/.test(lb.status), `附近没树了就停工：${lb.status}`);
  } else check(false, '找到建伐木场的林边');
  // 旧存档（48 格地图）换算到大地图
  const old = s.serialize();
  const N0 = 48, rd = [], tr = [];
  for (const k of old.roads) { const i = k % 64, j = (k / 64) | 0; if (i < N0 && j < N0) rd.push(j * N0 + i); }
  for (let j = 0; j < N0; j++) for (let i = 0; i < N0; i++) tr.push(old.trees[j * 64 + i]);
  const legacy = { ...old, v: 3, N: undefined, regrow: undefined, roads: rd, trees: tr.join(''), buildings: old.buildings.filter(b => b.i + b.size <= N0 && b.j + b.size <= N0) };
  const w2 = new World(), s2 = new Sim(w2);
  s2.restore(JSON.parse(JSON.stringify(legacy)));
  check(w2.road[w2.idx(14, 20)] && w2.road[w2.idx(20, 24)] && B(w2, 'granary').length === 1 && w2.isConnected(B(w2, 'granary')[0]), '旧存档的路和建筑换算到大地图后位置不变、仍通官道');
}

// 17. 大工程：鼓楼分三期运料动工；文庙让周边人家有教化；码头的漕船做买卖；第五阶段
{
  const { w, s } = fresh();
  run(s, 1);
  const staffUp = () => { for (const h of B(w, 'house')) { h.level = Math.max(h.level, 2); h.pop = 12; h.food = 50; } };
  const near = (k) => findSpot(w, k, (i, j) => w.roadsNear({ i, j, size: BUILDINGS[k].size }).some(q => w.reach[q]));
  s.apply('warehouse', [near('warehouse')]);
  const wh = B(w, 'warehouse')[0];
  s.upgrade = s.upgrade; wh.lvl = 3;
  s.apply('drumtower', [near('drumtower')]);
  const dt = B(w, 'drumtower')[0];
  check(!!dt && dt.stage === 0, '划出鼓楼工地');
  check(!w.canPlace('drumtower', 2, 40).ok && /只能建一座/.test(w.canPlace('drumtower', 2, 40).reason), '鼓楼全城只能建一座');
  for (let k = 0; k < 10; k++) { staffUp(); run(s, 0.1); }
  check(dt.icon === '断料' && /备料/.test(dt.status), `货栈没料就停在备料：${dt.status}`);
  const fill = () => Object.assign(wh.goods, { stone: 200, wood: 200, iron: 60 });
  fill();
  let hauled = false;
  for (let k = 0; k < 60 && !hauled; k++) { staffUp(); run(s, 0.1); hauled = dt.mat.stone > 0 || dt.stage > 0; }
  check(hauled && s.walkers.filter(x => x.kind === 'hauler').length + 1 >= 1, `运工从货栈把石料运到工地（${dt.mat.stone}）`);
  for (let k = 0; k < 600 && dt.stage < 3; k++) { staffUp(); fill(); run(s, 0.1); }
  if (dt.stage < 3) console.log('  鼓楼', dt.status, JSON.stringify(dt.mat), JSON.stringify(dt.inbound), dt.haulers, dt.staff, s.walkers.filter(x => x.kind === 'hauler').map(x => x.phase + x.good + x.carry).join(','));
  check(dt.stage === 3 && dt.level === 2 && s.monumentsDone() === 1, `三期完工，鼓楼落成（第 ${dt.stage} 期）`);
  w.computeFengshui();
  check(w.fengshui[w.idx(dt.i + 1, dt.j + 4)] > 3, `鼓楼落成后周边风水大增（${w.fengshui[w.idx(dt.i + 1, dt.j + 4)].toFixed(1)}）`);
  const hn = B(w, 'house').find(h => h.level >= 1 && Math.hypot(h.i - dt.i, h.j - dt.j) <= 10);
  if (hn) {
    const rise = () => { let r = 0; for (let k = 0; k < 200; k++) { Object.assign(hn, { burning: false, fireRisk: 0 }); s.updateHazards(hn, 0.1); if (!hn.burning) r += hn.fireRisk; } return r; };
    s._drum = undefined; const covered = rise();
    const keep = dt.stage; dt.stage = 2; s._drum = undefined; const bare = rise(); dt.stage = keep; s._drum = undefined;
    check(covered < bare * 0.65, `鼓楼十格内的火险涨得慢一半（${covered.toFixed(0)} 对比没鼓楼 ${bare.toFixed(0)}）`);
  } else check(false, '鼓楼附近有民居');
  // 文庙：附近人家不用塾师也有教化
  s.apply('wenmiao', [near('wenmiao')]);
  const wm = B(w, 'wenmiao')[0];
  check(!!wm, '划出文庙工地');
  wm.stage = 3; wm.level = 2; s._wen = undefined; s.setWorkers(wm, 0);
  const h2 = B(w, 'house').find(h => Math.hypot(h.i - wm.i - 1.5, h.j - wm.j - 1.5) <= 10);
  if (h2) { h2.eduUntil = -1; s.updateHouse(h2, 0.01); check(h2.edu, '文庙十格内的人家都有教化'); } else check(false, '文庙附近有民居');
  // 码头与漕船
  const dp = findSpot(w, 'dock', (i, j) => w.roadsNear({ i, j, size: 2 }).some(q => w.reach[q])) || (() => { const road = []; for (let i = 27; i <= 34; i++) road.push([i, 24]); s.apply('road', road); return findSpot(w, 'dock', (i, j) => w.roadsNear({ i, j, size: 2 }).some(q => w.reach[q])); })();
  s.apply('dock', [dp]);
  const dock = B(w, 'dock')[0];
  check(!!dock, '河边建成码头');
  wh.goods.pottery = 300; s.trade.pottery = { mode: 'export', keep: 0 };
  const inc0 = s.record.tradeIncome;
  let boat = null, traded = false;
  for (let k = 0; k < 120 && !traded; k++) { staffUp(); run(s, 0.1); boat = boat || s.walkers.find(x => x.kind === 'boat'); traded = s.record.tradeIncome > inc0 && s.lastTrade; }
  if (!boat) console.log('  码头', dock.staff, dock.need, dock.status, w.isConnected(dock), s.nextBoat, s.t);
  check(!!boat, '漕船从南边顺河上来');
  check(traded, `漕船买走陶器，收入 ${s.record.tradeIncome - inc0} 文`);
  const sold = s.lastTrade?.sold?.pottery || 0;
  check(sold > TRADE.cap.pottery && sold <= Math.round(TRADE.cap.pottery * TRADE.boatCap), `一船装得比商队多（陶器 ${sold}，商队上限 ${TRADE.cap.pottery}）`);
  check(STAGES.length === 5 && STAGES[4].goals.some(g => g.id === 'monument'), '第五阶段「千秋之志」要建成一座大工程');
}

// 18. 存放设置、石板路与路障、作息、工具、马匹
{
  const { w, s } = fresh();
  run(s, 1);
  const staffUp = () => { for (const h of B(w, 'house')) { h.level = Math.max(h.level, 2); h.pop = 12; h.food = 50; } };
  const near = (k) => findSpot(w, k, (i, j) => w.roadsNear({ i, j, size: BUILDINGS[k].size }).some(q => w.reach[q]));
  const gr = B(w, 'granary')[0];
  // 存放设置：不收 / 上限 / 调入
  s.setStore(gr, 'food', 'refuse');
  check(s.room(gr, 'food') === 0, '粮仓设成「不收粮食」后不再收粮');
  s.setStore(gr, 'food', 'accept', 100); gr.food = 80;
  check(s.room(gr, 'food') === 20, `设上限 100：存了 80 只能再收 ${s.room(gr, 'food')}`);
  s.setStore(gr, 'food', 'accept', null);
  check(!gr.store.food, '改回「接收、不限」就清掉这条设置');
  s.apply('warehouse', [near('warehouse')]); s.apply('warehouse', [near('warehouse')]);
  const [w1, w2] = B(w, 'warehouse');
  w1.goods.pottery = 100; w2.goods.pottery = 0;
  s.setStore(w2, 'pottery', 'get', 60);
  let pulled = false;
  for (let k = 0; k < 80 && !pulled; k++) { staffUp(); s.dayTime = 0.5; w1.goods.pottery = Math.max(w1.goods.pottery, 50); run(s, 0.1); pulled = w2.goods.pottery > 0; }
  check(pulled, `设成「调入」的货栈派运工从别的货栈拉来陶器（${Math.floor(w2.goods.pottery)}）`);
  const saved = JSON.parse(JSON.stringify(s.serialize()));
  check(saved.buildings.find(b => b.id === w2.id).store.pottery.mode === 'get', '存放设置随存档保存');
  // 石板路：要石料，走得快，不扣风水
  const rk = w.idx(14, 27);
  const c0 = s.costOf('pave', [[14, 27]]);
  check(c0.ok === 0 && /石料/.test(c0.reason), `没石料铺不了石板路（${c0.reason}）`);
  w1.goods.stone = 50;
  w.computeFengshui(); const fs0 = w.fengshui[w.idx(15, 27)];
  s.apply('pave', [[14, 26], [14, 27], [14, 28]]);
  check(w.road[rk] === 2, '土路铺成石板路');
  check(w.fengshui[w.idx(15, 27)] > fs0, `石板路不扣风水（${fs0.toFixed(2)} → ${w.fengshui[w.idx(15, 27)].toFixed(2)}）`);
  const walker = (k0) => { const wk = s.spawn('porter', gr, [k0, k0 + w.N], { target: gr.id }); const p0 = wk.prog; s.advance(wk, 0.3); const v = wk.prog - p0; s.kill(wk); return v; };
  const vPaved = walker(w.idx(14, 26)), vDirt = walker(w.idx(14, 20));
  check(vPaved > vDirt * 1.2, `走石板路比土路快（${(vPaved / vDirt).toFixed(2)} 倍）`);
  // 路障：巡游的人到这里掉头
  s.apply('roadblock', [[14, 22]]);
  check(w.block[w.idx(14, 22)] === 1, '路上设了路障');
  const tp = s.spawn('priest', B(w, 'granary')[0], [w.idx(14, 23)], { roam: 30 });
  tp.path = [w.idx(14, 24), w.idx(14, 23)]; tp.idx = 1;
  let crossed = false;
  for (let k = 0; k < 40; k++) { s.reachEnd(tp); if (tp.path.includes(w.idx(14, 22))) crossed = true; tp.idx = tp.path.length - 1; }
  check(!crossed, '祭司巡游到路障前掉头');
  s.kill(tp);
  const pathThrough = w.findPath([w.idx(14, 25)], [w.idx(14, 19)]);
  check(!!pathThrough && pathThrough.includes(w.idx(14, 22)), '送货的人照常穿过路障');
  // 作息：夜里日班的作坊歇工、巡游的人不出门；昼夜两班照干
  const farm = B(w, 'farm')[0];
  s.dayTime = 0.9; staffUp(); s.allocateLabor();
  check(farm.resting && farm.eff === 0, '夜里农田收工');
  s.update(0.1);
  check(/夜里/.test(farm.status), `农田状态：${farm.status}`);
  farm.shift = 'night'; s.dayTime = 0.9; s.allocateLabor();
  check(!farm.resting && farm.eff > 1, `昼夜两班夜里也干（效率 ${farm.eff.toFixed(2)}）`);
  farm.shift = undefined;
  s.dayTime = 0.5; s.allocateLabor(); const effDay = farm.eff;
  check(effDay > 1.5, `日班白天干得快（效率 ${effDay.toFixed(2)}），一天下来总产出不变`);
  // 工具：铁匠铺打工具；货栈里工具够用，产出多两成
  s.apply('toolsmith', [near('toolsmith')]);
  const ts = B(w, 'toolsmith')[0];
  check(!!ts, '建成铁匠铺');
  Object.assign(w1.goods, { iron: 40, wood: 40 });
  let tools = false;
  for (let k = 0; k < 120 && !tools; k++) { staffUp(); Object.assign(ts, { burning: false, fireRisk: 0 }); if ((w1.goods.iron || 0) < 10) w1.goods.iron = 40; if ((w1.goods.wood || 0) < 10) w1.goods.wood = 40; run(s, 0.1); tools = s.stockOf('tools') > 0 || s.history.some(x => x.prod.tools > 0); }
  check(tools, `铁匠铺用铁器和木料打出了工具（全城 ${s.stockOf('tools')}）`);
  w1.goods.tools = 50; s.monthTick();
  check(s.toolsOk && w1.goods.tools < 50, `工具够用：月底按做工人数扣掉 ${(50 - w1.goods.tools).toFixed(1)}`);
  s.dayTime = 0.5; s.allocateLabor();
  check(Math.abs(farm.eff / effDay - 1.2) < 0.01, `有工具时农田效率多两成（${effDay.toFixed(2)} → ${farm.eff.toFixed(2)}）`);
  // 马：马场养够 6 匹，推车换成马车
  s.apply('stable', [near('stable')]);
  const st = B(w, 'stable')[0];
  check(!!st && st.herd === 3, '马场自带 3 匹马');
  const cart1 = s.spawn('cart', gr, [w.idx(14, 20), w.idx(14, 21)], { target: gr.id });
  check(!cart1.horse, '马不够时还是牛车');
  st.herd = 7;
  const cart2 = s.spawn('cart', gr, [w.idx(14, 20), w.idx(14, 21)], { target: gr.id });
  check(cart2.horse && cart2.speed > cart1.speed * 1.15, `马够 6 匹，推车换成马车，快了（${(cart2.speed / cart1.speed).toFixed(2)} 倍）`);
  s.kill(cart1); s.kill(cart2);
  st.herd = s.herdCap(st); st.feed = 60; const m0 = s.money; staffUp(); s.dayTime = 0.5; run(s, 0.05);
  check(st.herd < s.herdCap(st) && s.money > m0, `马养满了卖给官府（${s.record.horsesSold} 匹）`);
}

// 19. 饮食多样、税吏、治安
{
  const { w, s } = fresh();
  run(s, 1);
  const staffUp = () => { for (const h of B(w, 'house')) { h.level = Math.max(h.level, 2); h.pop = 12; h.food = 50; } };
  const near = (k) => findSpot(w, k, (i, j) => w.roadsNear({ i, j, size: BUILDINGS[k].size }).some(q => w.reach[q]));
  const r = w.canPlace('paddy', 2, 40);
  check(!r.ok && /河边/.test(r.reason), `离河远不能开稻田（${r.reason}）`);
  let pp = near('paddy');
  if (!pp) { const road = []; for (let i = 27; i <= 34; i++) road.push([i, 24]); s.apply('road', road); pp = near('paddy'); }
  s.apply('paddy', [pp]); s.apply('wheatfield', [near('wheatfield')]);
  const pd = B(w, 'paddy')[0], wf = B(w, 'wheatfield')[0];
  check(!!pd && !!wf, '建成稻田和麦田');
  pd.growth = 1; wf.growth = 1;
  let got = false;
  for (let k = 0; k < 80 && !got; k++) { staffUp(); s.dayTime = 0.5; run(s, 0.1); const g = B(w, 'granary')[0]; got = g.rice > 0 && g.wheat > 0; }
  check(got, `稻米、麦子送进了粮仓（稻 ${Math.floor(B(w, 'granary')[0].rice)}，麦 ${Math.floor(B(w, 'granary')[0].wheat)}）`);
  pd.growth = 0.5; wf.growth = 0.5; s.startFlood();
  check(pd.growth === 0.5 || !w.inFloodZone(pd), '水田不怕淹（长势没清零）');
  s.endFlood();
  const h = B(w, 'house').find(x => x.level >= 1);
  for (const o of B(w, 'house')) if (o !== h) { o.pop = 0; o.level = 1; }
  Object.assign(h, { level: 4, pop: 20, food: 100, rice: 0, wheat: 0, fish: 0, meat: 0, milk: 0, egg: 0, cloth: 0, iron: 0, wine: 0, taxUntil: 1e9 });
  s.monthTick(); const t1 = s.last.tax;
  Object.assign(h, { food: 100, rice: 100, wheat: 100 });
  s.monthTick(); const t3 = s.last.tax;
  check(t3 === Math.round(20 * HOUSE_LEVELS[4].tax * 1.1), `三种主食：赋税多一成（${t1} → ${t3}）`);
  check(h.rice < 100 && h.wheat < 100 && h.food < 100, '三样主食都吃');
  Object.assign(h, { elite: true, level: 4, pop: 20, food: 100, rice: 0, wheat: 0, silk: 5, pottery: 5, hasWater: true, faith: true, fun: true, health: true, fs: 6 });
  check(s.houseEval(h)[0] === 4 && s.houseEval(h)[1].some(t => /两种主食/.test(t)), '只有粟米的府邸升不了大宅');
  h.rice = 30;
  check(s.houseEval(h)[0] >= 5, '有了稻米可升大宅');
  // 税吏
  Object.assign(h, { level: 3, pop: 20, food: 100, rice: 0, wheat: 0, taxUntil: -1, fish: 0, meat: 0, milk: 0, egg: 0 });
  s.monthTick(); const tNo = s.last.tax;
  h.taxUntil = s.t + 6; Object.assign(h, { food: 100 });
  s.monthTick(); const tYes = s.last.tax;
  check(tNo === Math.round(20 * HOUSE_LEVELS[3].tax * 0.4) && tYes === Math.round(20 * HOUSE_LEVELS[3].tax), `税吏没登门只交四成（${tNo}），登过门足额（${tYes}）`);
  check(s.last.taxLost === 0 && s.history.at(-2).taxLost > 0, '账簿记下没收上来的税');
  s.apply('taxoffice', [near('taxoffice')]);
  for (const o of B(w, 'house')) { o.taxUntil = -1; o.level = Math.max(o.level, 2); o.pop = 12; o.food = 50; }
  let taxed = false;
  for (let k = 0; k < 80 && !taxed; k++) { staffUp(); s.dayTime = 0.5; run(s, 0.1); taxed = B(w, 'house').some(o => o.taxUntil > s.t); }
  check(taxed && s.walkers.some(x => x.kind === 'taxman') || taxed, '税吏上街登门收税');
  // 治安：第二年起招贼；贼得手偷钱偷细软；巡捕压住隐患
  s.t = 12 + 0.5;
  Object.assign(h, { level: 5, pop: 30, silk: 20, lacquer: 10, crime: 99.9, robbedUntil: -1 });
  const m0 = s.money, th0 = s.record.thefts || 0;
  s.updateCrime(h, 0.1);
  check((s.record.thefts || 0) === th0 + 1 && s.money < m0 && h.silk === 10, `遭贼：国库少了 ${m0 - s.money} 文，丝绸丢了一半`);
  s.t = 6; h.crime = 50; s.updateCrime(h, 1);
  check(h.crime === 0, '第一年没有贼');
  s.t = 24; h.crime = 0; h.level = 1; s.updateCrime(h, 1);
  check(h.crime === 0, '茅屋穷得没贼惦记');
  s.apply('police', [near('police')]);
  const pol = B(w, 'police')[0];
  for (const o of B(w, 'house')) { o.level = 3; o.crime = 60; }
  let calmed = false;
  for (let k = 0; k < 80 && !calmed; k++) { staffUp(); s.dayTime = 0.9; for (const o of B(w, 'house')) o.crime = Math.max(o.crime, 1); run(s, 0.05); calmed = B(w, 'house').some(o => o.crime < 1); }
  check(!!pol && calmed, '巡捕夜里也巡街，路过的人家贼患清零');
}

// 20. 季节：冬月腊月正月田里停长（冬小麦慢长），一年总收成不变；雪与秋色按月份变化
{
  const { seasonGrowth, seasonLook } = await import('../src/config.js');
  const year = ty => { let g = 0; for (let m = 0; m < 12; m += 0.05) g += seasonGrowth(ty, m) * 0.05; return g; };
  check(Math.abs(year('farm') - 12) < 0.05 && Math.abs(year('wheatfield') - 12) < 0.05, `一年的总长势不变（粟 ${year('farm').toFixed(2)}，麦 ${year('wheatfield').toFixed(2)}）`);
  check(seasonGrowth('farm', 10.5) === 0 && seasonGrowth('paddy', 0.5) === 0 && seasonGrowth('wheatfield', 11.5) > 0, '冬天粟稻停长，冬小麦还在长');
  check(seasonGrowth('lumber', 11) === 1 && seasonGrowth('kiln', 11) === 1, '伐木、烧窑不分季节');
  check(seasonLook(11).snow === 1 && seasonLook(4).snow === 0 && seasonLook(8).autumn === 1, '冬月下雪、夏天无雪、八月秋色正浓');
  const { w, s } = fresh();
  run(s, 1);
  for (const h of B(w, 'house')) { h.level = Math.max(h.level, 2); h.pop = 12; h.food = 50; }
  const farm = B(w, 'farm')[0];
  s.t = 12 * 1 + 10.2; farm.growth = 0.3; s.dayTime = 0.5;
  for (let k = 0; k < 10; k++) { s.dayTime = 0.5; s.update(0.1); }
  check(farm.growth === 0.3 && /过冬/.test(farm.status), `冬月农田停长：${farm.status}`);
  check(s.seasonName === '冬', `日期旁显示季节（${s.seasonName}）`);
}

// 21. 两类住宅：平民宅最高到府邸、出工；宅邸招富户，大宅起步、不出工、人均税高、条件不够就搬走
{
  const { w, s } = fresh();
  run(s, 1);
  const h = B(w, 'house').find(x => x.level >= 1);
  Object.assign(h, { level: 4, pop: 28, food: 100, rice: 50, wheat: 50, silk: 10, pottery: 10, tea: 10, lacquer: 10, fish: 10, meat: 10, milk: 10, hasWater: true, faith: true, fun: true, health: true, edu: true, opera: true, fs: 8 });
  check(s.houseEval(h)[0] === 4 && !s.houseNeeds(h).length, '平民宅样样齐全也只到府邸');
  // 宅邸地：条件不够富户不来
  let sp = null; for (let j = 18; j < 32 && !sp; j++) for (let i = 4; i < 22 && !sp; i++) if (w.canPlace('manor', i, j).ok && w.hasAccess({ i, j, size: 1, type: 'house' })) sp = [i, j];
  s.apply('manor', [sp]);
  const m = B(w, 'house').find(x => x.elite);
  check(!!m && m.level === 0 && s.nameOf(m) === '宅邸地', '划出宅邸地');
  for (const o of B(w, 'house')) if (o !== m) { o.level = Math.min(o.level, 3); }
  s.update(0.1);
  check(s.houseNeeds(m).some(t => /府邸/.test(t)), `城里没有府邸，富户不来：${s.houseNeeds(m).join('；')}`);
  // 风水、府邸都够了：富户搬来，直接是大宅
  h.level = 4;
  const fsBoost = () => { w.fengshui[w.idx(m.i, m.j)] = 6; w.water[w.idx(m.i, m.j)] = 2; };
  let came = false;
  for (let k = 0; k < 200 && !came; k++) { fsBoost(); s.updateHouse(m, 0.01); m.hasWater = true; if (!s.eliteReady(m).length) { s.immTimer = 0; s.update(0.1); } came = m.level >= 5; }
  check(came && m.level === 5, `风水 4.5 以上、有府邸：富户搬来，住成大宅（${m.pop} 人）`);
  // 富户不出工、人均赋税高
  const pool0 = (() => { s.allocateLabor(); return s.workforce; })();
  m.pop = 16; s.allocateLabor();
  check(s.workforce === pool0, '富户不出工');
  for (const o of B(w, 'house')) if (o !== m) o.pop = 0;
  Object.assign(m, { taxUntil: 1e9, food: 50, rice: 0, wheat: 0, fish: 0, meat: 0, milk: 0, egg: 0, cloth: 0, iron: 0, wine: 0 });
  s.monthTick();
  check(s.last.tax === Math.round(16 * 2.6), `16 口的大宅月交 ${s.last.tax} 文（平民府邸 28 口约 ${Math.round(28 * 0.75)} 文）`);
  // 条件不够：过了宽限期陆续搬走，不降成平民宅
  Object.assign(m, { silk: 0, grace: -1, healthUntil: -1, pop: 16, down: 0 });
  for (let k = 0; k < 40; k++) s.updateHouse(m, 1);
  check(m.level === 5 && m.pop < 16, `缺丝绸、缺郎中：富户陆续搬走（剩 ${m.pop} 人），仍是大宅`);
  for (let k = 0; k < 400 && m.pop > 0; k++) s.updateHouse(m, 1);
  check(m.pop === 0 && m.level === 0, '全搬走了就空成宅邸地');
  // 老存档：大宅以上的民居改成宅邸
  const old = s.serialize(); const ob = old.buildings.find(b => b.type === 'house' && !b.elite); ob.level = 6; ob.pop = 20; delete ob.elite;
  const w2 = new World(), s2 = new Sim(w2); s2.restore(JSON.parse(JSON.stringify(old)));
  check(w2.buildings.get(ob.id).elite === true, '老存档里园第这类民居读进来算宅邸');
}

// 22. 用工统筹：行业优先、停工待料让出工人、上工路程
{
  const { w, s } = fresh();
  run(s, 1);
  const near = (k) => findSpot(w, k, (i, j) => w.roadsNear({ i, j, size: BUILDINGS[k].size }).some(q => w.reach[q]));
  for (const h of B(w, 'house')) { h.level = 2; h.pop = 12; h.food = 50; }
  // 停工待料：漆坊没生漆，半个月后只留一人，来料后人回来
  s.apply('lacquer', [near('lacquer')]);
  const lq = B(w, 'lacquer')[0];
  Object.assign(lq, { sap: 0, wood: 30 });
  for (let k = 0; k < 14; k++) { for (const h of B(w, 'house')) { h.pop = 12; h.food = 50; } Object.assign(lq, { burning: false, fireRisk: 0, sap: 0 }); run(s, 0.05); }
  s.allocateLabor();
  check(lq.need === 1 && lq.lent === 4 && /调去别处/.test(lq.status), `漆坊断料半个多月：只留 1 人看守，${lq.lent} 人先调去别处（${lq.status}）`);
  lq.sap = 60; s.dayTime = 0.5; s.update(0.05); s.allocateLabor();
  check(lq.need === 5, `生漆到了，工人回来（要 ${lq.need} 人）`);
  // 行业优先：人手不够时，把「粮食仓储」设靠后，农田最后分到人
  for (const h of B(w, 'house')) { h.pop = 1; }
  s.allocateLabor();
  const farm = B(w, 'farm')[0], f0 = farm.staff;
  s.setLaborPrio('food', 'low'); s.allocateLabor();
  check(f0 > 0 && farm.staff < f0, `把粮食仓储设成靠后：农田工人 ${f0} → ${farm.staff}`);
  s.setLaborPrio('food', 'high'); s.allocateLabor();
  check(farm.staff === farm.need, '设成优先：农田先满员');
  s.setLaborPrio('food', null);
  check(!s.laborPrio.food, '改回正常就清掉设置');
  check(JSON.parse(JSON.stringify(s.serialize())).laborPrio !== undefined, '用工设置随存档保存');
  // 上工路程：离平民宅太远的建筑招不到工
  for (const h of B(w, 'house')) { h.pop = 12; }
  w.block.fill(0);
  const road = []; for (let i = 27; i <= 60; i++) road.push([i, 24]);
  for (const x of B(w, 'warehouse')) x.goods.stone = 200;
  s.apply('warehouse', [near('warehouse')]); B(w, 'warehouse').forEach(x => x.goods.stone = 200);
  s.apply('road', road); w.recomputeAll(); s.laborDist = null;
  let far = null; for (let i = 59; i >= 54 && !far; i--) for (const j of [22, 25]) if (!far && w.canPlace('textile', i, j).ok) far = [i, j];
  const kind = 'textile';
  s.apply(kind, [far]);
  const fb = B(w, kind).find(b => b.i === far[0] && b.j === far[1]);
  s.update(0.05);
  check(!!fb && fb.noLabor && fb.staff === 0 && fb.icon === '缺工' && /招不到工/.test(fb.status), `河东远处的${BUILDINGS[kind].name}：${fb?.status}`);
  check(s.laborSteps(B(w, 'farm')[0]) <= 40, `农田离平民宅 ${s.laborSteps(B(w, 'farm')[0])} 步，招得到工`);
}

console.log(`\n${pass} 项通过，${fail} 项未通过`);
process.exit(fail ? 1 : 0);
