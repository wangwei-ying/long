// 界面：顶栏数据、工具栏、建筑详情、目标、消息
import { recipeText, LABOR_CATS, LABOR_REACH, STAPLE_TAX, UNTAXED, MONUMENTS, BONUS_GOODS, FOODS, WARES, GOODS_PER_POP, SIDE_PER_POP, FOOD_PER_POP, HORSE_NEED, TOOL_BONUS, NIGHT_SHIFT, BLD_MAX_LEVEL, LV_MULT, MAX_LEVEL, ALL_GOODS, GOOD_NAME, SIDE_FOODS, SIDE_TAX, WANT_FROM, FENGSHUI_L6, FENGSHUI_L7, BUILDINGS, FENGSHUI, WX_OF, HOUSE_LEVELS, STAGES, FENGSHUI_L3, TRADE, DEADLINE_YEARS } from './config.js';
import { flowLinks, CHAINS } from './flow.js';
import { describeWx } from './fsview.js';

// 没有模型的工具用线描图标
const TOOL_SVG = {
  select: "<svg class='i' viewBox='0 0 24 24'><circle cx='10.5' cy='10.5' r='6.2'/><path d='M15.2 15.2l5.8 5.8'/></svg>",
  road: "<svg class='i' viewBox='0 0 24 24'><path d='M8.5 3L4 21M15.5 3L20 21M12 4v2.6M12 10.2v3M12 16.8V20'/></svg>",
  clear: "<svg class='i' viewBox='0 0 24 24'><path d='M13.5 3.5l7 7-3 3-7-7z'/><path d='M12 8.6L3.2 17.4a2 2 0 0 0 0 2.8l.6.6a2 2 0 0 0 2.8 0l8.8-8.8'/></svg>",
};
// 营造栏：常用工具直接摆出，建筑按类收进分类徽章，点开后向上展开
const CATS = [
  { id: 'live', name: '居住', tools: ['house', 'manor', 'well'] },
  { id: 'food', name: '农商', tools: ['farm', 'paddy', 'wheatfield', 'granary', 'market', 'tradepost', 'dock'] },
  { id: 'herd', name: '牧渔', tools: ['meadow', 'pasture', 'pigsty', 'coop', 'stable', 'fishery'] },
  { id: 'craft', name: '工坊', tools: ['mulberry', 'silk', 'kiln', 'warehouse', 'textile', 'teagarden', 'grove', 'lacquer'] },
  { id: 'forge', name: '采冶', tools: ['lumber', 'quarry', 'mine', 'smithy', 'toolsmith', 'brewery'] },
  { id: 'rite', name: '礼乐', tools: ['temple', 'teahouse', 'academy', 'opera'] },
  { id: 'grand', name: '营建', tools: ['drumtower', 'wenmiao', 'pave', 'roadblock'] },
  { id: 'deco', name: '装饰', tools: ['garden', 'pond', 'bamboo', 'rockery', 'lions', 'archway', 'pagoda'] },
  { id: 'guard', name: '民政', tools: ['taxoffice', 'police', 'herbs', 'apothecary', 'firehouse', 'repair', 'levee'] },
];
const DIRECT = ['select', 'road', 'clear'];
const PORTRAITS = [['house', 'house', 3], ['well', 'well', 0], ['garden', 'garden', 0], ['farm', 'farm', 0], ['granary', 'granary', 0], ['market', 'market', 0], ['tradepost', 'tradepost', 0],
  ['mulberry', 'mulberry', 0], ['silk', 'silk', 0], ['kiln', 'kiln', 0], ['warehouse', 'warehouse', 0], ['temple', 'temple', 0], ['teahouse', 'teahouse', 0],
  ['firehouse', 'firehouse', 0], ['repair', 'repair', 0], ['levee', 'levee', 0],
  ...['textile', 'meadow', 'pigsty', 'coop', 'lumber', 'fishery', 'pasture', 'teagarden', 'grove', 'lacquer', 'quarry', 'mine', 'smithy', 'toolsmith', 'stable', 'brewery', 'herbs', 'apothecary', 'academy', 'opera', 'dock', 'pond', 'bamboo', 'rockery', 'lions', 'archway', 'pagoda'].map(t => [t, t, 0]), ['manor', 'manor', 0], ...['paddy', 'wheatfield', 'taxoffice', 'police'].map(t => [t, t, 0]), ['drumtower', 'drumtower', 2], ['wenmiao', 'wenmiao', 2]];
const QUALITY = { auto: ['自', '自动'], high: ['高', '高'], mid: ['中', '中'], low: ['低', '低'] };
const PAINT = { anno: ['精', '精绘'], oil: ['油', '油画'], ink: ['墨', '国画'], plain: ['实', '写实'] };

const GOODS = ALL_GOODS.map(g => [g, GOOD_NAME[g], g === 'food' ? 20 : 10]);

const $ = s => document.querySelector(s);

export class UI {
  constructor(game) {
    this.game = game;
    this.sim = game.sim;
    this.world = game.world;
    this.infoId = null;
    this.buildToolbar();
    this.bindTop();
    this.sim.on('msg', m => this.toast(m.text, m.kind));
    this.sim.on('stage', st => {
      this.showModal({ seal: '成', title: st.done, tag: `${st.title}均已达成`, text: st.doneText, close: '继 续 经 营' });
      if (this.game.bot) setTimeout(() => { if ($('#won-title').textContent === st.done) $('#won').hidden = true; }, 4000);
      this.renderGoals();
    });
    this.sim.on('victory', sum => this.showModal({ seal: '胜', title: `通关 · ${STAGES[STAGES.length - 1].done}`, tag: `${sum.date}，用时 ${sum.years.toFixed(1)} 年`, text: STAGES[STAGES.length - 1].doneText, stats: sum, close: '继续自由经营', restart: true }));
    this.sim.on('defeat', sum => this.showModal({ seal: '败', title: '营城失败', tag: sum.date, text: sum.reason, stats: sum, close: '看 看 城 池', restart: true }));
    this.sim.on('month', tax => {
      const el = $('#st-income');
      el.textContent = `+${tax}/月`;
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 900);
    });
    $('#won-close').addEventListener('click', () => { $('#won').hidden = true; });
    $('#won-restart').addEventListener('click', async () => { await this.game.newCity(); $('#won').hidden = true; });
    $('#intro-ai').addEventListener('click', () => { $('#intro').hidden = true; this.game.startAutoplay(); });
    $('#intro-tut').addEventListener('click', () => { $('#intro').hidden = true; void this.game.startTutorial(); });
    $('#tut-prev').addEventListener('click', () => this.game.tutorial.go(-1));
    $('#tut-next').addEventListener('click', () => this.game.tutorial.next());
    $('#tut-skip').addEventListener('click', () => this.game.tutorial.stop());
    $('#help-close').addEventListener('click', () => this.closeHelp());
    document.querySelectorAll('#help [data-tab]').forEach(b => b.addEventListener('click', () => this.helpTab(b.dataset.tab)));
    $('#goal-list').addEventListener('click', e => { const li = e.target.closest('li[data-id]'); if (li) this.game.focusGoal(li.dataset.id); });
    $('#ai-stop').addEventListener('click', () => this.game.stopAutoplay());
    $('#trade-close').addEventListener('click', () => this.showSide(null));
    $('#flow-close').addEventListener('click', () => this.game.setFlow(false));
    $('#intro-start').addEventListener('click', () => { $('#intro').hidden = true; });
    $('#intro-new').addEventListener('click', async () => { await this.game.newCity(); $('#intro').hidden = true; });
    $('#info-close').addEventListener('click', () => this.showInfo(null));
    $('#info-ctl').addEventListener('pointerdown', e => {
      const btn = e.target.closest('[data-act]');
      const b = this.world.buildings.get(this.infoId);
      if (!btn || btn.disabled || !b) return;
      e.preventDefault();
      const s = this.sim, cur = b.want ?? s.maxWorkers(b);
      if (btn.dataset.act === 'w-') s.setWorkers(b, cur - 1);
      if (btn.dataset.act === 'w+') s.setWorkers(b, cur + 1);
      if (btn.dataset.act === 'up') { const why = s.upgrade(b); if (why) this.toast(why, 'warn'); }
      if (btn.dataset.act === 'shift') b.shift = btn.dataset.v === 'night' ? 'night' : undefined;
      if (btn.dataset.act === 'store') s.setStore(b, btn.dataset.g, btn.dataset.v);
      if (btn.dataset.act === 'cap') {
        const cur = s.storeCap(b, btn.dataset.g), d = Number(btn.dataset.v);
        const next = cur == null ? (d < 0 ? Math.max(0, Math.floor(s.held(b, btn.dataset.g) / 50) * 50) : null) : cur + d;
        s.setStore(b, btn.dataset.g, undefined, next == null || next >= s.capacity(b) ? null : Math.max(0, next));
      }
      s.allocateLabor();
      this.renderInfo();
    });
    // 账簿里的用工优先按钮
    $('#ledger-body').addEventListener('pointerdown', e => {
      const btn = e.target.closest('[data-lp]');
      if (!btn) return;
      e.preventDefault();
      this.sim.setLaborPrio(btn.dataset.lp, btn.dataset.v);
      this.sim.allocateLabor();
      this.renderLedger();
    });
    this.renderGoals();
    const top = $('#top');
    const syncTop = () => document.documentElement.style.setProperty('--top-h', `${top.offsetHeight}px`);
    if (window.ResizeObserver) new ResizeObserver(syncTop).observe(top);
    syncTop();
  }

  buildToolbar() {
    const bar = $('#tools');
    this.thumbs = {};
    // 建筑肖像：稍后用 3D 模型渲染出来，替换掉临时字形
    setTimeout(() => {
      try {
        this.thumbs = this.game.renderer.thumbnails(PORTRAITS);
        for (const [key, url] of Object.entries(this.thumbs)) {
          document.querySelectorAll(`.portrait[data-p="${key}"]`).forEach(el => { el.innerHTML = `<img alt="" src="${url}">`; });
        }
      } catch (e) { console.warn('肖像渲染失败', e); }
    }, 60);
    for (const id of DIRECT) {
      const d = BUILDINGS[id], slot = document.createElement('div');
      slot.className = 'tslot';
      slot.innerHTML = `<button class="tool direct" id="tool-${id}" data-tool="${id}" aria-label="${d.name}">${TOOL_SVG[id]}${/\d/.test(d.key) ? `<kbd>${d.key}</kbd>` : ''}</button><span class="tlabel">${d.name}</span>`;
      this.bindTool(slot.firstChild, id);
      bar.appendChild(slot);
    }
    const sep = document.createElement('span'); sep.className = 'tsep'; bar.appendChild(sep);
    for (const c of CATS) {
      const slot = document.createElement('div');
      slot.className = 'tslot cat';
      slot.dataset.cat = c.id;
      slot.innerHTML = `<button class="catbtn" id="cat-${c.id}" aria-expanded="false" aria-label="${c.name}" data-tip="${c.name}|${c.tools.map(t => BUILDINGS[t].name).join(' · ')}"><i class="chev"></i><span class="portrait" data-p="${c.tools[0]}"><span class="glyph">${BUILDINGS[c.tools[0]].glyph}</span></span></button><span class="tlabel">${c.name}</span><div class="fly" hidden><h4>${c.name}<small>点选后在地图上放置，右键或 Esc 取消</small></h4><div class="cards"></div></div>`;
      const fly = slot.querySelector('.fly .cards');
      c.tools.forEach(id => {
        const d = BUILDINGS[id], b = document.createElement('button');
        b.className = 'tool';
        b.id = `tool-${id}`;
        b.dataset.tool = id;
        b.innerHTML = `<span class="portrait" data-p="${id}"><span class="glyph">${d.glyph}</span></span><span class="tname">${d.name}</span><span class="tcost">${d.cost} 文</span>${d.key ? `<kbd>${d.key}</kbd>` : ''}`;
        this.bindTool(b, id);
        fly.appendChild(b);
      });
      slot.querySelector('.catbtn').addEventListener('click', () => this.openCat(slot.classList.contains('open') ? null : c.id));
      bar.appendChild(slot);
    }
    // 点到画面或按 Esc 收起展开的托盘
    $('#gl').addEventListener('pointerdown', () => this.openCat(null));
    this.bindTips();
  }

  bindTool(b, id) {
    b.addEventListener('click', () => { this.game.setTool(id); this.openCat(null); });
  }

  openCat(id) {
    document.querySelectorAll('#tools .cat').forEach(s => {
      const on = s.dataset.cat === id;
      s.classList.toggle('open', on);
      s.querySelector('.fly').hidden = !on;
      s.querySelector('.catbtn').setAttribute('aria-expanded', on);
    });
    this.hideTip();
  }

  // 教程要点某个建筑时，先把它所在的分类展开
  revealTool(id) {
    const c = CATS.find(c => c.tools.includes(id));
    this.openCat(c ? c.id : null);
  }

  // 自绘悬停说明，代替浏览器自带的 title 小黄条
  bindTips() {
    const tip = $('#tip');
    document.addEventListener('pointerover', e => {
      const el = e.target.closest?.('[data-tip], .fly .tool');
      if (!el || e.pointerType === 'touch') { if (!el) this.hideTip(); return; }
      if (el.closest('.open') && el.classList.contains('catbtn')) return;
      tip.classList.toggle('card2', !!el.dataset.tool);
      if (el.dataset.tool) tip.innerHTML = this.toolCard(el.dataset.tool);
      else { const [head, body] = el.dataset.tip.split('|'); tip.innerHTML = `<b>${head}</b>${body || ''}`; }
      tip.hidden = false;
      const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      const x = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
      const top = el.closest('.fly')?.getBoundingClientRect().top ?? r.top;
      const y = r.top < innerHeight / 2 ? r.bottom + 10 : top - h - 12;
      tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    });
    document.addEventListener('pointerdown', () => this.hideTip());
  }
  // 建造详情卡：造价、占地、用工、风水、五行
  toolCard(id) {
    const d = BUILDINGS[id], fs = FENGSHUI[id], wx = WX_OF[id];
    const facts = [['造价', `${d.cost} 文`], ['占地', `${d.size}×${d.size}`]];
    if (d.workers) facts.push(['用工', `${d.workers} 人`]);
    if (d.radius) facts.push(['范围', `${d.radius} 格`]);
    if (fs) facts.push(['风水', `<span class="${fs[0] > 0 ? 'good' : 'bad'}">${fs[0] > 0 ? '吉' : '凶'}，周边 ${fs[1]} 格</span>`]);
    if (wx !== undefined) facts.push(['五行', '木火土金水'[wx]]);
    const rc = recipeText(id);
    if (rc) facts.push(['产出', rc]);
    if (d.workers) facts.push(['升级', `可升到 ${BLD_MAX_LEVEL} 级，工人上限 ${d.workers} → ${Math.round(d.workers * LV_MULT[BLD_MAX_LEVEL])}`]);
    return `<b>${d.name}</b><div class="facts">${facts.map(([k, v]) => `<span>${k}</span><div>${v}</div>`).join('')}</div><p>${d.desc}</p>`;
  }
  hideTip() { const t = $('#tip'); if (t) t.hidden = true; }

  bindTop() {
    document.querySelectorAll('[data-speed]').forEach(b => b.addEventListener('click', () => this.game.setSpeed(+b.dataset.speed)));
    $('#ov-water').addEventListener('click', () => this.game.toggleOverlay(1));
    $('#ov-fs').addEventListener('click', () => this.game.toggleOverlay(2));
    $('#ov-flood').addEventListener('click', () => this.game.toggleOverlay(3));
    $('#ov-wx').addEventListener('click', () => this.game.toggleOverlay(4));
    $('#ov-flow').addEventListener('click', () => this.game.setFlow(!this.game.flowOn));
    $('#opt-trade').addEventListener('click', () => this.showSide($('#trade').hidden ? 'trade' : null));
    $('#opt-day').addEventListener('click', () => { const r = this.game.renderer; r.dayCycle = !r.dayCycle; if (!r.dayCycle) r.dayTime = 0.36; this.syncToggles(); });
    $('#opt-paint').addEventListener('click', () => { const r = this.game.renderer; r.style = { anno: 'oil', oil: 'ink', ink: 'plain', plain: 'anno' }[r.style]; this.game.updatePref({ style: r.style }); this.toast(`画风：${PAINT[r.style][1]}`, 'info'); this.syncToggles(); });
    $('#opt-quality').addEventListener('click', () => {
      const r = this.game.renderer, q = { auto: 'high', high: 'mid', mid: 'low', low: 'auto' }[r.quality];
      r.setQuality(q);
      this.game.updatePref({ quality: q });
      this.toast(`画质：${QUALITY[q][1]}`, 'info');
      this.syncToggles();
    });
    $('#opt-view').addEventListener('click', () => { $('#viewpop').hidden = !$('#viewpop').hidden; this.syncToggles(); });
    document.addEventListener('pointerdown', e => { if (!e.target.closest('#dk-view') && !$('#viewpop').hidden) { $('#viewpop').hidden = true; this.syncToggles(); } });
    $('#opt-ink').addEventListener('click', () => { const r = this.game.renderer; r.ink = !r.ink; this.syncToggles(); });
    $('#opt-help').addEventListener('click', () => this.openHelp());
    $('#opt-save').addEventListener('click', () => { void this.openSaves(false); });
    $('#opt-ledger').addEventListener('click', () => this.showLedger($('#ledger').hidden));
    this.bindEscMenu();
    $('#ledger-close').addEventListener('click', () => this.showLedger(false));
    this.syncToggles();
  }

  syncToggles() {
    const g = this.game, r = g.renderer;
    $('#ov-water').setAttribute('aria-pressed', g.overlayUser === 1);
    $('#ov-fs').setAttribute('aria-pressed', g.overlayUser === 2);
    $('#ov-flood').setAttribute('aria-pressed', g.overlayUser === 3);
    $('#ov-wx').setAttribute('aria-pressed', g.overlayUser === 4);
    $('#wxlegend').hidden = g.overlayUser !== 4;
    $('#ov-flow').setAttribute('aria-pressed', !!g.flowOn);
    $('#opt-trade').setAttribute('aria-pressed', !$('#trade').hidden);
    $('#opt-day').setAttribute('aria-pressed', r.dayCycle);
    $('#opt-ink').setAttribute('aria-pressed', r.ink);
    $('#opt-paint').setAttribute('aria-pressed', r.style !== 'plain');
    $('#paint-val').textContent = PAINT[r.style][1];
    $('#quality-val').textContent = `${QUALITY[r.quality][1]} · ${r.fps} 帧`;
    $('#opt-quality').setAttribute('aria-pressed', 'true');
    $('#opt-view').setAttribute('aria-expanded', !$('#viewpop').hidden);
    this.syncQualityTip();
    $('#opt-paint').dataset.tip = `画风|点击在精绘、油画、国画、写实间切换`;
    document.querySelectorAll('[data-speed]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.speed === this.sim.speed));
  }

  setActiveTool(id) {
    document.querySelectorAll('.tool').forEach(b => b.classList.toggle('active', b.dataset.tool === id));
    // 分类徽章换成当前所选建筑的肖像
    for (const c of CATS) {
      const slot = document.querySelector(`#tools .cat[data-cat="${c.id}"]`), on = c.tools.includes(id);
      slot.classList.toggle('active', on);
      const key = on ? id : c.tools[0], p = slot.querySelector('.catbtn .portrait');
      if (p.dataset.p !== key) { p.dataset.p = key; p.innerHTML = this.thumbs?.[key] ? `<img alt="" src="${this.thumbs[key]}">` : `<span class="glyph">${BUILDINGS[key].glyph}</span>`; }
    }
  }


  toast(text, kind = 'info') {
    const box = $('#toasts');
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = text;
    box.prepend(el);
    while (box.children.length > 3) box.lastChild.remove();
    setTimeout(() => el.classList.add('out'), 4200);
    setTimeout(() => el.remove(), 4800);
  }

  cursorTip(x, y, text, bad) {
    const t = $('#ctip');
    if (!text) { t.hidden = true; return; }
    t.hidden = false;
    t.textContent = text;
    t.classList.toggle('bad', !!bad);
    t.style.transform = `translate(${x + 16}px, ${y + 14}px)`;
  }

  // 右侧面板互斥：详情 / 账簿 / 商队 / 流向
  showSide(which) {
    $('#trade').hidden = which !== 'trade';
    if (which !== 'flow' && this.game.flowOn && which) this.game.setFlow(false);
    $('#flow').hidden = which !== 'flow';
    if (which && which !== 'ledger') $('#ledger').hidden = true;
    if (which && which !== 'info') { this.infoId = null; $('#info').hidden = true; }
    if (which === 'trade') this.renderTrade();
    if (which === 'flow') this.renderFlow();
    this.syncToggles();
  }

  // ---------- Esc 菜单：暂停、存读档、设置 ----------
  bindEscMenu() {
    const g = this.game;
    $('#opt-menu').addEventListener('click', () => this.openMenu(true));
    $('#esc-resume').addEventListener('click', () => this.openMenu(false));
    $('#esc').addEventListener('pointerdown', e => { if (e.target.id === 'esc') this.openMenu(false); });
    $('#esc-save').addEventListener('click', async () => {
      const btn = $('#esc-save');
      if (btn.disabled) return;
      btn.disabled = true;
      btn.textContent = '保存中…';
      try {
        await g.save(false);
      } finally {
        btn.disabled = false;
        btn.textContent = '存档';
        this.syncMenu();
      }
    });
    $('#esc-load').addEventListener('click', () => {
      void this.openSaves(true);
    });
    // 存档列表弹窗事件
    $('#saves-close').addEventListener('click', () => this.closeSaves());
    $('#saves').addEventListener('pointerdown', e => { if (e.target.id === 'saves') this.closeSaves(); });
    // 手册从菜单打开：关掉手册回到菜单
    $('#esc-help').addEventListener('click', () => { $('#esc').hidden = true; this.helpFromMenu = true; this.openHelp(); });
    $('#esc-ledger').addEventListener('click', () => { this.openMenu(false); this.showLedger(true); });
    $('#esc-tut').addEventListener('click', () => { this.openMenu(false, true); g.startTutorial(); });
    $('#esc-ai').addEventListener('click', () => {
      this.openMenu(false, true);
      if (g.bot) g.stopAutoplay(); else g.startAutoplay();
    });
    $('#esc-advisor').addEventListener('click', () => {
      g.advisor.muted = !g.advisor.muted;
      g.updatePref({ advisorMuted: g.advisor.muted });
      if (g.advisor.muted) $('#advisor').hidden = true;
      this.syncMenu();
    });
    document.querySelectorAll('#esc [data-opt]').forEach(b => b.addEventListener('click', () => { $('#' + b.dataset.opt).click(); this.syncMenu(); }));
    const nb = $('#esc-new');
    nb.addEventListener('click', async () => {
      if (!nb.classList.contains('confirm')) {
        nb.classList.add('confirm'); nb.textContent = '再点一次确认：清除存档，另起新城';
        clearTimeout(this.newTimer);
        this.newTimer = setTimeout(() => { nb.classList.remove('confirm'); nb.textContent = '另起新城（清除存档）'; }, 6000);
        return;
      }
      clearTimeout(this.newTimer); nb.classList.remove('confirm'); nb.textContent = '另起新城（清除存档）';
      g.stopAutoplay?.(true); g.tutorial?.stop?.();
      await g.newCity(); g.setTool('select');
      this.menuSpeed = 1;
      this.openMenu(false);
      this.toast('另起新城', 'good');
    });
  }
  get menuOpen() { return !$('#esc').hidden || !$('#saves').hidden; }
  // 打开时暂停，关上时恢复原来的速度（keepPaused：转去手册、账簿等，先保持暂停）
  openMenu(on, keepPaused) {
    if (on === !$('#esc').hidden) return;
    const g = this.game;
    if (on) {
      this.menuSpeed = this.sim.speed;
      g.setSpeed(0);
      g.setTool('select'); this.openCat(null);
      $('#viewpop').hidden = true;
      $('#esc').hidden = false;
      this.syncMenu();
      $('#esc-resume').focus({ preventScroll: true });
    } else {
      $('#esc').hidden = true;
      const nb = $('#esc-new'); clearTimeout(this.newTimer); nb.classList.remove('confirm'); nb.textContent = '另起新城（清除存档）';
      if (!keepPaused) g.setSpeed(this.menuSpeed || 1);
      $('#gl').focus?.({ preventScroll: true });
    }
    this.syncToggles();
  }
  syncMenu() {
    const g = this.game, r = g.renderer, meta = g.saveMeta();
    $('#esc-tag').textContent = `${this.sim.dateText()} · ${this.sim.seasonName} · 已暂停`;
    $('#esc-save-note').textContent = meta
      ? `上次云存档：${meta.date}${meta.when ? `（${meta.when}）` : ''} · 关键节点自动同步`
      : '还没有云存档 · 可点「存档」保存，或点「加载存档」管理槽位';
    $('#esc-load').disabled = false;
    $('#esc-ai').textContent = g.bot ? '接手经营（停止 AI）' : 'AI 自动经营';
    $('#esc-paint').textContent = PAINT[r.style][1];
    $('#esc-day').textContent = r.dayCycle ? '开' : '关（定在白天）';
    $('#esc-ink').textContent = r.ink ? '开' : '关';
    $('#esc-quality').textContent = `${QUALITY[r.quality][1]} · ${r.fps} 帧`;
    $('#esc-adv').textContent = g.advisor.muted ? '关' : '开';
  }
  // 存档列表弹窗（多存档槽）
  async openSaves(fromMenu = false) {
    const g = this.game;
    this.savesFromMenu = fromMenu;
    if (fromMenu) {
      $('#esc').hidden = true;
    } else {
      this.savesPrevSpeed = this.sim.speed;
      g.setSpeed(0);
      g.setTool('select'); this.openCat(null);
      $('#viewpop').hidden = true;
    }
    $('#saves').hidden = false;
    this.setSavesMsg('正在读取云存档列表…', false);
    await this.refreshSaves();
  }
  closeSaves() {
    $('#saves').hidden = true;
    if (this.savesFromMenu) {
      this.savesFromMenu = false;
      $('#esc').hidden = false;
      this.syncMenu();
    } else {
      this.game.setSpeed(this.savesPrevSpeed ?? 1);
      $('#gl').focus?.({ preventScroll: true });
    }
    this.syncToggles();
  }
  setSavesMsg(text, warn = false) {
    const el = $('#saves-msg');
    el.textContent = text || '';
    el.classList.toggle('warn', Boolean(warn));
  }
  async refreshSaves() {
    const g = this.game;
    const listEl = $('#saves-list');
    const subEl = $('#saves-sub');
    const res = await g.listCloudSaves();
    listEl.innerHTML = '';
    if (!res.ok) {
      subEl.textContent = '云存档未就绪';
      this.setSavesMsg(res.message || '当前无法访问云存档', true);
      const empty = document.createElement('p');
      empty.className = 'save-slot-meta';
      empty.textContent = '请确认已在星匣平台登录并授权云存档后重新打开本面板。';
      listEl.append(empty);
      return;
    }
    subEl.textContent = `当前城池：${this.sim.dateText()} · 人口 ${this.sim.population}`;
    if ($('#saves-msg').textContent === '正在读取云存档列表…') this.setSavesMsg('');

    const fmtTime = ts => {
      if (!ts) return '';
      const d = new Date(ts), p = n => String(n).padStart(2, '0');
      return `${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
    };

    for (const slot of res.slots) {
      const card = document.createElement('div');
      card.className = 'save-slot';

      const head = document.createElement('div');
      head.className = 'save-slot-head';
      const name = document.createElement('span');
      name.className = 'save-slot-name';
      name.textContent = slot.name;
      const time = document.createElement('span');
      time.className = 'save-slot-time';
      time.textContent = slot.exists ? (fmtTime(slot.updateTime) || `v${slot.version}`) : '空槽位';
      head.append(name, time);

      const meta = document.createElement('p');
      meta.className = 'save-slot-meta';
      if (slot.exists) {
        const parts = [slot.saveMeta?.label, slot.saveMeta?.progress].filter(Boolean);
        meta.textContent = parts.length ? parts.join(' · ') : `已存档（v${slot.version}）`;
      } else {
        meta.textContent = slot.auto ? '关键节点会自动同步到此槽位' : '点击「保存」记录当前城池进度';
      }

      const acts = document.createElement('div');
      acts.className = 'save-slot-acts';

      const saveBtn = document.createElement('button');
      saveBtn.className = 'mini';
      saveBtn.textContent = slot.exists ? '覆盖保存' : '保存';
      saveBtn.addEventListener('click', async () => {
        saveBtn.disabled = true;
        saveBtn.textContent = '保存中…';
        const r = await g.save(false, slot.key);
        this.setSavesMsg(r.ok ? `已保存到「${slot.name}」` : (r.message || '保存失败'), !r.ok);
        await this.refreshSaves();
      });
      acts.append(saveBtn);

      if (slot.exists) {
        const loadBtn = document.createElement('button');
        loadBtn.className = 'mini';
        loadBtn.textContent = '加载';
        loadBtn.addEventListener('click', async () => {
          loadBtn.disabled = true;
          loadBtn.textContent = '加载中…';
          const ok = await g.loadFromCloud(slot.key);
          if (ok) {
            this.savesFromMenu = false;
            this.savesPrevSpeed = 1;
            this.menuSpeed = 1;
            $('#saves').hidden = true;
            $('#esc').hidden = true;
            this.game.setSpeed(1);
            this.syncToggles();
          } else {
            this.setSavesMsg('加载失败，请稍后重试', true);
            await this.refreshSaves();
          }
        });

        const delBtn = document.createElement('button');
        delBtn.className = 'mini del';
        delBtn.textContent = '删除';
        delBtn.addEventListener('click', async () => {
          delBtn.disabled = true;
          delBtn.textContent = '删除中…';
          const r = await g.deleteCloudSlot(slot.key);
          this.setSavesMsg(r.ok ? `已删除「${slot.name}」` : (r.message || '删除失败'), !r.ok);
          await this.refreshSaves();
        });

        acts.append(loadBtn, delBtn);
      }

      card.append(head, meta, acts);
      listEl.append(card);
    }
  }
  // Esc：先收起最上层的东西，什么都没开时才打开菜单
  onEscape() {
    const g = this.game;
    if (!$('#saves').hidden) { this.closeSaves(); return; }
    if (!$('#esc').hidden) { this.openMenu(false); return; }
    if (!$('#help').hidden) { this.closeHelp(); return; }
    if (!$('#won').hidden) { $('#won').hidden = true; return; }
    if (!$('#intro').hidden) return;
    if (!$('#viewpop').hidden) { $('#viewpop').hidden = true; this.syncToggles(); return; }
    if (document.querySelector('#tools .cat.open')) { this.openCat(null); return; }
    if (g.tool !== 'select') { g.setTool('select'); return; }
    if (!$('#info').hidden) { this.showInfo(null); return; }
    if (!$('#ledger').hidden) { this.showLedger(false); return; }
    if (!$('#trade').hidden) { this.showSide(null); return; }
    if (g.flowOn) { g.setFlow(false); return; }
    this.openMenu(true);
  }

  closeHelp() {
    $('#help').hidden = true;
    if (this.helpFromMenu) { this.helpFromMenu = false; $('#esc').hidden = false; this.syncMenu(); }
  }
  openHelp(tab = 'h-basic') { $('#help').hidden = false; this.helpTab(tab); }
  helpTab(id) {
    document.querySelectorAll('#help .hsec').forEach(s => { s.hidden = s.id !== id; });
    document.querySelectorAll('#help [data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === id));
  }

  showModal(o) {
    $('#won').querySelector('.seal').textContent = o.seal;
    $('#won-title').textContent = o.title;
    $('#won-tag').textContent = o.tag;
    $('#won-text').textContent = o.text;
    const st = o.stats;
    $('#won-stats').innerHTML = st ? [
      ['人口', `${st.population}（最高 ${st.record.maxPop}）`], ['铜钱', st.money.toLocaleString('zh-CN')],
      ['民居', HOUSE_LEVELS.slice(1).map((L, i) => `${L.name} ${st.levels[i]}`).join(' · ')],
      ['火灾', `${st.record.fires} 起，扑灭 ${st.record.firesOut}，烧毁 ${st.record.burnt}`],
      ['汛期', `${st.record.floods} 次，受淹 ${st.record.floodHits} 座`], ['盗贼', `失窃 ${st.record.thefts || 0} 次，被偷 ${st.record.stolen || 0} 文`], ['疫病', `${st.record.plagues || 0} 户染病，病故 ${st.record.plagueDeaths || 0} 人，郎中治好 ${st.record.cured || 0} 户`], ['倒塌', `${st.record.collapses} 座`],
      ['大工程', `${['drumtower', 'wenmiao'].filter(t => [...this.world.buildings.values()].some(b => b.type === t && b.stage >= 3)).map(t => BUILDINGS[t].name).join('、') || '无'}`],
      ['商队', `成交 ${st.record.trades} 次，收入 ${st.record.tradeIncome} 文，支出 ${st.record.tradeCost} 文`],
    ].map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('') : '';
    $('#won-close').textContent = o.close;
    $('#won-restart').hidden = !o.restart;
    $('#won').hidden = false;
  }

  renderTrade() {
    const s = this.sim, tp = [...this.world.buildings.values()].find(b => b.type === 'tradepost');
    const head = !tp ? '<p>还没有商栈：先在官道附近建一座「商栈」，商队才会来。</p>'
      : tp.staff <= 0 ? '<p>商栈没有工人，商队不会来。</p>'
      : `<p>下一支商队：${s.nextCaravan != null ? `${Math.max(0, s.nextCaravan - Math.floor(s.t))} 个月后` : '下个月'}${[...this.world.buildings.values()].some(b => b.type === 'dock') ? `；下一船漕船：${s.nextBoat != null ? `${Math.max(0, s.nextBoat - Math.floor(s.t))} 个月后` : '码头有人做工后两个月'}（每种货装商队的 ${TRADE.boatCap} 倍，出口价高一成）` : '；河边建码头，漕船也会来'}。每队每种货最多买卖：粮 ${TRADE.cap.food}、漆器 ${TRADE.cap.lacquer}、其他 ${TRADE.cap.tea}～${TRADE.cap.cocoon}。</p>`;
    const rows = GOODS.map(([g, name, step]) => {
      const set = s.trade[g];
      const keepLabel = set.mode === 'import' ? '补足到' : '至少留';
      return `<div class="trow"><span class="gname">${name}</span><span class="tinfo">仓里 ${Math.round(s.storageStock(g))} · 卖 ${TRADE.sell[g]} 文 / 买 ${TRADE.buy[g]} 文</span>
        <div class="tctl">
          <button class="mini" data-g="${g}" data-mode="none" aria-pressed="${set.mode === 'none'}">不买卖</button>
          <button class="mini exp" data-g="${g}" data-mode="export" aria-pressed="${set.mode === 'export'}">出口</button>
          <button class="mini imp" data-g="${g}" data-mode="import" aria-pressed="${set.mode === 'import'}">进口</button>
          <span style="margin-left:auto;color:var(--muted);font-size:12px">${keepLabel}</span>
          <button class="mini" data-g="${g}" data-d="-${step}">−</button><span class="keep">${set.keep}</span><button class="mini" data-g="${g}" data-d="${step}">＋</button>
        </div></div>`;
    }).join('');
    const lt = s.lastTrade;
    const last = lt ? `<p>上次（${lt.date}）：${lt.income ? `卖出得 ${lt.income} 文` : '没卖货'}，${lt.cost ? `买进花 ${lt.cost} 文` : '没买货'}。累计收入 ${s.record.tradeIncome} 文。</p>` : '';
    $('#trade-body').innerHTML = head + rows + last + '<p>出口：仓库里超过「至少留」的部分卖给商队。进口：不足「补足到」的部分向商队买，再由推车送进仓库。</p>';
    $('#trade-body').querySelectorAll('button[data-g]').forEach(btn => btn.addEventListener('click', () => {
      const set = s.trade[btn.dataset.g];
      if (btn.dataset.mode) set.mode = btn.dataset.mode;
      if (btn.dataset.d) set.keep = Math.max(0, set.keep + Number(btn.dataset.d));
      this.renderTrade();
    }));
  }

  renderFlow() {
    const s = this.sim, A = s.avgStats(3), all = [...this.world.buildings.values()];
    const n = t => all.filter(b => b.type === t).length;
    const f = v => Math.round(v);
    const probs = all.filter(b => ['缺工', '断料', '满仓', '无路'].includes(b.icon)).slice(0, 8)
      .map(b => `<li>${BUILDINGS[b.type].name}（${b.i},${b.j}）${b.icon}：${b.status || ''}</li>`).join('');
    const hungry = all.filter(b => b.type === 'house' && b.icon === '饥').length;
    const row = (key, path, nums, bad) => `<div class="chainrow ${bad ? 'bad' : ''}"><span class="cdot" style="background:#${CHAINS[key].color.toString(16).padStart(6, '0')}"></span><span class="path">${path}</span><div class="nums">${nums}</div></div>`;
    const filter = this.game.renderer.flow.filter;
    $('#flow-body').innerHTML = `
      <div class="tctl" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:4px">${[['all', '全部'], ['food', '粮'], ['side', '鱼肉奶蛋'], ['wool', '毛'], ['silk', '丝'], ['pottery', '陶'], ['tea', '茶'], ['lacquer', '漆'], ['iron', '铁'], ['wine', '酒'], ['herb', '药'], ['build', '工'], ['trade', '商'], ['service', '集市→民居']].map(([k, t]) => `<button class="mini" data-f="${k}" aria-pressed="${filter === k}">${t}</button>`).join('')}</div>
      ${row('food', `农田 ${n('farm')} · 稻田 ${n('paddy')} · 麦田 ${n('wheatfield')} → 粮仓 ${n('granary')} → 集市 ${n('market')} → 民居`, `粟 ${f(A.prod.food)} / ${f(A.cons.food)} · 稻 ${f(A.prod.rice)} / ${f(A.cons.rice)} · 麦 ${f(A.prod.wheat)} / ${f(A.cons.wheat)}（月产 / 月耗）${hungry ? ` · ${hungry} 户缺粮` : ''}`, A.prod.food < A.cons.food || hungry > 2)}
      ${row('silk', `桑园 ${n('mulberry')} → 丝坊 ${n('silk')} → 货栈 ${n('warehouse')} → 集市`, `蚕茧 月产 ${f(A.prod.cocoon)} / 用 ${f(A.cons.cocoon)} · 丝绸 月产 ${f(A.prod.silk)} / 耗 ${f(A.cons.silk)}`, A.prod.silk < A.cons.silk)}
      ${row('pottery', `陶窑 ${n('kiln')} → 货栈 ${n('warehouse')} → 集市`, `陶器 月产 ${f(A.prod.pottery)} · 月耗 ${f(A.cons.pottery)} · 存 ${s.stockOf('pottery')}`, A.prod.pottery < A.cons.pottery)}
      ${row('side', `渔坊 ${n('fishery')} · 草场 ${n('meadow')} → 牧场 ${n('pasture')} · 猪圈 ${n('pigsty')} · 禽舍 ${n('coop')} → 粮仓 → 集市 → 宅院以上`, `鱼 ${f(A.prod.fish)} / ${f(A.cons.fish)} · 肉 ${f(A.prod.meat)} / ${f(A.cons.meat)} · 奶 ${f(A.prod.milk)} / ${f(A.cons.milk)} · 蛋 ${f(A.prod.egg)} / ${f(A.cons.egg)}（月产 / 月耗）`, ['fish', 'meat', 'milk', 'egg'].reduce((a, g) => a + A.prod[g] - A.cons[g], 0) < 0)}
      ${row('wool', `牧场 ${n('pasture')} 羊毛 → 纺织坊 ${n('textile')} → 货栈 → 集市 → 府邸以上`, `羊毛 月产 ${f(A.prod.wool)} / 用 ${f(A.cons.wool)} · 毛布 月产 ${f(A.prod.cloth)} / 耗 ${f(A.cons.cloth)}`, A.prod.cloth < A.cons.cloth)}
      ${row('tea', `茶园 ${n('teagarden')} → 货栈 → 集市 → 大宅以上`, `茶叶 月产 ${f(A.prod.tea)} · 月耗 ${f(A.cons.tea)} · 存 ${s.stockOf('tea')}`, A.prod.tea < A.cons.tea)}
      ${row('lacquer', `漆林 ${n('grove')} + 伐木场 ${n('lumber')} → 漆坊 ${n('lacquer')} → 货栈 → 集市`, `生漆 月产 ${f(A.prod.sap)} / 用 ${f(A.cons.sap)} · 木料 月产 ${f(A.prod.wood)} / 用 ${f(A.cons.wood)} · 漆器 月产 ${f(A.prod.lacquer)} / 耗 ${f(A.cons.lacquer)}`, A.prod.lacquer < A.cons.lacquer || A.prod.wood < A.cons.wood)}
      ${row('iron', `铁矿 ${n('mine')} + 伐木场 → 冶铁坊 ${n('smithy')} → 货栈 → 集市 → 瓦舍以上`, `矿石 月产 ${f(A.prod.ore)} / 用 ${f(A.cons.ore)} · 铁器 月产 ${f(A.prod.iron)} / 耗 ${f(A.cons.iron)}`, A.prod.iron < A.cons.iron)}
      ${row('wine', `粮仓 → 酒坊 ${n('brewery')} → 货栈 → 集市 → 府邸以上`, `米酒 月产 ${f(A.prod.wine)} / 耗 ${f(A.cons.wine)}`, A.prod.wine < A.cons.wine)}
      ${row('herb', `药圃 ${n('herbs')} → 药铺 ${n('apothecary')} → 郎中出诊`, `草药 月产 ${f(A.prod.herb)} / 用 ${f(A.cons.herb)}${(() => { const ill = all.filter(b => b.type === 'house' && b.ill).length; return ill ? ` · <b style="color:#e06a50">${ill} 户染病</b>` : ''; })()}`, A.prod.herb < A.cons.herb || all.some(b => b.type === 'house' && b.ill))}
      ${row('trade', `官道 → 商栈 ${n('tradepost')} → 仓库`, `商队累计收入 ${s.record.tradeIncome} 文 · 支出 ${s.record.tradeCost} 文`, false)}
      ${probs ? `<p style="margin-top:8px;color:var(--paper)">卡住的环节（地图上标红闪烁）</p><ul class="problems">${probs}</ul>` : '<p>各条链都在运转。</p>'}`;
    $('#flow-body').querySelectorAll('button[data-f]').forEach(btn => btn.addEventListener('click', () => {
      this.game.renderer.flow.filter = btn.dataset.f;
      this.game.refreshFlow();
      this.renderFlow();
    }));
  }

  showLedger(on) {
    if (on) this.showSide('ledger');
    $('#ledger').hidden = !on;
    $('#opt-ledger').setAttribute('aria-pressed', !!on);
    if (on) { this.showInfo(null); this.renderLedger(); }
  }

  renderLedger() {
    const s = this.sim, L = s.last, A = s.avgStats(3);
    const f = n => Math.round(n).toLocaleString('zh-CN');
    const net = L.tax + L.commerce + (L.tradeIn || 0) - (L.tradeOut || 0) - L.wages - L.upkeep;
    const sign = n => `<span class="${n >= 0 ? 'pos' : 'neg'}">${n >= 0 ? '+' : '−'}${f(Math.abs(n))}</span>`;
    const goods = ALL_GOODS.map(g => [g, GOOD_NAME[g]]).filter(([k]) => ['food', 'pottery', 'silk', 'cocoon'].includes(k) || A.prod[k] || A.cons[k] || s.stockOf(k));
    const gRows = goods.map(([k, name]) => {
      const bal = A.prod[k] - A.cons[k];
      return `<tr><td>${name}</td><td>${f(A.prod[k])}</td><td>${f(A.cons[k])}</td><td>${sign(bal)}</td><td>${f(s.stockOf(k))}</td></tr>`;
    }).join('');
    // 劳力按行业
    // 用工统筹：按行业看在岗 / 需要 / 让出 / 招不到工，并设优先
    let lentAll = 0, farAll = 0;
    const lab = LABOR_CATS.map(c => {
      let have = 0, need = 0, lent = 0, far = 0, n = 0;
      for (const b of this.world.buildings.values()) if (c.types.includes(b.type)) {
        n++; have += b.staff || 0; need += b.need || 0; lent += b.lent || 0;
        if (b.noLabor) far += Math.min(s.maxWorkers(b), b.want ?? Infinity);
      }
      lentAll += lent; farAll += far;
      if (!n) return '';
      const p = s.laborPrio[c.id] || 'normal';
      const btn = (v, t) => `<button class="mini lp" data-lp="${c.id}" data-v="${v}" aria-pressed="${p === v}">${t}</button>`;
      const note = [have < need ? `<span class="neg">缺 ${need - have}</span>` : '<span class="pos">满</span>', lent ? `<span class="muted">让出 ${lent}</span>` : '', far ? `<span class="neg">招不到 ${far}</span>` : ''].filter(Boolean).join(' ');
      return `<tr><td>${c.name}</td><td>${have}/${need}</td><td>${note}</td><td class="lpbtns">${btn('high', '优先')}${btn('normal', '正常')}${btn('low', '靠后')}</td></tr>`;
    }).join('');
    const noData = !(s.history || []).length;
    $('#ledger-body').innerHTML = `
      <h3>上月收支</h3>
      <table>
        <tr><td>赋税（按户等级）</td><td>${sign(L.tax)}</td></tr>
        ${L.taxLost ? `<tr><td>漏收的税（税吏没登门，只收了四成）</td><td><span class="neg">${f(L.taxLost)}</span></td></tr>` : ''}
        ${L.stolen ? `<tr><td>失窃（盗贼）</td><td>${sign(-L.stolen)}</td></tr>` : ''}
        <tr><td>市税（货郎卖货）</td><td>${sign(L.commerce)}</td></tr>
        <tr><td>工钱（在岗工人）</td><td>${sign(-L.wages)}</td></tr>
        <tr><td>建筑维护</td><td>${sign(-L.upkeep)}</td></tr>
        <tr><td>商队卖货</td><td>${sign(L.tradeIn || 0)}</td></tr>
        <tr><td>商队买货</td><td>${sign(-(L.tradeOut || 0))}</td></tr>
        <tr class="total"><td>结余</td><td>${sign(net)}</td></tr>
      </table>
      ${noData ? '<p class="note">第一个月结算后才有数据。</p>' : ''}
      <h3>货物产销（近三月，每月）</h3>
      <table>
        <tr><th>货物</th><th>产</th><th>耗</th><th>盈亏</th><th>库存</th></tr>${gRows}
      </table>
      <p class="note">“耗”是百姓用掉的，蚕茧、生漆是作坊用掉的。盈亏为负时，库存会越来越少。新货物开始生产后才列出。</p>
      <h3>劳力</h3>
      <table>
        <tr><th>行业</th><th>在岗</th><th></th><th>用工优先</th></tr>${lab}
      </table>
      <p class="note">可出工 ${s.workforce} 人 · 在岗 ${s.employed} · 闲置 ${s.idle}${lentAll ? ` · 停工待料让出 ${lentAll}` : ''}${farAll ? ` · 离民居太远招不到 ${farAll}` : ''}。<br>
      平民宅出工（茅屋瓦舍一半，宅院四成多，府邸三成多），富户不出工。人不够时按「优先 → 正常 → 靠后」分人，同一档里先保粮食、防火、集市、祠庙。<br>
      停工待料（断料、满仓、田里过冬、大工程备料）半个月以上的建筑只留一人看守，其余工人先调去别处，来料后自动回来。工人从平民宅沿路走去上工，最远 ${LABOR_REACH} 步。</p>`;
  }

  renderGoals() {
    const st = STAGES[Math.min(this.sim.stage, STAGES.length - 1)];
    $('#goals-title').textContent = st.title;
    // 列表只在换阶段时重建，平时原地更新文字（否则点击会因元素被替换而失效）
    const ul = $('#goal-list');
    if (ul.dataset.stage !== st.title) {
      ul.dataset.stage = st.title;
      ul.innerHTML = st.goals.map(g => `<li data-id="${g.id}" title="点一下：看看该怎么做"><span class="tick"></span>${g.text}<span class="gp"></span></li>`).join('');
    }
    for (const g of st.goals) {
      const li = ul.querySelector(`li[data-id="${g.id}"]`);
      if (!li) continue;
      const done = this.sim.goalsDone.has(g.id);
      li.classList.toggle('done', done);
      li.querySelector('.tick').textContent = done ? '✓' : '○';
      li.querySelector('.gp').textContent = g.progress(this.sim);
    }
    const s = this.sim;
    $('#goal-hint').textContent = s.won ? '全部完成，可以继续自由经营。' : st.hint || '';
    const left = Math.max(0, Math.ceil(s.deadlineT - s.t));
    $('#goal-deadline').textContent = s.won ? '已通关' : s.over ? '本局已结束' : `期限：第${'〇一二三四五六七八九十'[DEADLINE_YEARS] || DEADLINE_YEARS}年腊月 · 还剩 ${Math.floor(left / 12)} 年 ${left % 12} 个月`;
    $('#goal-deadline').classList.toggle('urgent', !s.won && left < 18);
  }

  showInfo(b) {
    if (b) this.showSide('info');
    this.infoId = b ? b.id : null;
    $('#info').hidden = !b;
    if (b) this.renderInfo();
  }

  renderInfo() {
    const b = this.world.buildings.get(this.infoId);
    if (!b) { this.showInfo(null); return; }
    const d = BUILDINGS[b.type];
    const rows = [], ctl = [];
    let title = d.name, sub = '';
    const fs = this.world.fengshui[this.world.idx(b.i, b.j)];
    const row = (k, v, cls = '') => rows.push(`<div class="row ${cls}"><span>${k}</span><b>${v}</b></div>`);
    if (b.type === 'house') {
      const L = HOUSE_LEVELS[b.level];
      title = b.elite ? (b.level ? `${L.name} · 宅邸` : '宅邸地') : L.name;
      sub = b.elite && !b.level ? '给富户划的宅地：城里有府邸、这里有水、风水到 4.5，富户才搬来，一来就住成大宅' : ['划定的宅地，等候移民', '简陋茅屋', '粉墙瓦舍', '体面宅院', '两层楼的府邸', '有园有池的大宅', '亭台池馆的园第', '石狮把门、重檐金脊的世家'][b.level] + (b.elite ? '（富户不出工，人均赋税高）' : b.level ? '（平民宅，出工）' : '');
      if (b.level || !b.elite) row('居民', `${b.pop} / ${b.level ? L.cap : 6}`);
      if (b.incoming) row('正在迁入', `${b.incoming} 人`);
      // 家中物品：存量、够吃 / 够用几个月（毛布、铁器、米酒是锦上添花，有了多交税）
      const kinds = ['food', 'rice', 'wheat'].filter(g => b[g] > 0).length || 1;   // 主食按几样分着吃
      const uses = [...['food', 'rice', 'wheat'].map(g => [g, FOOD_PER_POP / kinds, g === 'food' ? 1 : b.level >= 4 ? 4 : 9]), ...['fish', 'meat', 'milk', 'egg'].map(g => [g, SIDE_PER_POP, WANT_FROM[g]]), ...Object.entries(GOODS_PER_POP).map(([g, r]) => [g, r, WANT_FROM[g]])];
      const inv = uses.filter(([g, , lv]) => b.level >= lv || b[g] >= 1).map(([g, r]) => {
        const n = Math.floor(b[g] || 0), mo = b.pop ? (b[g] || 0) / (b.pop * r) : 0, bonus = BONUS_GOODS[g] || SIDE_FOODS.includes(g) || (['rice', 'wheat'].includes(g) && !(b.elite && (b.level >= 6 || kinds < 2)));   // 稻麦只有富户才非要不可   // 稻麦：世家前、或已有两种主食时，缺了不算缺
        return `<span class="inv ${n <= 0 ? (bonus ? 'opt' : 'bad') : mo < 1 ? 'warn' : ''}"><b>${GOOD_NAME[g]}</b>${n}<small>${n <= 0 ? (bonus ? '无（有了多交税）' : '缺') : mo >= 9 ? '充足' : `够 ${mo.toFixed(1)} 月`}</small></span>`;
      }).join('');
      if (inv) rows.push(`<div class="invgrid"><span class="ilabel">家中物品</span>${inv}</div>`);
      row('水源', b.hasWater ? (this.world.water[this.world.idx(b.i, b.j)] === 2 ? '水井' : '河水') : '无', b.hasWater ? 'ok' : 'bad');
      if (b.level) row('信仰', b.faith ? '已满足' : '无', b.faith ? 'ok' : 'bad');
      const taxed = b.taxUntil > this.sim.t;
      if (b.level) row('税吏', taxed ? `${Math.ceil(b.taxUntil - this.sim.t)} 个月内登过门，足额交税` : '半年没登门：只交四成税', taxed ? 'ok' : 'bad');
      if (b.robbedUntil > this.sim.t) row('治安', '刚遭了贼！细软丢了一半', 'bad');
      else if (b.level >= 2) row('盗贼隐患', `${Math.round(b.crime || 0)}%${(b.crime || 0) > 70 ? '（快招贼了，建巡检司）' : ''}`, (b.crime || 0) > 70 ? 'bad' : '');
      if (b.ill) row('疫病', `染病中：每月折损人口，会传给邻居（郎中能治）`, 'bad');
      else if (b.level >= 4 || b.sick > 30) row(b.level >= 4 ? '郎中' : '疫病隐患', b.level >= 4 ? (b.health ? '有郎中照看' : '无（大宅要有）') : `${Math.round(b.sick)}%`, b.level >= 4 ? (b.health ? 'ok' : 'bad') : b.sick > 70 ? 'bad' : '');
      if (b.level >= 3) row('娱乐', b.fun ? '已满足' : '无', b.fun ? 'ok' : 'bad');
      if (b.level >= 5) row('教化', b.edu ? '已满足' : '无', b.edu ? 'ok' : 'bad');
      if (b.level >= 6) row('看戏', b.opera ? '已满足' : '无', b.opera ? 'ok' : 'bad');
      const tot = b.fs ?? fs, wx = b.wxInfo;
      row('风水', `${tot.toFixed(1)}（形势 ${fs.toFixed(1)} · 五行 ${wx ? (wx.delta >= 0 ? '+' : '') + wx.delta : 0}）`, tot >= FENGSHUI_L3 ? 'ok' : tot < 0 ? 'bad' : '');
      if (wx) row('五行', describeWx(wx), wx.delta > 0 ? 'ok' : wx.delta < 0 ? 'bad' : '');
      const sideN = b.level >= WANT_FROM.fish ? SIDE_FOODS.filter(f => b[f] > 0).length : 0;
      const warm = Object.entries(BONUS_GOODS).reduce((a, [g, t]) => a + (b.level >= WANT_FROM[g] && b[g] > 0 ? t : 0), 0);
      const stapleN = ['food', 'rice', 'wheat'].filter(g => b[g] > 0).length, plus = SIDE_TAX * sideN + warm + STAPLE_TAX * Math.max(0, stapleN - 1);
      if (b.level) row('每月赋税', `${Math.round(b.pop * L.tax * (1 + plus) * (taxed ? 1 : UNTAXED))} 文${plus ? `（加成 +${Math.round(plus * 100)}%）` : ''}${taxed ? '' : '（税吏没登门，只收四成）'}`, taxed ? '' : 'bad');
      const needs = this.sim.houseNeeds(b);
      if (b.elite && b.level >= 5 && this.sim.houseEval(b)[0] < 5) rows.push(`<div class="needs"><span>${this.sim.t < (b.grace ?? -1) ? `富户刚搬来，${Math.ceil(b.grace - this.sim.t)} 个月内等货郎、郎中上门` : '条件不够大宅：富户正在陆续搬走'}</span></div>`);
      if (!b.elite && b.level === 4) rows.push('<div class="needs ok">平民宅已到最高（府邸）。大宅、园第、世家要在风水 4.5 以上的地方另划「宅邸」，招富户来住。</div>');
      if (b.level < MAX_LEVEL && needs.length) rows.push(`<div class="needs"><span>升级所需</span><ul>${needs.map(n => `<li>${n}</li>`).join('')}</ul></div>`);
      if (b.level === MAX_LEVEL) rows.push(`<div class="needs ok">已达最高等级</div>`);
    } else if (b.type === 'ruin') {
      sub = d.desc;
      row('原址大小', `${b.size}×${b.size}`);
    } else {
      sub = d.desc;
      if (d.workers) {
        const s = this.sim, max = s.maxWorkers(b), want = b.want ?? max, lv = b.lvl || 1;
        ctl.push(`<div class="ctl"><span>工人</span><button class="mini" data-act="w-" aria-label="少招一人"${want <= 0 ? ' disabled' : ''}>−</button><b class="${(b.staff || 0) < (b.need || 0) ? 'bad' : ''}">${b.staff || 0} / ${want}</b><button class="mini" data-act="w+" aria-label="多招一人"${want >= max ? ' disabled' : ''}>＋</button><small>上限 ${max}${want === 0 ? ' · 已停工' : ''}</small></div>`);
        const c = s.upgradeCost(b);
        const nextMax = c ? Math.round(d.workers * LV_MULT[c.level]) : max;
        ctl.push(`<div class="ctl"><span>等级</span><b>${lv} / ${BLD_MAX_LEVEL}</b>${c ? `<button class="mini up" data-act="up"${s.money < c.money || s.storageStock('wood') < c.wood || s.storageStock('stone') < c.stone || s.storageStock('iron') < c.iron ? ' disabled' : ''}>升级 · ${c.money} 文 + 木料 ${c.wood}${c.stone ? ` + 石料 ${c.stone}` : ''}${c.iron ? ` + 铁器 ${c.iron}` : ''}</button>` : '<small>已是最高等级</small>'}</div>`);
        if (['farm', 'paddy', 'wheatfield', 'mulberry', 'fishery', 'meadow', 'teagarden', 'grove', 'lumber', 'mine', 'herbs', 'quarry', 'silk', 'lacquer', 'textile', 'kiln', 'smithy', 'brewery', 'toolsmith', 'drumtower', 'wenmiao'].includes(b.type)) {
          const night = b.shift === 'night';
          ctl.push(`<div class="ctl"><span>班次</span><button class="mini" data-act="shift" data-v="day" aria-pressed="${!night}">日班</button><button class="mini" data-act="shift" data-v="night" aria-pressed="${night}">昼夜两班</button><small>${night ? `产出 +${Math.round((NIGHT_SHIFT.out - 1) * 100)}%，工钱 +${Math.round((NIGHT_SHIFT.wage - 1) * 100)}%，火险 +${Math.round((NIGHT_SHIFT.fire - 1) * 100)}%` : '卯时开工、酉时收工'}</small></div>`);
        }
        if (c) ctl.push(`<p class="ctl-note">升到 ${c.level} 级：工人上限 ${max} → ${nextMax}${d.capacity ? `，容量 ${s.capacity(b)} → ${Math.round(d.capacity * LV_MULT[c.level])}` : ''}。在岗越多产出越快，工钱也越多。货栈现有木料 ${Math.floor(s.storageStock('wood'))}、石料 ${Math.floor(s.storageStock('stone'))}${c.iron ? `、铁器 ${Math.floor(s.storageStock('iron'))}` : ''}。</p>`);
      }
      const rc = recipeText(b.type);
      if (rc) row('产出', rc);
      if (d.workers && (b.staff || 0) < d.workers && !(MONUMENTS[b.type] && b.stage >= 3)) rows.push(`<div class="needs"><span>${b.staff ? '人手不足，产出按在岗比例打折' : '没有工人：城里可出工的人不够，或被优先级更高的作坊分走'}</span></div>`);
      if (b.status) row('状态', b.status);
      if (d.workers && Number.isFinite(b.laborSteps)) row('上工路程', `最近的平民宅 ${b.laborSteps} 步（最远 ${LABOR_REACH} 步）`, b.laborSteps > LABOR_REACH ? 'bad' : b.laborSteps > LABOR_REACH * 0.75 ? '' : 'ok');
      else if (d.workers && b.noLabor) row('上工路程', '附近没有住人的平民宅，工人走不到', 'bad');
      if (b.lent) row('让出工人', `停工待料，${b.lent} 人先调去别处，来料后回来`);
      if (b.herd != null) {
        const H = this.sim.herdCap(b);
        row('存栏', `${Math.floor(b.herd)} / ${H} 头`, b.icon === '饿' ? 'bad' : 'ok');
        row('饲料', `${GOOD_NAME[b.type === 'pasture' ? 'hay' : 'food']} ${Math.floor(b.feed)}`, b.feed > 0 ? 'ok' : 'bad');
        row('待运', ['milk', 'egg', 'wool', 'meat'].filter(g => b[g] >= 1 || (b.type === 'pasture' && (g === 'milk' || g === 'wool')) || (g === 'egg' && b.type === 'coop') || g === 'meat').map(g => `${GOOD_NAME[g]} ${Math.floor(b[g])}`).join(' · '));
      }
    if (['farm', 'paddy', 'wheatfield', 'mulberry', 'fishery', 'meadow', 'teagarden', 'grove', 'lumber', 'mine', 'herbs', 'quarry'].includes(b.type)) row({ paddy: '长势', wheatfield: '长势', quarry: '采石', farm: '长势', mulberry: '长势', fishery: '渔获', meadow: '牧草', teagarden: '采制', grove: '割漆', lumber: '伐木', mine: '采矿', herbs: '草药' }[b.type], `${Math.round((b.growth || 0) * 100)}%`);
      if (b.type === 'granary' || b.type === 'warehouse') {
        // 存放设置：每样货 接收 / 不收 / 调入，可设上限
        const s = this.sim, list = b.type === 'granary' ? FOODS : WARES;
        const used = list.reduce((a, g) => a + s.held(b, g), 0);
        row('容量', `${Math.floor(used)} / ${s.capacity(b)}`);
        const MODES = [['accept', '收'], ['refuse', '不收'], ['get', '调入']];
        ctl.push(`<div class="store"><div class="shead"><span>存放设置</span><small>收：推车送来就收 · 不收：不再收这样货 · 调入：派运工去别的${BUILDINGS[b.type].name}拉来 · 上限：最多存多少</small></div>${list.map(g => {
          const m = s.storeMode(b, g), cap = s.storeCap(b, g);
          return `<div class="srow"><b>${GOOD_NAME[g]}</b><span class="sq">${Math.floor(s.held(b, g))}</span>${MODES.map(([v, t]) => `<button class="mini" data-act="store" data-g="${g}" data-v="${v}" aria-pressed="${m === v}">${t}</button>`).join('')}<button class="mini" data-act="cap" data-g="${g}" data-v="-50" aria-label="上限减 50">−</button><span class="scap">${cap == null ? '不限' : cap}</span><button class="mini" data-act="cap" data-g="${g}" data-v="50" aria-label="上限加 50"${cap == null ? ' disabled' : ''}>＋</button></div>`;
        }).join('')}</div>`);
      }
      if (b.type === 'market') for (const [g, v] of Object.entries(b.stock)) if (g === 'food' || v >= 1) row(GOOD_NAME[g], `${Math.floor(v)}`);
      if (b.type === 'textile') { row('羊毛', `${Math.floor(b.wool)}`, b.wool >= 20 ? 'ok' : 'bad'); row('纺织进度', `${Math.round(b.prog * 100)}%`); row('待运毛布', `${Math.floor(b.out)}`); }
      if (MONUMENTS[b.type]) {
        const M = MONUMENTS[b.type];
        row('工期', b.stage >= 3 ? '已经落成' : `第${'一二三'[b.stage]}期 / 共三期`, b.stage >= 3 ? 'ok' : '');
        if (b.stage < 3) {
          const st = M.stages[b.stage];
          row('本期材料', Object.keys(st).map(g => `${GOOD_NAME[g]} ${Math.floor(b.mat[g] || 0)}/${st[g]}`).join(' · '), Object.keys(st).every(g => (b.mat[g] || 0) >= st[g]) ? 'ok' : 'bad');
          row('在路上', Object.entries(b.inbound || {}).filter(([, v]) => v > 0).map(([g, v]) => `${GOOD_NAME[g]} ${v}`).join(' · ') || '无');
          row('本期进度', `${Math.round(b.prog * 100)}%（料齐后约 ${M.months} 个月，工匠越多越快）`);
          row('以后几期', M.stages.slice(b.stage + 1).map((x, k) => `第${'一二三'[b.stage + 1 + k]}期 ` + Object.entries(x).map(([g, n]) => `${GOOD_NAME[g]} ${n}`).join('、')).join('；') || '最后一期');
        }
      }
      if (b.type === 'smithy') { row('矿石 · 木料', `${Math.floor(b.ore)} · ${Math.floor(b.wood)}`, b.ore >= 20 && b.wood >= 6 ? 'ok' : 'bad'); row('冶炼进度', `${Math.round(b.prog * 100)}%`); row('待运铁器', `${Math.floor(b.out)}`); }
      if (b.type === 'brewery') { row('存粮', `${Math.floor(b.grain)}`, b.grain >= 30 ? 'ok' : 'bad'); row('酿造进度', `${Math.round(b.prog * 100)}%`); row('待运米酒', `${Math.floor(b.out)}`); }
      if (b.type === 'apothecary') row('草药', `${Math.floor(b.herb)}（每次出诊用 2 份）`, b.herb >= 2 ? 'ok' : 'bad');
      if (b.type === 'lacquer') { row('生漆 · 木料', `${Math.floor(b.sap)} · ${Math.floor(b.wood)}`, b.sap >= 20 && b.wood >= 6 ? 'ok' : 'bad'); row('髹漆进度', `${Math.round(b.prog * 100)}%`); row('待运漆器', `${Math.floor(b.out)}`); }
      if (d.deco) row('风水', `周边 ${FENGSHUI[b.type][1]} 格 +${FENGSHUI[b.type][0]}（越近越多）· 五行属${'木火土金水'[WX_OF[b.type]]}`);
      if (b.type === 'silk') { row('蚕茧', `${Math.floor(b.cocoon)}`); row('织造进度', `${Math.round(b.prog * 100)}%`); row('待运丝绸', `${Math.floor(b.out)}`); }
      if (b.type === 'kiln') { row('烧制进度', `${Math.round(b.prog * 100)}%`); row('待运陶器', `${Math.floor(b.out)}`); }
      if (b.type === 'stable') row('全城马匹', `${this.sim.horses()} 匹${this.sim.horsePower() ? '：推车运工已换马车，快四成' : `，够 ${HORSE_NEED} 匹换马车`}`, this.sim.horsePower() ? 'ok' : '');
      if (b.type === 'toolsmith') { row('铁器 · 木料', `${Math.floor(b.iron)} · ${Math.floor(b.wood)}`, b.iron >= 6 && b.wood >= 4 ? 'ok' : 'bad'); row('全城工具', `${Math.floor(this.sim.storageStock('tools'))}（${this.sim.toolsOk ? `够用：作坊产出 +${Math.round(TOOL_BONUS * 100)}%` : '不够：作坊没有加成'}）`, this.sim.toolsOk ? 'ok' : ''); }
      row('风水', fs.toFixed(1));
    }
    if (b.type !== 'ruin') {
      if (b.burning) rows.unshift(`<div class="needs"><span>正在燃烧！${b.fireTeam ? '水龙队正在赶来' : '附近没有可达的水龙局，将被烧毁'}</span></div>`);
      if (b.type !== 'levee') {
        row('坚固', `${Math.round(b.cond)}%`, b.cond < 40 ? 'bad' : 'ok');
        row('火险', `${Math.round(b.fireRisk)}%`, b.fireRisk > 70 ? 'bad' : '');
      }
      if (this.world.inFloodZone(b)) row('汛险', '汛期会被淹', 'bad');
    }
    $('#info-title').textContent = title;
    $('#info-sub').textContent = sub;
    // 只在内容变了时重绘，免得按钮在点击时被替换
    const set = (sel, html) => { const el = $(sel); if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } };
    set('#info-ctl', ctl.join(''));
    set('#info-body', rows.join(''));
  }

  syncQualityTip() {
    const r = this.game.renderer;
    if (!$('#viewpop').hidden) $('#quality-val').textContent = `${QUALITY[r.quality][1]} · ${r.fps} 帧`;
    $('#opt-quality').dataset.tip = `画质 · ${QUALITY[r.quality][1]}|现在约 ${r.fps} 帧/秒，渲染分辨率 ${Math.round(r.renderer.getPixelRatio() * 100)}%。\n点击切换：自动（按帧率调分辨率）→ 高 → 中 → 低`;
  }

  update() {
    this.syncQualityTip();
    const s = this.sim;
    $('#st-money').textContent = Math.floor(s.money).toLocaleString('zh-CN');
    $('#st-pop').textContent = s.population;
    $('#st-food').textContent = s.totalFood();
    $('#st-goods').textContent = `${s.totalGoods('pottery')} · ${s.totalGoods('silk')}`;
    $('#st-labor').textContent = `${s.employed}/${s.demand}`;
    $('#st-idle').textContent = s.idle ? `闲 ${s.idle}` : '';
    $('#st-labor').parentElement.classList.toggle('warn', s.demand > s.workforce);
    if (!$('#ledger').hidden) this.renderLedger();
    if (!$('#trade').hidden) this.renderTrade();
    if (!$('#flow').hidden) this.renderFlow();
    // 右侧面板打开时收起小地图，免得挡住
    // 教程面板放在目标面板下面
    if (!$('#tut').hidden && innerWidth > 760) { const gp = $('#goals'); $('#tut').style.top = `${gp.offsetTop + gp.offsetHeight + 8}px`; }
    this.game.tutorial?.tick();
    this.game.advisor?.tick();
    $('#st-date').textContent = `${s.dateText()} · ${s.seasonName}`;
    let fsSum = 0, n = 0;
    for (const b of this.world.buildings.values()) if (b.type === 'house') { fsSum += this.world.fengshui[this.world.idx(b.i, b.j)]; n++; }
    $('#st-fs').textContent = n ? (fsSum / n).toFixed(1) : '—';
    this.renderGoals();
    if (this.infoId != null) this.renderInfo();
    // 昼夜指示
    const t = this.game.renderer.dayTime;
    $('#st-clock').textContent = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'][Math.floor(((t * 24 + 1) % 24) / 2)] + '时';
  }
}
