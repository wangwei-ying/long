// 新手引导：一步步带着做，地图上标出建议位置，工具按钮闪烁，做完自动进入下一步
import { Bot } from './bot.js';

const $ = s => document.querySelector(s);

export class Tutorial {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.i = 0;
    this.helper = null;
    // 一建好就把箭头挪到下一个建议位置
    game.world.on('build', () => { if (this.active && !this.done) setTimeout(() => this.updateSpot(), 0); });
    const g = game, s = () => g.sim, W = () => g.world;
    const houses = () => [...W().buildings.values()].filter(b => b.type === 'house');
    const count = t => [...W().buildings.values()].filter(b => b.type === t).length;
    const near = (kind, ai, aj, r, pred) => {
      this.helper ||= new Bot(s());
      const spot = this.helper.findSpot(kind, ai, aj, r, pred);
      return spot ? { i: spot[0], j: spot[1], size: kind === 'farm' ? 3 : kind === 'temple' ? 2 : 1 } : null;
    };
    this.steps = [
      { title: '欢迎来到河谷', manual: true,
        text: '这是朝廷拨给你的小村落：西边官道会带来移民，已有十二块宅地、两口水井、一块农田、粮仓和集市。\n· 右键拖动或 W A S D 平移，滚轮缩放，Q / E 旋转。\n· 右上角日期下方的四枚小徽章控制时间：暂停、常速、两倍、四倍；空格暂停。\n· 右侧一列是账簿、商队、手册；小地图一圈是图层，鼠标停上去会写出名字。' },
      { title: '看懂一户人家',
        text: '点一座茅屋或瓦舍（箭头处）。右侧面板会列出居民、存粮、水源、风水；最下面的「升级所需」告诉你它还差什么。',
        spot: () => { const h = houses().find(b => b.level >= 1) || houses()[0]; return h ? { i: h.i, j: h.j, size: 1 } : null; },
        check: () => { const b = W().buildings.get(g.ui.infoId); return !!b && b.type === 'house'; } },
      { title: '民居五级', manual: true,
        text: '「宅院」不是一个按钮，而是民居升级的第三级：\n宅地 →（移民入住）茅屋 →（水、粮）瓦舍 →（祭祀、风水 2.5）宅院 →（陶器、茶楼、风水 3.5）府邸。平民宅最高到府邸，城里的劳力都靠他们。\n大宅、园第、世家是富户住的：等有了府邸，在风水 4.5 以上的地方另划「宅邸」。\n缺了条件会慢慢退级，人也会搬走。' },
      { title: '修一座祠庙', tool: 'temple',
        text: '底部营造栏已展开「礼乐」，选「祠庙」（150 文），放在箭头处——要挨着道路。祭司会沿街巡游，路过的人家就有了信仰，这是升宅院的条件之一。',
        spot: () => { const hs = houses(); const [ci, cj] = this.helper?.centroid(hs) || [10, 24]; return near('temple', ci, cj + 4, 10); },
        check: () => count('temple') >= 1 },
      { title: '看风水', button: '#ov-fs',
        text: '点小地图旁的罗盘徽章「风水」（正在闪）：地面绿色为吉、红色为凶。\n加分：靠山、临水、园林、祠庙、茶楼。扣分：粮仓、陶窑、货栈、集市、农田。\n民居的风水要到 2.5 才能升宅院，3.5 府邸，4.5 大宅。',
        check: () => g.overlayUser === 2 },
      { title: '种园林：先看再放', tool: 'garden',
        text: '底部营造栏已展开「装饰」，选「园林」（25 文），先别点——把光标移到民居旁的空地上：\n· 地面绿色斜纹是它让风水上升的范围；\n· 光标旁写着「周边 N 户民居风水 +x，几户因此够升级」。\n在箭头处种两座。',
        onEnter: () => { this.base = count('garden'); },
        spot: () => {
          const hs = houses().filter(h => h.level >= 1).sort((a, b) => (a.fs ?? 0) - (b.fs ?? 0));
          for (const h of hs) { const sp = near('garden', h.i, h.j, 1, (i, j) => !this.helper.isFrontage(i, j)); if (sp) return sp; }
          return null;
        },
        check: () => count('garden') >= (this.base ?? 1) + 2 },
      { title: '五行生克', button: '#ov-wx',
        text: '点小地图旁五点相连的徽章「五行」：青木、赤火、黄土、白金、黑水。\n· 宅子朝向道路：朝南属火、朝东属木、朝西属金、朝北属水。\n· 周边主导的五行「生」它 +1（如木生火），同属 +0.5，「克」它 −1（如水克火），被它泄、耗 −0.3。\n· 园林、树属木；河、井属水；窑、茶楼、祠庙属火；山、粮仓属土；集市、货栈属金。\n点一户民居，面板里有它的「五行」一行。',
        check: () => g.overlayUser === 4 },
      { title: '再开一块田', tool: 'farm',
        text: '人口会越来越多，粮食要跟上。底部营造栏已展开「农商」，选「农田」（60 文，3×3），放在箭头处——要挨着道路。农田会扣一点风水，别贴着住宅。',
        spot: () => { const gr = [...W().buildings.values()].find(b => b.type === 'granary'); return near('farm', gr ? gr.i : 15, gr ? gr.j - 4 : 20, 12); },
        check: () => count('farm') >= 2 },
      { title: '看账簿', button: '#opt-ledger',
        text: '点右侧的「账簿」：上月收支、每种货物的月产与月耗、劳力缺口都在这里。粮食的「盈亏」为负，就该再开田了。',
        check: () => !$('#ledger').hidden },
      { title: '让时间流动', button: '#sp-4',
        text: '点日期下方最右的徽章（四倍速）加快时间，等第一座宅院出现。\n民居头上：绿色「升」表示正在升级；红色「饥」「渴」「衰」表示缺粮、缺水、正在退级。\n点左上角的目标，会高亮还差条件的民居。',
        check: () => s().countHouses(3) >= 1 },
      { title: '出师', manual: true, final: true,
        text: '接下来照左上角的目标走，五个阶段要在第十四年腊月前完成。\n· 按 G 看产业链流向，红色闪烁处就是卡住的环节。\n· 城大了要建水龙局防火、营缮所修房，河边筑堤防汛。\n· 右侧「手册」里有完整的说明。' },
    ];
  }

  start() {
    this.active = true;
    this.i = 0;
    this.helper = new Bot(this.game.sim);
    $('#tut').hidden = false;
    this.enter();
  }
  stop() {
    this.active = false;
    $('#tut').hidden = true;
    this.clearPulse();
    this.game.renderer.clearMarker();
  }
  go(d) {
    this.i = Math.max(0, Math.min(this.steps.length - 1, this.i + d));
    this.enter();
  }
  enter() {
    const st = this.steps[this.i];
    this.done = false;
    this.doneAt = null;
    st.onEnter?.();
    this.clearPulse();
    const target = st.tool ? `#tool-${st.tool}` : st.button;
    if (st.tool) this.game.ui.revealTool(st.tool);
    if (target) $(target)?.classList.add('tut-pulse');
    this.spotTimer = 0;
    this.updateSpot();
    this.render();
  }
  clearPulse() { document.querySelectorAll('.tut-pulse').forEach(e => e.classList.remove('tut-pulse')); }
  updateSpot() {
    const st = this.steps[this.i];
    const sp = st.spot && !this.done ? st.spot() : null;
    if (sp) this.game.renderer.setMarker(sp.i, sp.j, sp.size); else this.game.renderer.clearMarker();
  }
  render() {
    const st = this.steps[this.i];
    $('#tut-step').textContent = `新手教程 · ${this.i + 1}/${this.steps.length}`;
    $('#tut-title').textContent = st.title;
    $('#tut-text').textContent = st.text;
    $('#tut-status').textContent = st.manual ? '' : this.done ? '✓ 做到了' : '等你动手……';
    $('#tut-status').classList.toggle('ok', this.done);
    $('#tut-prev').disabled = this.i === 0;
    $('#tut-next').disabled = !st.manual && !this.done;
    $('#tut-next').textContent = st.final ? '完成教程' : '下一步';
  }
  // 由界面每 0.25 秒调用
  tick() {
    if (!this.active) return;
    const st = this.steps[this.i];
    if (!st.manual && !this.done && st.check && st.check()) {
      this.done = true;
      this.doneAt = performance.now();
      this.clearPulse();
      this.game.renderer.clearMarker();
      this.render();
    }
    if (this.done && this.doneAt && performance.now() - this.doneAt > 1200) { this.doneAt = null; this.go(1); return; }
    if (!this.done && (this.spotTimer = (this.spotTimer || 0) + 1) % 8 === 0) this.updateSpot();
  }
  next() { const st = this.steps[this.i]; if (st.final) this.stop(); else this.go(1); }
}

// 顾问：按城里发生的事适时进言（每条只说一次，记在本浏览器里）。新手教程进行时不打扰
const TIPS_KEY = 'jiangshan-tips';
export class Advisor {
  constructor(game) {
    this.game = game;
    this.cur = null;
    this.quietUntil = performance.now() + 25000;
    try { this.seen = new Set(JSON.parse(localStorage.getItem(TIPS_KEY) || '[]')); } catch { this.seen = new Set(); }
    try { this.muted = localStorage.getItem(TIPS_KEY + '-mute') === '1'; } catch { this.muted = false; }
    const S = () => game.sim, all = () => [...game.world.buildings.values()], of = t => all().filter(b => b.type === t);
    const first = (pred) => all().find(pred);
    this.tips = [
      { id: 'night', when: s => !s.isWorkTime() && s.t > 2.3, title: '天黑收工',
        text: '酉时一过，田地、作坊都收工歇息，祭司、货郎、说书人也回家，只有更夫和郎中照常上街。白天干得快些，一天下来产出不变。\n要赶工的作坊，点开详情把「班次」改成「昼夜两班」：产出多三成半，工钱多六成，火险也高。' },
      { id: 'manor', when: () => all().some(b => b.type === 'house' && !b.elite && b.level >= 4) && !all().some(b => b.type === 'house' && b.elite), look: () => first(b => b.type === 'house' && !b.elite && b.level >= 4), title: '招富户',
        text: '有了府邸，平民宅就到顶了。大宅、园第、世家要另划「宅邸」（在「居住」里）：选风水 4.5 以上、有水的地方，富户才肯来，一来就住成大宅。\n富户不出工、人口少，但人均赋税是平民的三四倍；条件不够（丝绸、郎中、两种主食……）会陆续搬走。' },
      { id: 'winter', when: s => Math.floor(s.t) % 12 === 9, title: '冬天要到了',
        text: '冬月、腊月、正月田里停长，粟、稻、桑、茶、牧草都要等开春；冬小麦还能慢慢长。其余月份长得快些，一年下来收成不变。\n入冬前粮仓要囤够三个月的粮：粮仓不够就多建或升级，也可以在「商队」里进口粮食。' },
      { id: 'tax', when: s => all().filter(b => b.type === 'house' && b.level > 0).length >= 8 && !of('taxoffice').length && s.t > 3, title: '派税吏收税',
        text: '税吏没登过门的人家只交四成税。在「民政」里建税课司，税吏沿街登门，半年内来过的人家足额交税。城大了要多建几处，让税吏走遍各条街；点民居能看到「税吏」一行。' },
      { id: 'crime', when: s => s.year >= 2 && !of('police').length && all().some(b => b.type === 'house' && b.crime > 40), look: () => first(b => b.type === 'house' && b.crime > 40), title: '提防盗贼',
        text: '第二年起，瓦舍以上的人家会招贼：越富越招贼，正在衰败的人家更甚。贼得手会偷走国库的铜钱和这户一半的细软。在「民政」里建巡检司，巡捕日夜巡街，路过的人家贼患清零。' },
      { id: 'staple', when: () => all().some(b => b.type === 'house' && b.level >= 4) && !of('paddy').length && !of('wheatfield').length, title: '主食要多样',
        text: '府邸要升大宅得吃两种主食，世家要三种：粟米（农田）、稻米（河边两格内的稻田）、麦子（麦田）。主食每多一种，赋税多半成。稻田是水田，汛期淹了也不怕。' },
      { id: 'fire', when: s => s.record.fires >= 1, look: () => first(b => b.burning), title: '走水了',
        text: '起火的房子头上冒「火」字，一个半月没人救就烧成废墟，还会蔓延。建水龙局：巡更人清火险，起火时水龙队沿路赶去扑救。陶窑、冶铁坊、漆坊火险最高，别和民居挤在一起。' },
      { id: 'storefull', when: () => all().some(b => (b.type === 'warehouse' || b.type === 'granary') && b.icon === '满仓'), look: () => first(b => (b.type === 'warehouse' || b.type === 'granary') && b.icon === '满仓'), title: '仓库满了',
        text: '有座仓库满了，作坊的推车卸不下货就停工。\n· 再建一座，或花木料石料升级（容量 ×1.5、×2）；\n· 点开仓库看「存放设置」：不要的货设「不收」，给某样货设上限，离集市近的仓库可以设「调入」，派运工去别的仓库把货拉过来。' },
      { id: 'labor', when: s => s.stage >= 1 && s.demand > s.workforce * 1.12, title: '人手不够',
        text: '城里要的工人比能出工的多。粮食、防火、集市、祠庙、药铺先分到人，奢侈品作坊最后。\n· 在「账簿 → 劳力」里按行业设「优先 / 靠后」，自己定先保哪一行；\n· 多划宅地招人：茅屋瓦舍出工多，府邸出工少，富户不出工；\n· 断料、满仓的作坊过半个月会自动只留一人看守，其余调去别处。' },
      { id: 'faraway', when: () => all().some(b => b.noLabor), look: () => first(b => b.noLabor), title: '工人走不到',
        text: '这座建筑离住了人的平民宅太远（沿路超过 40 步），招不到工。\n· 在它附近划几片民居，让工人住得近些；\n· 或者修条近路，把它和城里的街巷连起来。\n点建筑详情可以看「上工路程」。' },
      { id: 'roadblock', when: s => s.stage >= 1 && of('temple').length && all().filter(b => b.type === 'house' && b.level >= 2 && !b.faith).length >= 5, title: '祭司走错了街',
        text: '有好几户人家没等到祭司。巡游的人在路口随便拐，常常走进作坊区、田间小路。\n在「营建」里选「路障」放在不该去的路口：祭司、货郎、说书人走到路障就掉头，送货救火的人照常通过。' },
      { id: 'stone', when: s => s.stage >= 2 && !of('quarry').length, title: '开个采石场',
        text: '山崖下建采石场，石料用处很多：过河架石桥、修假山石狮牌坊宝塔、升级建筑，还能把主街铺成石板路（走得快三成半，不扣风水）。' },
      { id: 'plague', when: s => s.year >= 3 && s.population >= 150 && !of('apothecary').length, title: '提防疫病',
        text: '第三年起人烟稠密，民居会积累疫病隐患，缺水的更快。染病的人家每月折损人口，还会传给邻居。药圃种草药送药铺，郎中沿街出诊就能清隐患、治病人；府邸要升大宅也得有郎中照看。' },
      { id: 'ore', when: s => s.stage >= 3 && !of('mine').length, title: '铁从哪里来',
        text: '地上发红、散着矿石的地方是铁矿脉，铁矿只能建在上面。北山脚有一小片，过河往东、往南有大片。拖着道路过河就架起石桥。矿石送冶铁坊，加木料炼成铁器。' },
      { id: 'tools', when: () => of('smithy').length && !of('toolsmith').length, title: '打些工具',
        text: '有了铁器就能建铁匠铺：铁器加木料打成锄、锯、凿。货栈里工具够用，农田、作坊、矿场产出都多两成，工具按做工的人数慢慢磨损，要一直供着。' },
      { id: 'horse', when: () => of('meadow').length >= 1 && !of('stable').length && S().stage >= 3, title: '养几匹马',
        text: '马场养马吃草场的草料。全城够 6 匹马，推车和运工就换成马车，跑得快四成，远处的仓库也来得及；马养满了还能卖给官府作军马。' },
      { id: 'upgrade', when: s => s.stage >= 1 && all().some(b => b.need && b.staff >= b.need && b.lvl === 1 && (b.type === 'granary' || b.type === 'market')), title: '建筑可以升级',
        text: '有工人的建筑点开详情能「升级」：花铜钱和木料（2 级另要石料，3 级另要铁器），工人上限 ×1.5、×2，仓库容量同比例扩大，在岗越多产出越快。升过级的建筑角上插旗。' },
      { id: 'monument', when: s => s.stage >= 4 && !of('drumtower').length && !of('wenmiao').length, title: '千秋之业',
        text: '最后一个阶段要建成一座大工程：在「营建」里选鼓楼或文庙。分三期营造，运工从货栈把石料、木料、铁器运去，料齐了工匠才动工。缺哪样料，出这样料的作坊会优先分到工人，货栈也先替它留着。' },
      { id: 'boat', when: s => s.stage >= 2 && !of('dock').length && s.record.trades >= 2, title: '漕船',
        text: '河边建码头，漕船每四个月从南边顺河而上，按「商队」面板的设定买卖。一船装得比商队多一半，出口价还高一成。' },
    ];
    const $ = id => document.getElementById(id);
    $('adv-ok').addEventListener('click', () => this.hide());
    $('adv-mute').addEventListener('click', () => { this.muted = true; try { localStorage.setItem(TIPS_KEY + '-mute', '1'); } catch {} this.hide(); });
    $('adv-look').addEventListener('click', () => {
      const b = this.cur?.look?.();
      if (b) { const N = game.world.N; game.rig.goal.set(b.i + b.size / 2 - N / 2, 0, b.j + b.size / 2 - N / 2); game.ui.showInfo(b); }
    });
  }
  hide() { document.getElementById('advisor').hidden = true; this.cur = null; this.quietUntil = performance.now() + 40000; }
  // 由界面定时调用
  tick() {
    const g = this.game;
    if (this.muted || this.cur || performance.now() < this.quietUntil || g.tutorial?.active || g.bot || !document.getElementById('intro').hidden) return;
    const s = g.sim;
    for (const t of this.tips) {
      if (this.seen.has(t.id)) continue;
      let hit = false; try { hit = !!t.when(s); } catch { hit = false; }
      if (!hit) continue;
      this.seen.add(t.id);
      try { localStorage.setItem(TIPS_KEY, JSON.stringify([...this.seen])); } catch {}
      this.cur = t;
      document.getElementById('adv-title').textContent = t.title;
      document.getElementById('adv-text').textContent = t.text;
      document.getElementById('adv-look').hidden = !t.look;
      document.getElementById('advisor').hidden = false;
      return;
    }
  }
}
