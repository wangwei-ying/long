// 游戏数据定义：地图、建筑、民居等级、风水来源
export const N = 64;              // 可建造区域边长（格）
export const CORE = 48;           // 河谷老城区的尺度：河道、官道按它定位，地图扩大后老城区不变，东岸与南边是新开的地
export const BRIDGE_COST = 30, BRIDGE_STONE = 4;   // 架桥：每格铜钱与石料
export const MARGIN = 18;         // 地图外围装饰地形宽度
export const WATER_Y = -0.22;     // 水面高度
export const MONTH_SECONDS = 20;  // 1 倍速下一个月的现实秒数
export const DAY_SECONDS = 90;    // 昼夜循环一圈的现实秒数（1 倍速），约四个半月
// 作息：卯时开工、酉时收工（一天里的比例）。日班的作坊只在白天干活，白天干得快些，总产出不变；
// 「昼夜两班」夜里也干，产出多三成半，工钱多六成，火险高三成
export const WORK_START = 0.24, WORK_END = 0.8, NIGHT_SHIFT = { out: 1.35, wage: 1.6, fire: 1.3 };
export const NIGHT_WALKERS = ['watchman', 'doctor', 'constable'];   // 夜里照常上街的：更夫、郎中、巡捕
export const PAVED_SPEED = 1.35;   // 走石板路快三成半
export const HORSE_NEED = 6, HORSE_SPEED = 1.4;   // 全城马匹够 6 匹，推车运工换成马车
export const TOOL_WEAR = 0.03, TOOL_BONUS = 0.2;  // 每名作坊工人每月磨损工具；工具够用时产出多两成
export const START_MONEY = 3000;

export const T_GRASS = 0, T_WATER = 1, T_MOUNTAIN = 2;

export const BUILDINGS = {
  select:  { name: '查看', glyph: '览', cost: 0, size: 1, key: '`',
             desc: '点击建筑查看详情。右键拖动平移，滚轮缩放，Q / E 旋转。' },
  pave:    { name: '石板路', glyph: '铺', cost: 6, size: 1, drag: 'line', stone: 1,
             desc: '沿着已有的土路拖动，铺成石板路：每格 6 文另加石料 1。走石板路快三成半，也不再扣周边风水。' },
  roadblock: { name: '路障', glyph: '障', cost: 10, size: 1,
             desc: '放在路上：祭司、货郎、说书人这些沿街巡游的人走到这里就掉头，送货、救火、移民照常通过。用来把巡游的人留在该去的街区。用「拆除」拆掉。' },
  road:    { name: '道路', glyph: '路', cost: 4, size: 1, key: '1', drag: 'line',
             desc: '按住拖动铺路。步行者只沿道路行走，道路须与西侧官道相连。拖过河面就架石桥：每格 30 文另加石料 4（先建采石场）。' },
  house:   { name: '民居', glyph: '宅', cost: 12, size: 1, key: '2', drag: 'area',
             desc: '平民宅：划出宅地，须在道路两格内。移民入住成茅屋 →（水、粮）瓦舍 →（祭祀、风水 2.5）宅院 →（陶器、茶楼、风水 3.5）府邸，平民宅最高到府邸。平民出工，城里的劳力都靠他们。瓦舍起买铁器、府邸起买酒和毛布，有了多交税。大宅、园第、世家要另划「宅邸」。' },
  manor:   { name: '宅邸', glyph: '邸', cost: 80, size: 1, drag: 'area',
             desc: '给富户划的宅地，须在道路两格内。城里有了府邸、这里有水、风水到 4.5，富户才会搬来，一来就是大宅（要丝绸、郎中、两种主食等），再往上是园第、世家。富户不出工，人口少，但人均赋税是平民的三四倍；条件不够时会陆续搬走。' },
  well:    { name: '水井', glyph: '井', cost: 30, size: 1, key: '3', radius: 3,
             desc: '为半径 3 格内的民居供水。紧邻河流的民居也能取水。' },
  farm:    { name: '农田', glyph: '田', cost: 60, size: 3, key: '4', workers: 6,
             desc: '种植粟米，约两个半月收获一次，由推车送往粮仓。须临路。' },
  paddy:   { name: '稻田', glyph: '稻', cost: 70, size: 3, workers: 6, nearWater: 2,
             desc: '水田种稻，约三个月收一次稻米，由推车送往粮仓。须建在河边两格内。水田不怕汛期水淹。' },
  wheatfield: { name: '麦田', glyph: '麦', cost: 60, size: 3, workers: 6,
             desc: '旱地种麦，约两个半月收一次麦子，由推车送往粮仓。' },
  granary: { name: '粮仓', glyph: '仓', cost: 120, size: 2, key: '5', workers: 5, capacity: 800,
             desc: '储存粮食，供集市挑夫来取。须临路。' },
  market:  { name: '集市', glyph: '市', cost: 80, size: 2, key: '6', workers: 4,
             desc: '挑夫从粮仓取粮、从货栈取货，货郎沿街卖给两格内的民居。' },
  mulberry: { name: '桑园', glyph: '桑', cost: 50, size: 2, workers: 4,
             desc: '种桑养蚕，约三个月收一批蚕茧，由推车送往丝坊。须临路。' },
  silk:    { name: '丝坊', glyph: '丝', cost: 110, size: 2, workers: 6,
             desc: '把蚕茧缫丝织成丝绸，攒够一车送往货栈。' },
  kiln:    { name: '陶窑', glyph: '窑', cost: 90, size: 2, workers: 5, nearWater: 4,
             desc: '取河泥烧制陶器，送往货栈。须建在河边四格内。烟火会降低周边风水。' },
  warehouse: { name: '货栈', glyph: '栈', cost: 100, size: 2, workers: 4, capacity: 400,
             desc: '存放陶器与丝绸，供集市挑夫来取。' },
  teahouse: { name: '茶楼', glyph: '茶', cost: 120, size: 2, workers: 4,
             desc: '说书人沿街巡游，为两格内的民居带来娱乐，也让街坊更体面。' },
  tradepost: { name: '商栈', glyph: '商', cost: 150, size: 2, workers: 3,
             desc: '商队每三个月经西边官道来一次，按「商队」面板的设定买卖货物。' },
  taxoffice: { name: '税课司', glyph: '税', cost: 100, size: 1, workers: 2,
             desc: '税吏沿街登门收税。半年内税吏登过门的人家足额交税，没登门的只交四成。城大了要多建几处，让税吏走遍各条街。' },
  police:  { name: '巡检司', glyph: '巡', cost: 90, size: 1, workers: 3,
             desc: '巡捕日夜沿街巡逻，压住两格内人家的盗贼隐患。第二年起瓦舍以上的人家会招贼：越富越招贼，正在衰败的人家更甚。贼得手会偷走国库的铜钱和这户的细软。' },
  firehouse: { name: '水龙局', glyph: '龙', cost: 60, size: 1, workers: 3,
             desc: '巡更人沿街清除两格内的火险；哪里起火，水龙队就沿路赶去扑救。' },
  repair:  { name: '营缮所', glyph: '缮', cost: 60, size: 1, workers: 3,
             desc: '匠人沿街修缮两格内的房屋，防止年久失修倒塌。' },
  levee:   { name: '河堤', glyph: '堤', cost: 30, size: 1, nearWater: 1, drag: 'line',
             desc: '筑在河岸边（一格内），汛期保护周围三格不被淹。可拖动连续修筑。' },
  fishery: { name: '渔坊', glyph: '渔', cost: 70, size: 2, workers: 3, nearWater: 1,
             desc: '撒网捕鱼，晒成鱼干送往粮仓。须紧挨河岸。有鱼吃的人家少吃粮、多交税。' },
  meadow:  { name: '草场', glyph: '草', cost: 40, size: 2, workers: 2,
             desc: '种牧草、割草晒干成草料，由推车送往牧场喂牛羊。' },
  pasture: { name: '牧场', glyph: '牧', cost: 90, size: 2, workers: 3,
             desc: '圈养水牛和羊，吃草场送来的草料。每天挤奶，牲口养多了就出栏成肉，都送往粮仓。断了草料牲口会掉膘、存栏减少。' },
  pigsty:  { name: '猪圈', glyph: '豕', cost: 70, size: 2, workers: 2,
             desc: '养猪，饲料是粮食（运工去粮仓拉），猪长成了出栏得肉。和人抢粮，粮仓要够。气味大，降低周边风水。' },
  coop:    { name: '禽舍', glyph: '禽', cost: 50, size: 1, workers: 2,
             desc: '养鸡鸭鹅，喂少量粮食，天天下蛋，也出禽肉，都送往粮仓。' },
  teagarden: { name: '茶园', glyph: '茗', cost: 70, size: 2, workers: 4, nearMountain: 4,
             desc: '山坡上种茶采茶，制成茶叶送往货栈。须建在山脚四格内。园第要喝茶。' },
  grove:   { name: '漆林', glyph: '漆', cost: 60, size: 2, workers: 3,
             desc: '割漆树取生漆，由推车送往漆坊。' },
  lacquer: { name: '漆坊', glyph: '器', cost: 120, size: 2, workers: 5,
             desc: '用木料做木胎，再层层髹上生漆，制成漆器送往货栈。生漆由漆林送来，木料派人去货栈取。园第要用漆器。漆易燃，火险高。' },
  textile: { name: '纺织坊', glyph: '纺', cost: 100, size: 2, workers: 4,
             desc: '把牧场剪下的羊毛纺成线、织成毛布，送往货栈。府邸以上的人家会买毛布，家里有毛布的赋税多一成；商队也收。' },
  lumber:  { name: '伐木场', glyph: '木', cost: 70, size: 2, workers: 4, nearForest: 6,
             desc: '在林边伐木，锯成木料送往漆坊或货栈。须建在树林旁（周围三格内至少六棵树）。木料用来做漆器的木胎，也用来升级建筑；每座货栈最多存三成容量的木料。' },
  quarry:  { name: '采石场', glyph: '采', cost: 80, size: 2, workers: 5, nearMountain: 1,
             desc: '在山崖下开采石料，由推车送往货栈。须紧挨山崖（一格内）。石料用来架桥、修假山石狮牌坊宝塔、升级建筑；每座货栈最多存三成容量的石料。' },
  toolsmith: { name: '铁匠铺', glyph: '匠', cost: 110, size: 1, workers: 3,
             desc: '运工从货栈取铁器和木料，打成锄、锯、凿等工具送回货栈。货栈里工具够用，各处农田、作坊、矿场产出多两成；工具每月按做工的人数磨损。' },
  stable:  { name: '马场', glyph: '马', cost: 120, size: 2, workers: 3,
             desc: '养马，吃草场送来的草料。全城马匹够 6 匹，推车和运工就换成马车，跑得快四成。马养满了卖给官府作军马，每匹 45 文。' },
  mine:    { name: '铁矿', glyph: '矿', cost: 90, size: 2, workers: 5, onOre: true,
             desc: '开采铁矿石，由推车送往冶铁坊。须建在铁矿脉上（地上发红、散着矿石的地方）：北山脚有一小片，过河往东、往南有大片矿脉。尘土大，降低周边风水。' },
  smithy:  { name: '冶铁坊', glyph: '铁', cost: 130, size: 2, workers: 5,
             desc: '烧木炭、熔铁矿，打成铁锅、农具送往货栈。矿石由铁矿送来，木料派人去货栈取。瓦舍以上的人家买铁器，有铁器的赋税多一成；建筑升到 3 级也要用铁器。炉火旺，火险很高。' },
  brewery: { name: '酒坊', glyph: '酒', cost: 100, size: 2, workers: 4,
             desc: '派运工去粮仓拉粮，蒸煮发酵酿成米酒，送往货栈。府邸以上的人家买酒，有酒的赋税多一成；商队也收。' },
  herbs:   { name: '药圃', glyph: '药', cost: 50, size: 2, workers: 3,
             desc: '种草药、晒干切片，由推车送往药铺。' },
  apothecary: { name: '药铺', glyph: '医', cost: 90, size: 1, workers: 3,
             desc: '郎中背着药箱沿街行医，消除两格内人家的疫病隐患，治好已经染病的人家。每出诊一次用掉 2 份草药，没药出不了门。大宅以上的人家要有郎中照看。' },
  dock:    { name: '码头', glyph: '渡', cost: 160, size: 2, workers: 4, nearWater: 1,
             desc: '河边的码头。漕船每四个月从南边顺河而上，按「商队」面板的设定买卖货物；一船装得比商队多，出口价高一成。进口的货由推车送进仓库。须紧挨河岸。' },
  drumtower: { name: '鼓楼', glyph: '鼓', cost: 600, size: 3, workers: 12, monument: true,
             desc: '大工程：三层砖台上起重檐楼阁，晨钟暮鼓。分三期营造，每期要运工从货栈运来石料、木料、铁器，凑齐了工匠才动工；缺哪种料，出这种料的作坊优先分到工人，货栈里的料也先留给它。建成后周边九格风水大增，十格内人家的火险涨得慢一半（更夫击鼓报警）。全城只能建一座。' },
  wenmiao: { name: '文庙', glyph: '文', cost: 900, size: 4, workers: 14, monument: true,
             desc: '大工程：棂星门、泮池、大成殿。分三期营造，要石料、木料、铁器，最后一期还要漆器；缺料时相关作坊优先分到工人。建成后周边八格风水大增，十格内的人家都算有了教化（不用书院塾师上门）。全城只能建一座。' },
  academy: { name: '书院', glyph: '书', cost: 180, size: 2, workers: 3,
             desc: '塾师沿街讲学，为两格内的人家带来教化。园第的条件之一。' },
  opera:   { name: '戏楼', glyph: '戏', cost: 220, size: 2, workers: 5,
             desc: '戏班沿街演出，世家的条件之一。' },
  pond:    { name: '池塘', glyph: '池', cost: 40, size: 1, deco: true, desc: '荷塘一方，提升周边风水。五行属水。' },
  bamboo:  { name: '竹林', glyph: '竹', cost: 20, size: 1, deco: true, desc: '一丛修竹，小幅提升风水。五行属木。' },
  rockery: { name: '假山', glyph: '石', cost: 45, size: 1, deco: true, stone: 10, desc: '湖石叠山，提升周边风水。五行属土。另需石料 10。' },
  lions:   { name: '石狮', glyph: '狮', cost: 60, size: 1, deco: true, stone: 15, desc: '一对石狮镇宅，提升风水。五行属金。另需石料 15。' },
  archway: { name: '牌坊', glyph: '坊', cost: 120, size: 1, deco: true, stone: 40, desc: '石牌坊，旌表门第，大幅提升周边风水。五行属土。另需石料 40。' },
  pagoda:  { name: '宝塔', glyph: '塔', cost: 400, size: 2, deco: true, stone: 80, desc: '七级浮屠，镇一方风水，影响范围很大。五行属火。另需石料 80。' },
  ruin:    { name: '废墟', glyph: '墟', cost: 0, size: 1, desc: '火烧、水淹或年久倒塌留下的废墟，用「拆除」清理。' },
  temple:  { name: '祠庙', glyph: '庙', cost: 150, size: 2, key: '7', workers: 3,
             desc: '祭司沿街巡游，满足两格内百姓的信仰，也能改善周边风水。' },
  garden:  { name: '园林', glyph: '园', cost: 25, size: 1, key: '8',
             desc: '亭台小池，显著提升周边风水。' },
  clear:   { name: '拆除', glyph: '拆', cost: 2, size: 1, key: '9', drag: 'area',
             desc: '拖动框选，拆除建筑、道路或伐树。官道不可拆。' },
};
export const TOOL_ORDER = ['select', 'road', 'manor', 'paddy', 'wheatfield', 'taxoffice', 'police', 'pave', 'roadblock', 'toolsmith', 'stable', 'house', 'well', 'farm', 'granary', 'market', 'temple', 'garden', 'clear',
  'mulberry', 'silk', 'kiln', 'warehouse', 'teahouse', 'tradepost', 'firehouse', 'repair', 'levee',
  'fishery', 'meadow', 'pasture', 'pigsty', 'coop', 'textile', 'teagarden', 'grove', 'lacquer', 'lumber', 'quarry', 'mine', 'smithy', 'brewery', 'herbs', 'apothecary', 'academy', 'opera', 'dock', 'drumtower', 'wenmiao', 'pond', 'bamboo', 'rockery', 'lions', 'archway', 'pagoda'];
// 工具栏分组（分隔线位置）
export const TOOL_GROUPS = [['select', 'road', 'clear'], ['house', 'well', 'garden'], ['farm', 'granary', 'market', 'tradepost'], ['mulberry', 'silk', 'kiln', 'warehouse'], ['temple', 'teahouse'], ['firehouse', 'repair', 'levee']];

export const HOUSE_LEVELS = [
  { name: '宅地', cap: 0, tax: 0 },
  { name: '茅屋', cap: 6, tax: 0.15 },
  { name: '瓦舍', cap: 12, tax: 0.3 },
  { name: '宅院', cap: 20, tax: 0.5 },
  { name: '府邸', cap: 28, tax: 0.75 },
  // 以下三级是富户的宅邸：人少、不出工，人均赋税高
  { name: '大宅', cap: 16, tax: 2.6 },
  { name: '园第', cap: 20, tax: 3.6 },
  { name: '世家', cap: 24, tax: 4.8 },
];
export const MAX_LEVEL = HOUSE_LEVELS.length - 1;
export const COMMON_MAX = 4, ELITE_MIN = 5;   // 平民宅最高到府邸；宅邸从大宅起
export const ELITE_GRACE = 4;   // 富户刚搬来，几个月内条件不够也不走（等货郎送货）
export const FENGSHUI_L4 = 3.5, FENGSHUI_L5 = 4.5, FENGSHUI_L6 = 5.5, FENGSHUI_L7 = 6.5;
// 各级民居出工比例：寒门出工多，富户出工少
export const WORK_SHARE = [0, 0.5, 0.5, 0.42, 0.32, 0, 0, 0];   // 富户（大宅以上）不出工
// 劳力分配优先级（数字小的先分到人）
// 基础需求（粮、防火、集市、祭祀）先分到人，奢侈品作坊与书院戏楼最后
export const LABOR_PRIORITY = { farm: 0, paddy: 0, wheatfield: 0, granary: 0, taxoffice: 1, police: 1, firehouse: 1, market: 1, temple: 1, repair: 2, teahouse: 2, mulberry: 2, silk: 2, kiln: 2, warehouse: 2, tradepost: 2,
  apothecary: 1, herbs: 2, toolsmith: 2, stable: 3, dock: 2, drumtower: 2, wenmiao: 2, lumber: 2, quarry: 2, academy: 2, opera: 2, mine: 3, smithy: 3, brewery: 3, textile: 3, fishery: 3, meadow: 3, pasture: 3, pigsty: 3, coop: 3, teagarden: 3, grove: 3, lacquer: 3 };

// ---------- 用工统筹 ----------
// 行业分类：账簿里按行业设「优先 / 正常 / 靠后」
export const LABOR_CATS = [
  { id: 'food', name: '粮食仓储', types: ['farm', 'paddy', 'wheatfield', 'granary', 'warehouse'] },
  { id: 'market', name: '集市商贸', types: ['market', 'tradepost', 'dock'] },
  { id: 'civic', name: '防火治安', types: ['firehouse', 'repair', 'police', 'taxoffice'] },
  { id: 'health', name: '医药', types: ['herbs', 'apothecary'] },
  { id: 'rite', name: '礼乐教化', types: ['temple', 'teahouse', 'academy', 'opera'] },
  { id: 'craft', name: '手工作坊', types: ['mulberry', 'silk', 'kiln', 'textile', 'brewery', 'toolsmith'] },
  { id: 'luxury', name: '茶漆', types: ['teagarden', 'grove', 'lacquer'] },
  { id: 'mining', name: '伐木采冶', types: ['lumber', 'quarry', 'mine', 'smithy'] },
  { id: 'herd', name: '牧渔', types: ['fishery', 'meadow', 'pasture', 'pigsty', 'coop', 'stable'] },
  { id: 'build', name: '大工程', types: ['drumtower', 'wenmiao'] },
];
export const LABOR_CAT_OF = Object.fromEntries(LABOR_CATS.flatMap(c => c.types.map(t => [t, c.id])));
// 工人从平民宅沿路走去上工，最远走这么多步；再远的建筑招不到工
export const LABOR_REACH = 40;
// 停工待料（断料、满仓、田里过冬、大工程备料）超过这么久，只留一人看守，其余工人先调去别处
export const STALL_MONTHS = 0.5;

// ---------- 建筑等级与工人 ----------
// 有工人的建筑可升到 3 级：工人上限 ×1 / ×1.5 / ×2，仓库容量同比例扩大；产出、巡游速度按在岗人数算（在岗越多越快，工钱也越多）
export const BLD_MAX_LEVEL = 3;
export const LV_MULT = [0, 1, 1.5, 2];
// 升到第 n 级的花费：铜钱 = 造价 × money，另加木料
export const UPGRADE = [null, null, { money: 0.6, wood: 20, stone: 10 }, { money: 1.0, wood: 40, stone: 20, iron: 10 }];

// ---------- 货物 ----------
// 主食（粟）与副食（鱼、肉）存粮仓；陶器、丝绸、茶叶、漆器存货栈；蚕茧、生漆是半成品，直接送作坊
export const STAPLES = ['food', 'rice', 'wheat'];   // 主食：粟米、稻米、麦子
export const FOODS = ['food', 'rice', 'wheat', 'fish', 'meat', 'milk', 'egg'];
export const STAPLE_TAX = 0.05;   // 主食每多一种，赋税多半成
// 税吏：半年内登过门的人家足额交税，没登门的只交四成
export const TAX_MONTHS = 6, UNTAXED = 0.4;
// 治安：第二年起瓦舍以上的人家积累盗贼隐患（按等级每月涨），衰败中的人家涨得更快；满了贼就得手
export const CRIME = { fromYear: 2, rate: [0, 0, 1.2, 1.5, 1.9, 2.3, 2.7, 3.1], decline: 1.6, steal: 1.5, goods: 0.5 };
export const SIDE_FOODS = ['fish', 'meat', 'milk', 'egg'];
export const WARES = ['pottery', 'silk', 'tea', 'lacquer', 'cloth', 'wood', 'stone', 'iron', 'tools', 'wine'];
export const ALL_GOODS = ['food', 'rice', 'wheat', 'fish', 'meat', 'milk', 'egg', 'hay', 'cocoon', 'sap', 'wool', 'wood', 'stone', 'ore', 'herb', 'pottery', 'silk', 'cloth', 'iron', 'tools', 'wine', 'tea', 'lacquer'];
export const GOOD_NAME = { rice: '稻米', wheat: '麦子', tools: '工具', stone: '石料', ore: '铁矿石', iron: '铁器', wine: '米酒', herb: '草药', wool: '羊毛', cloth: '毛布', food: '粟米', fish: '鱼', meat: '肉', milk: '奶', egg: '蛋', hay: '草料', cocoon: '蚕茧', sap: '生漆', wood: '木料', pottery: '陶器', silk: '丝绸', tea: '茶叶', lacquer: '漆器' };
// 每人每月消耗；副食每有一种，主食少吃 SIDE_SAVE，赋税多 SIDE_TAX
export const SIDE_PER_POP = 0.04, SIDE_SAVE = 0.035, SIDE_TAX = 0.1;
// 各级民居从货郎那里要什么货（从第几级开始要）
export const CLOTH_TAX = 0.1; // 府邸以上有毛布的人家，赋税多一成
// 锦上添花的货：不是升级条件，家里有就多交税（赋税加成）
export const BONUS_GOODS = { cloth: CLOTH_TAX, iron: 0.1, wine: 0.1 };
export const WANT_FROM = { iron: 2, wine: 4, cloth: 4, food: 1, fish: 3, meat: 3, milk: 3, egg: 3, pottery: 3, silk: 4, tea: 5, lacquer: 5 };

// ---------- 灾害 ----------
// 火险：每月增长的点数（满 100 起火）；民居按等级
export const FIRE_RATE = { paddy: 0, wheatfield: 0, taxoffice: 2.5, police: 2, toolsmith: 6, stable: 2, dock: 2.5, drumtower: 1.5, wenmiao: 1.5, quarry: 0.5, mine: 1.5, smithy: 9, brewery: 3.5, herbs: 0, apothecary: 2.5, textile: 4, house: [0, 4.5, 3.5, 2.5, 2, 1.8, 1.6, 1.5], lumber: 3, lacquer: 7, academy: 3, opera: 4.5, fishery: 1.5, meadow: 1.5, pasture: 2, pigsty: 1.5, coop: 1.5, kiln: 10, silk: 4, teahouse: 4, granary: 3, warehouse: 3, market: 3.5, temple: 3, tradepost: 3, farm: 0, mulberry: 0 };
export const BURN_MONTHS = 1.5;       // 无人扑救时烧成废墟的时间
export const SPREAD_PER_MONTH = 0.4;  // 每月蔓延到邻居的概率
// 年久失修：每月坚固度下降
export const DECAY_RATE = { house: 1.4, farm: 0.8, mulberry: 0.8, kiln: 2.6, default: 1.6 };
// 疫病：第三年起人烟稠密，民居积累疫病隐患（满 100 染病）。郎中出诊清零、治好染病人家
// rate 按民居等级每月增长；周围两格内每多一户人家再快 crowd；缺水再快 dry 倍
// 染病期间每月折损 loss 的人口，每月有 spread 的机会传给邻居，lasts 个月后自愈
export const PLAGUE = { fromYear: 3, rate: [0, 2.2, 2, 1.7, 1.4, 1.2, 1, 0.9], crowd: 0.12, dry: 1.5, loss: 0.25, spread: 0.35, lasts: 2, herbPerTrip: 2, herbCap: 60 };
export const HEALTH_MONTHS = 8;    // 郎中看过之后照看的月数（大宅以上要有）
export const FLOOD = { fromYear: 2, chance: 0.6, warnMonth: 3, month: 5, reach: 3, damage: 45, leveeRadius: 3 };

// ---------- 商队 ----------
export const TRADE = {
  every: 3,  // 每几个月来一次
  boatEvery: 4, boatCap: 1.5, boatSell: 1.1,  // 漕船：每四个月一船，每种货能装商队的 1.5 倍，出口价高一成
  cap: { rice: 200, wheat: 200, tools: 60, stone: 120, ore: 100, iron: 60, wine: 80, herb: 60, wool: 100, cloth: 60, milk: 80, egg: 80, hay: 120, food: 240, fish: 80, meat: 80, pottery: 80, silk: 80, cocoon: 120, tea: 60, lacquer: 50, sap: 80, wood: 100 },
  sell: { rice: 0.9, wheat: 0.9, tools: 6, stone: 1, ore: 1.2, iron: 8, wine: 6, herb: 2, wool: 2, cloth: 9, milk: 1.5, egg: 1.2, hay: 0.4, food: 0.8, fish: 1.6, meat: 2, pottery: 4, silk: 8, cocoon: 1.5, tea: 9, lacquer: 14, sap: 3, wood: 1.2 },   // 出口每单位得钱
  buy: { rice: 1.5, wheat: 1.5, tools: 10, stone: 2.2, ore: 2.2, iron: 13, wine: 10, herb: 3.5, wool: 3.5, cloth: 15, milk: 2.6, egg: 2.2, hay: 1, food: 1.4, fish: 2.8, meat: 3.5, pottery: 7, silk: 13, cocoon: 2.5, tea: 15, lacquer: 22, sap: 5, wood: 2.5 },  // 进口每单位花钱
};

// ---------- 大工程 ----------
// 每期要的材料（运工从货栈运来），材料齐了工匠按在岗人数干 months 个月
export const MONUMENTS = {
  drumtower: { months: 3, stages: [{ stone: 80, wood: 40 }, { stone: 60, wood: 60, iron: 10 }, { stone: 40, wood: 50, iron: 20 }], fireRadius: 10 },
  wenmiao: { months: 4, stages: [{ stone: 70, wood: 60 }, { stone: 40, wood: 100, iron: 15 }, { stone: 60, wood: 60, iron: 25, lacquer: 20 }], eduRadius: 10 },
};
export const MONUMENT_HAULERS = 3, MONUMENT_TRIP = 30;

// ---------- 关卡 ----------
export const DEADLINE_YEARS = 14;     // 第十四年腊月前完成
export const DEBT_LIMIT = -1000, DEBT_MONTHS = 4;
export const WAGE = 2;      // 每名在岗工人每月工钱
export const UPKEEP = 0.04;  // 建筑每月维护费 = 造价 × 比例
export const PRICE = { rice: 0.45, wheat: 0.45, iron: 4, wine: 4, cloth: 5, milk: 0.8, egg: 0.7, food: 0.4, fish: 0.8, meat: 1, pottery: 3, silk: 6, tea: 7, lacquer: 10 }; // 货郎每卖出一单位，城中所得市税

export const FUN_MONTHS = 8;
export const GOODS_PER_POP = { pottery: 0.05, silk: 0.04, tea: 0.03, lacquer: 0.012, cloth: 0.02, iron: 0.012, wine: 0.03 };
export const WEAVE_BATCH = 20, WEAVE_MONTHS = 1.5, CLOTH_OUT = 10; // 每人每月消耗
// 新产业：[生长或制作月数, 每批产量]
export const FISH_MONTHS = 1.5, FISH_YIELD = 40;
export const MEADOW_MONTHS = 2, MEADOW_YIELD = 60;
// 畜牧：存栏头数是真的。喂饱了才繁殖、出产；断料掉膘、存栏减少；接近上限就出栏宰杀成肉
// start 起始存栏，cap 存栏上限（1 级），feed 饲料种类与每头每月吃多少，breed 每月繁殖率，
// milk / egg 每头每月产量（要有人手），meat 每出栏一头得肉
export const HERDS = {
  pasture: { animals: ['buffalo', 'sheep'], start: 4, cap: 10, feed: 'hay', eat: 1.5, breed: 0.12, milk: 3, wool: 1.2, meat: 20 },
  pigsty: { animals: ['pig'], start: 3, cap: 10, feed: 'food', eat: 2, breed: 0.22, meat: 15 },
  coop: { animals: ['hen', 'duck', 'chicken', 'goose'], start: 6, cap: 16, feed: 'food', eat: 0.4, breed: 0.25, egg: 2.5, meat: 3 },
  stable: { animals: ['horse'], start: 3, cap: 8, feed: 'hay', eat: 1.2, breed: 0.1, sell: 45 },
};
export const TEA_MONTHS = 2.5, TEA_YIELD = 40;
export const GROVE_MONTHS = 2.5, GROVE_YIELD = 40;
export const LACQUER_BATCH = 20, LACQUER_MONTHS = 1.5, LACQUER_OUT = 12, LACQUER_WOOD = 6;
export const LUMBER_MONTHS = 2, LUMBER_YIELD = 40;
export const MINE_MONTHS = 2, MINE_YIELD = 40;
export const QUARRY_MONTHS = 2, QUARRY_YIELD = 40;
// 伐木：每收一批砍掉附近两棵树，砍过的地方 REGROW 个月后长回来；附近没树了就停工
export const FELL_PER_HARVEST = 2, REGROW_MONTHS = 10, FELL_RADIUS = 3;
export const HERB_MONTHS = 2, HERB_YIELD = 30;
// 冶铁：矿石 20 + 木料 6 → 铁器 12；酿酒：粮 30 → 米酒 15
export const SMELT_BATCH = 20, SMELT_WOOD = 6, SMELT_OUT = 12, SMELT_MONTHS = 1.5;
export const BREW_BATCH = 30, BREW_OUT = 15, BREW_MONTHS = 1.5;
export const TOOL_IRON = 6, TOOL_WOOD = 4, TOOL_OUT = 10, TOOL_MONTHS = 1;   // 铁匠铺：铁器 6 + 木料 4 → 工具 10
export const SILK_OUT = 12;
export const EDU_MONTHS = 8, OPERA_MONTHS = 8;

export const MULBERRY_MONTHS = 3, MULBERRY_YIELD = 60;   // 蚕茧
export const SILK_BATCH = 20, SILK_MONTHS = 1;           // 20 蚕茧 → 12 丝绸
export const KILN_MONTHS = 1.5, KILN_YIELD = 20;
export const LOT_IMMIGRANTS = 6;  // 空宅地可迎入的人数
export const FOOD_PER_POP = 0.35; // 每人每月耗粮
export const FARM_MONTHS = 2.5;
export const FARM_YIELD = 160;
export const PADDY_MONTHS = 3, PADDY_YIELD = 170, WHEAT_MONTHS = 2.5, WHEAT_YIELD = 150;
export const FAITH_MONTHS = 8;    // 祭司经过后信仰维持的月数
export const FENGSHUI_L3 = 2.5;

// 风水来源：[强度, 半径]。山水取最大值，其余叠加
// ---------- 五行 ----------
// 0 木 1 火 2 土 3 金 4 水。生：木→火→土→金→水→木；克：木克土、火克金、土克水、金克木、水克火
export const WX = ['木', '火', '土', '金', '水'];
export const WX_COLOR = ['#3f8f5a', '#c8402e', '#d4a83a', '#e6e2d6', '#24324a'];
export const WX_SHENG = [1, 2, 3, 4, 0];
export const WX_KE = [2, 3, 4, 0, 1];
export const WX_OF = { paddy: 4, wheatfield: 0, taxoffice: 2, police: 3, garden: 0, farm: 0, mulberry: 0, silk: 0, kiln: 1, teahouse: 1, temple: 1, granary: 2, levee: 2, repair: 2, ruin: 2, market: 3, warehouse: 3, tradepost: 3, well: 4, firehouse: 4,
  textile: 0, fishery: 4, meadow: 0, pasture: 2, pigsty: 4, coop: 3, teagarden: 0, grove: 0, lacquer: 1, lumber: 0, toolsmith: 3, stable: 1, dock: 4, drumtower: 2, wenmiao: 0, quarry: 2, mine: 3, smithy: 3, brewery: 4, herbs: 0, apothecary: 0, academy: 0, opera: 1, pond: 4, bamboo: 0, rockery: 2, lions: 3, archway: 2, pagoda: 1 };
// 民居按朝向定五行：朝南属火、朝东属木、朝西属金、朝北属水
export const FACING_WX = { S: 1, E: 0, W: 3, N: 4 };
export const FACING_NAME = { S: '朝南', E: '朝东', W: '朝西', N: '朝北' };
// 周边五行对民居风水的加减
export const WX_EFFECT = { sheng: 1.0, same: 0.5, xie: -0.3, hao: -0.3, ke: -1.0 };
export const WX_REL_NAME = { sheng: '生', same: '比和', xie: '泄', hao: '耗', ke: '克' };

export const FENGSHUI = {
  water: [3, 4], mountain: [2.5, 6], tree: [0.6, 2],
  garden: [3, 3], temple: [2, 4], house3: [0.6, 2],
  farm: [-1.2, 2], paddy: [0.3, 2], wheatfield: [-1.2, 2], taxoffice: [-0.3, 1], police: [-0.3, 1], granary: [-2.5, 3], market: [-1, 2], road: [-0.25, 1],
  house4: [1, 2], house5: [1.5, 3], teahouse: [1.5, 3], kiln: [-2.5, 3], warehouse: [-1.5, 2], silk: [-0.5, 1], mulberry: [0.4, 2],
  house6: [2, 3], house7: [2.5, 3], textile: [-0.4, 1], fishery: [-0.6, 2], meadow: [0.6, 2], pasture: [-1.2, 3], pigsty: [-2, 3], coop: [-0.6, 2], lumber: [-0.8, 2], toolsmith: [-1, 2], stable: [-0.8, 2], dock: [-0.8, 2], drumtower: [5, 9], wenmiao: [4.5, 8], site: [-1, 2], quarry: [-1.5, 3], mine: [-2, 3], smithy: [-2.2, 3], brewery: [-0.5, 2], herbs: [0.8, 2], apothecary: [0.6, 2], teagarden: [1, 2], grove: [0.4, 2], lacquer: [-1.2, 2], academy: [2.2, 4], opera: [1.8, 3],
  pond: [2.4, 3], bamboo: [1.2, 2], rockery: [1.8, 2], lions: [1.4, 2], archway: [2.8, 4], pagoda: [4, 7],
};

// ---------- 季节 ----------
// 正月至三月春、四至六月夏、七至九月秋、十月至腊月冬。冬月、腊月、正月田里停长（冬小麦慢长一半），
// 其余月份长得快些，一年的总收成不变；秋天阔叶变黄变红，冬天下雪
export const SEASON_NAMES = ['春', '春', '春', '夏', '夏', '夏', '秋', '秋', '秋', '冬', '冬', '冬'];
export const DEAD_MONTHS = [10, 11, 0];
export const SEASONAL = ['farm', 'paddy', 'wheatfield', 'mulberry', 'teagarden', 'meadow', 'grove', 'herbs'];
export const WINTER_WHEAT = 0.5;   // 冬小麦在冬天按这个比例慢长
// 某种作物在 t 时刻（以月计）的生长倍率：一年 12 个月平均下来是 1
export function seasonGrowth(type, t) {
  if (!SEASONAL.includes(type)) return 1;
  const dead = DEAD_MONTHS.includes(Math.floor(t) % 12);
  if (type === 'wheatfield') { const k = 12 / (9 + 3 * WINTER_WHEAT); return dead ? k * WINTER_WHEAT : k; }
  return dead ? 0 : 12 / 9;
}
// 画面上的雪与秋色（0~1），按月份平滑过渡：十月底开始落雪，冬月、腊月全白，正月、二月化雪；七月起叶子转黄，十月落尽
export function seasonLook(t) {
  const m = ((t % 12) + 12) % 12;
  const ramp = (a, b) => Math.min(1, Math.max(0, (m - a) / (b - a)));
  const snow = m >= 9.6 ? Math.min(1, ramp(9.6, 10.6)) : m < 2 ? 1 - ramp(0.3, 1.8) : 0;
  const autumn = m >= 6.3 && m < 10.2 ? Math.min(ramp(6.3, 7.8), 1 - ramp(9.4, 10.2)) : 0;
  return { snow, autumn };
}

export const MONTHS = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月'];

// 关卡：五个阶段，完成后出现下一阶段；全部完成即通关
export const STAGES = [
  { title: '营城之志', done: '城池初成', doneText: '河谷里已有一百五十余口人家，宅院林立，祠庙香火不断。下一步：烧陶、养蚕、织绸，让城里兴起百业。',
    hint: '先多开一块田；民居缺水就打井；修祠庙，在宅子旁种园林提升风水。',
    goals: [
      { id: 'pop', text: '人口达到 150', check: s => s.population >= 150, progress: s => `${s.population}/150` },
      { id: 'l3', text: '3 座民居升为宅院', level: 3, check: s => s.countHouses(3) >= 3, progress: s => `${s.countHouses(3)}/3` },
      { id: 'temple', text: '修建祠庙', check: s => s.countType('temple') >= 1, progress: s => `${s.countType('temple')}/1` },
    ] },
  { title: '兴业之志', done: '百业兴旺', doneText: '窑火不熄，机杼声声，水龙局与营缮所守着全城。最后一步：让城池繁华，与远方商队往来。',
    hint: '河边建陶窑，配货栈；桑园 → 丝坊。茶楼让宅院升府邸。建水龙局防火、营缮所修房。',
    goals: [
      { id: 'pottery', text: '陶器月产 ≥ 25', check: s => s.avgStats(3).prod.pottery >= 25, progress: s => `${Math.round(s.avgStats(3).prod.pottery)}/25` },
      { id: 'silkp', text: '丝绸月产 ≥ 16', check: s => s.avgStats(3).prod.silk >= 16, progress: s => `${Math.round(s.avgStats(3).prod.silk)}/16` },
      { id: 'l4', text: '6 座民居升为府邸', level: 4, check: s => s.countHouses(4) >= 6, progress: s => `${s.countHouses(4)}/6` },
      { id: 'safety', text: '修建水龙局与营缮所', check: s => s.countType('firehouse') >= 1 && s.countType('repair') >= 1, progress: s => `${Math.min(1, s.countType('firehouse')) + Math.min(1, s.countType('repair'))}/2` },
    ] },
  { title: '繁华之志', done: '郡城繁华', doneText: '陶器丝绸流通四方，大宅门前车马往来，商队岁岁不绝。最后一步：茶香漆光，书声戏韵，让城中出几户园第世家。',
    hint: '多建民居补人口与劳力；在风水 4.5 以上的地方划「宅邸」招富户，大宅要丝绸、郎中、两种主食；建商栈，在「商队」里把多余的货卖出去。',
    goals: [
      { id: 'pop3', text: '人口达到 600', check: s => s.population >= 600, progress: s => `${s.population}/600` },
      { id: 'l5', text: '5 座宅邸住进大宅富户', level: 5, check: s => s.countHouses(5) >= 5, progress: s => `${s.countHouses(5)}/5` },
      { id: 'trade', text: '商队贸易收入 1500 文', check: s => s.record.tradeIncome >= 1500, progress: s => `${Math.min(1500, s.record.tradeIncome)}/1500` },
      { id: 'gold', text: '铜钱积累到 10000', check: s => s.money >= 10000, progress: s => `${Math.floor(s.money)}/10000` },
    ] },
  { title: '鼎盛之志', done: '名城鼎盛', doneText: '园第连甍，世家门前牌坊高耸；书院弦歌，戏楼锣鼓，茶漆远销。河谷新城已是天下名城。',
    hint: '山脚种茶、建漆林漆坊；渔坊、牧场供上鱼肉；书院、戏楼沿街巡游；用池塘、假山、牌坊、宝塔把风水推到 5.5 以上。',
    goals: [
      { id: 'pop4', text: '人口达到 900', check: s => s.population >= 900, progress: s => `${s.population}/900` },
      { id: 'l6', text: '4 座宅邸升为园第', level: 6, check: s => s.countHouses(6) >= 4, progress: s => `${s.countHouses(6)}/4` },
      { id: 'l7', text: '1 座宅邸升为世家', level: 7, check: s => s.countHouses(7) >= 1, progress: s => `${s.countHouses(7)}/1` },
      { id: 'culture', text: '修建书院与戏楼', check: s => s.countType('academy') >= 1 && s.countType('opera') >= 1, progress: s => `${Math.min(1, s.countType('academy')) + Math.min(1, s.countType('opera'))}/2` },
    ] },
  { title: '千秋之志', done: '千秋名城', doneText: '鼓楼晨钟暮鼓，文庙弦歌不辍，漕船泊满码头。这座河谷新城已是千秋之业。',
    hint: '采石场出石料、伐木场出木料、冶铁坊出铁器，攒在货栈里；建鼓楼或文庙，运工会把材料运去，三期完工。河边建码头，漕船来做买卖。',
    goals: [
      { id: 'monument', text: '建成一座大工程（鼓楼或文庙）', check: s => s.monumentsDone() >= 1, progress: s => `${s.monumentsDone()}/1` },
      { id: 'pop5', text: '人口达到 1100', check: s => s.population >= 1100, progress: s => `${s.population}/1100` },
      { id: 'l7b', text: '2 座宅邸升为世家', level: 7, check: s => s.countHouses(7) >= 2, progress: s => `${s.countHouses(7)}/2` },
    ] },
];

// 各作坊的原料与产出（按 1 级满员计；详情卡与面板据此写说明）
export const RECIPES = {
  farm: { out: ['food', FARM_YIELD], months: FARM_MONTHS, to: '粮仓' },
  paddy: { out: ['rice', PADDY_YIELD], months: PADDY_MONTHS, to: '粮仓' },
  wheatfield: { out: ['wheat', WHEAT_YIELD], months: WHEAT_MONTHS, to: '粮仓' },
  mulberry: { out: ['cocoon', MULBERRY_YIELD], months: MULBERRY_MONTHS, to: '丝坊' },
  silk: { in: [['cocoon', SILK_BATCH, '桑园']], out: ['silk', SILK_OUT], months: SILK_MONTHS, to: '货栈' },
  kiln: { in: [['河泥', 0, '就地取用']], out: ['pottery', KILN_YIELD], months: KILN_MONTHS, to: '货栈' },
  fishery: { out: ['fish', FISH_YIELD], months: FISH_MONTHS, to: '粮仓' },
  meadow: { out: ['hay', MEADOW_YIELD], months: MEADOW_MONTHS, to: '牧场' },
  textile: { in: [['wool', WEAVE_BATCH, '牧场']], out: ['cloth', CLOTH_OUT], months: WEAVE_MONTHS, to: '货栈' },
  teagarden: { out: ['tea', TEA_YIELD], months: TEA_MONTHS, to: '货栈' },
  grove: { out: ['sap', GROVE_YIELD], months: GROVE_MONTHS, to: '漆坊' },
  lumber: { out: ['wood', LUMBER_YIELD], months: LUMBER_MONTHS, to: '漆坊、冶铁坊或货栈' },
  mine: { out: ['ore', MINE_YIELD], months: MINE_MONTHS, to: '冶铁坊' },
  quarry: { out: ['stone', QUARRY_YIELD], months: QUARRY_MONTHS, to: '货栈' },
  smithy: { in: [['ore', SMELT_BATCH, '铁矿'], ['wood', SMELT_WOOD, '伐木场，从货栈取']], out: ['iron', SMELT_OUT], months: SMELT_MONTHS, to: '货栈' },
  brewery: { in: [['food', BREW_BATCH, '运工去粮仓拉']], out: ['wine', BREW_OUT], months: BREW_MONTHS, to: '货栈' },
  toolsmith: { in: [['iron', TOOL_IRON, '冶铁坊，从货栈取'], ['wood', TOOL_WOOD, '伐木场，从货栈取']], out: ['tools', TOOL_OUT], months: TOOL_MONTHS, to: '货栈' },
  herbs: { out: ['herb', HERB_YIELD], months: HERB_MONTHS, to: '药铺' },
  lacquer: { in: [['sap', LACQUER_BATCH, '漆林'], ['wood', LACQUER_WOOD, '伐木场，从货栈取']], out: ['lacquer', LACQUER_OUT], months: LACQUER_MONTHS, to: '货栈' },
};
const fmtMonths = m => `${m} 月`;
// 「生漆 20（漆林）+ 木料 6（…）→ 漆器 12 / 1.5 月，送往货栈」
export function recipeText(type) {
  const H = HERDS[type];
  if (H) {
    const outs = [H.milk && `奶 ${H.milk}`, H.egg && `蛋 ${H.egg}`, H.wool && `羊毛 ${H.wool}（送纺织坊）`].filter(Boolean).join('、');
    if (H.sell) return `${GOOD_NAME[H.feed]} ${H.eat}（草场送来）/ 匹 / 月。起始 ${H.start} 匹，上限 ${H.cap}，养满了每匹卖 ${H.sell} 文。全城够 ${HORSE_NEED} 匹，推车运工换成马车`;
    return `${GOOD_NAME[H.feed]} ${H.eat}（${H.feed === 'hay' ? '草场送来' : '运工去粮仓拉'}）/ 头 / 月 → ${outs ? outs + ' / 头 / 月，' : ''}出栏每头得肉 ${H.meat}，送往粮仓。起始存栏 ${H.start}，上限 ${H.cap}`;
  }
  const r = RECIPES[type];
  if (!r) return null;
  const name = g => GOOD_NAME[g] || g;
  const ins = (r.in || []).map(([g, n, from]) => n ? `${name(g)} ${n}（${from}）` : `${name(g)}（${from}）`).join(' + ');
  return `${ins ? ins + ' → ' : ''}${name(r.out[0])} ${r.out[1]} / ${fmtMonths(r.months)}，送往${r.to}`;
}
