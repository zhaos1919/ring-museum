// 西周垂冠凤鸟纹爵 · 局部探索热点配置
// ─────────────────────────────────────────────
// 知识内容全部由本文件驱动，修改文案无需改组件代码。
// knowledge / observationPrompt / story 字段可单独维护。

export const JUE_HOTSPOTS = {
  artifactId: 'bronze-wine-cup',
  title: '西周垂冠凤鸟纹爵',
  model: '/models/jue_interactive_web.glb',
  referenceImage: '/assets/jue/jue-structure-reference.png',
  completionCount: 6,

  hotspots: [
    {
      id: 'spout',
      childTitle: '液体从哪里流出？',
      label: '流',
      terms: ['方唇', '流部', '槽形流', '颈部', '斜颈'],
      hitNodes: ['hit_spout'],
      highlightNodes: ['highlight_spout'],
      partModel: '/models/jue/parts/spout.glb',
      detailImages: [],
      positionHint: '流位于器物前端，向前伸出。',
      knowledge: '流是爵用来倾倒酒液的部位，内部呈槽形。流的根部与颈部相连，口沿处为方唇。',
      observationPrompt: '',
      story: '前面这个像小水槽一样的长嘴巴叫“流”，从夏朝开始就有了，是用来倒酒的。这件爵上的流宽宽的往上翘，酒能顺顺当当地流出来，不会洒得到处都是！',
      enabled: true,
    },
    {
      id: 'handle',
      childTitle: '器物侧面的把手藏着什么形象？',
      label: '鋬与兽首',
      terms: ['半环形鋬', '鋬兽首'],
      hitNodes: ['hit_handle'],
      highlightNodes: ['highlight_handle'],
      partModel: '/models/jue/parts/handle.glb',
      detailImages: [],
      positionHint: '鋬位于器身一侧，呈半环形，与器腹相连。',
      knowledge: '鋬是器物侧面的半环形把手，便于执持。鋬的根部表现兽首结构。',
      observationPrompt: '',
      story: '爵肚子旁边弯弯的小把手叫鋬，从夏朝开始就有啦！这件被做成半圆的，顶上还雕了小兽头，小手一握就能稳稳拿起酒杯，可以防止手被烫伤。',
      enabled: true,
    },
    {
      id: 'bird_pattern',
      childTitle: '器身上的凤鸟藏在哪里？',
      label: '垂冠凤鸟纹',
      terms: ['垂冠凤鸟纹', '腹部主纹', '流下颈纹饰', '云雷纹衬地'],
      hitNodes: ['hit_bird_pattern'],
      highlightNodes: [],
      partModel: null,
      detailImages: ['/assets/jue/masks/bird_pattern_mask.png'],
      positionHint: '凤鸟纹分布于腹部主纹带与流下颈部。',
      knowledge: '腹部主纹为垂冠凤鸟纹，流下颈部亦有对应纹饰，以云雷纹衬地。',
      observationPrompt: '',
      story: '爵身上的大鸟花纹叫垂冠凤鸟纹，是从商朝的鸟纹演变而来的。西周人最爱凤凰，给它画上长长下垂的羽毛帽子，像回头打招呼的小神鸟，代表吉祥和好运。',
      enabled: true,
    },
    {
      id: 'posts',
      childTitle: '器口旁的两根柱有什么细节？',
      label: '双柱与柱帽',
      terms: ['方形柱', '伞状圆帽', '三角纹', '云雷纹'],
      hitNodes: ['hit_post_left', 'hit_post_right'],
      highlightNodes: ['highlight_posts'],
      partModel: '/models/jue/parts/posts.glb',
      detailImages: [],
      positionHint: '两根柱立于口沿之上，柱顶为伞状圆帽。',
      knowledge: '口沿立柱及伞状柱帽是爵的重要识别特征，柱帽上有三角纹与云雷纹。',
      observationPrompt: '',
      story: '口边上立着的两个像小雨伞的圆帽子，叫柱帽。从商朝就有啦，西周时开始被做成圆圆的伞，摸起来会有点花纹，据说是配合其他根据方便把爵从热水中取出来防止烫到手的一种设计。',
      enabled: true,
    },
    {
      id: 'legs',
      childTitle: '器物由哪三条足支撑？',
      label: '三足与底部',
      terms: ['三棱刀状足', '锥足', '凸脊', '圜底'],
      hitNodes: ['hit_leg_front', 'hit_leg_left', 'hit_leg_right'],
      highlightNodes: ['highlight_legs'],
      partModel: '/models/jue/parts/legs.glb',
      detailImages: [],
      positionHint: '前足居中，两侧足外撇，三足围绕圜底分布。',
      knowledge: '三条三棱刀状足支撑器身，足部有凸脊，器底为圜底。',
      observationPrompt: '',
      story: '这三条腿最早是三角形的，后来慢慢变扁，像三把小刀片，到西周时，工匠给每条腿加了道小棱角，脚尖往外撇，这样能让爵站得更稳。这种形状的足是古人用当时的一种新技术——拼模具浇铜水的办法做出来的！',
      enabled: true,
    },
    {
      id: 'tail',
      childTitle: '与流相对的尖端在哪里？',
      label: '尾',
      terms: ['尾部', '尖尾', '蕉叶纹'],
      hitNodes: ['hit_tail'],
      highlightNodes: ['highlight_tail'],
      partModel: '/models/jue/parts/tail.glb',
      detailImages: [],
      positionHint: '尾位于流的相反方向，明显上扬。',
      knowledge: '尾部尖锐上扬，与流形成前后平衡的整体轮廓。',
      observationPrompt: '',
      story: '爵后面翘起来的像小鸟的尾巴，从夏商时就有了，和前面的“嘴巴”一起配合能够让杯子站得稳稳的。尾巴尖尖上翘，能够让爵好看又平衡。',
      enabled: true,
    },
    {
      id: 'inscription',
      childTitle: '鋬内藏着什么文字？',
      label: '鋬内腹壁铭文',
      terms: ['铭文'],
      hitNodes: ['hit_inscription'],
      highlightNodes: [],
      partModel: null,
      detailImages: ['/assets/jue/masks/inscription_mask.png'],
      positionHint: '铭文位于鋬内一侧的腹外壁。',
      knowledge: '',
      observationPrompt: '',
      story: '',
      // 扩展热点：不纳入第一版六个主热点
      enabled: false,
    },
  ],
};

// 主探索进度只统计前六个已启用主热点
export const MAIN_HOTSPOT_IDS = ['spout', 'handle', 'bird_pattern', 'posts', 'legs', 'tail'];

// hitNode 名称 → hotspot 定义的快速查找表
export const HIT_NODE_MAP = (() => {
  const map = {};
  for (const h of JUE_HOTSPOTS.hotspots) {
    if (!h.enabled) continue;
    for (const n of h.hitNodes) map[n] = h;
  }
  return map;
})();
