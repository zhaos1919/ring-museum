const CONTENT = {
  ears: {
    childTitle: '口沿上方的两只立耳有什么作用？', label: '鼎耳',
    terms: ['厚立耳', '分铸', '鱼纹'],
    positionHint: '两只鼎耳立于口沿上方，当前热点从正面和背面均可发现。',
    knowledge: '鼎耳用于搬运和系挂。国家博物馆资料说明，器身与四足整体铸造，鼎耳则在器身完成后再次装范浇铸。',
    story: '如此巨大的鼎耳并不是和鼎身一步完成的。工匠需要再次装范、浇入铜液，才能让双耳与器身牢固连接。',
    basicKnowledge: '鼎耳用于搬运和系挂，像器物上方的一对坚固把手。',
    basicStory: '这对厚厚的鼎耳帮助人们搬运和系挂大鼎，也是方鼎醒目的外形特征。',
    partModel: '/models/houmuwu/parts/ears.glb',
  },
  double_tiger: {
    childTitle: '转到鼎耳外侧，那里藏着什么图像？', label: '双虎食人首纹',
    terms: ['鼎耳外侧', '双虎', '人首'],
    positionHint: '位于两只鼎耳的外侧，需要把模型转向左侧或右侧观察。',
    knowledge: '鼎耳外侧表现两虎相对、口间有人首的纹饰。它的确切含义不宜用单一故事概括。',
    story: '我们能够确认图像的位置和构成，但无法仅凭今天的想象断定三千多年前的人如何解释它。',
    basicKnowledge: '鼎耳外侧有两虎相对、口间出现人首的图案。',
    basicStory: '先转到鼎耳侧面，再寻找两只相对的虎。它的含义至今没有唯一答案。',
    partModel: '/models/houmuwu/parts/double-tiger.glb',
  },
  taotie: {
    childTitle: '鼎腹周缘最醒目的兽面在哪里？', label: '鼎身饕餮纹',
    terms: ['兽面纹', '饕餮纹', '主体纹饰'],
    positionHint: '分布于鼎腹四面的周缘纹饰带，正面和背面均可发现。',
    knowledge: '鼎腹周缘饰有兽面纹，过去常统称为饕餮纹。对称结构和凸起轮廓强化了礼器庄严的视觉感受。',
    story: '先找双目，再沿中轴向两侧观察。许多商代兽面纹都通过左右对称组织成完整形象。',
    basicKnowledge: '鼎腹上的兽面纹左右对称，双目和中轴最容易辨认。',
    basicStory: '先找到两只眼睛，再向左右观察，就能看见完整的对称兽面。',
    partModel: '/models/houmuwu/parts/taotie.glb',
  },
  yunlei: {
    childTitle: '主体纹饰周围的细密回旋线是什么？', label: '云雷纹',
    terms: ['云雷纹', '地纹', '回旋线'],
    positionHint: '位于兽面纹周围较细密的纹饰区域，是主体纹饰的背景。',
    knowledge: '连续回旋的细线构成云雷纹地，使凸起的主体兽面纹更加醒目。',
    story: '把视线从兽面移到它周围，你会发现背景并不空白，而是被细密线条铺满。',
    basicKnowledge: '云雷纹是连续回旋的细线，常铺在主体纹饰周围。',
    basicStory: '把视线移到兽面周围，就能找到像云朵和回旋线一样的细密纹样。',
    partModel: '/models/houmuwu/parts/yunlei.glb',
  },
  flanges: {
    childTitle: '鼎身转折处为什么有凸起的棱？', label: '扉棱',
    terms: ['扉棱', '中轴', '转角'],
    positionHint: '鼎腹四角以及纹饰带中部均有凸起，从正面、背面和侧面都可观察。',
    knowledge: '扉棱强化器物转折和纹饰中轴，让方鼎的轮廓更鲜明。',
    story: '转动模型时，扉棱会最先捕捉到光线。它让平面之间的界限变得清楚。',
    basicKnowledge: '扉棱是鼎身上凸起的棱，让转角和中轴更清楚。',
    basicStory: '慢慢转动模型，最先被光照亮的凸棱就是扉棱。',
    partModel: '/models/houmuwu/parts/flanges.glb',
  },
  legs: {
    childTitle: '四根柱足如何支撑八百多千克的鼎？', label: '鼎足',
    terms: ['四柱足', '兽面纹', '弦纹', '空心足'],
    positionHint: '四根柱足位于鼎身下方，热点集中在足部上段的纹饰区域。',
    knowledge: '柱足上部饰兽面纹，下部饰弦纹。国博科普资料还指出四足内部为空心，有助于控制冷却差异。',
    story: '这些鼎足既承担重量，也保存着铸造技术的线索。空心结构将在后续工艺章节继续解释。',
    basicKnowledge: '四根柱足支撑鼎身，上部有兽面纹，下部有一道道弦纹。',
    basicStory: '鼎足不只是支撑重量的柱子，表面纹饰和内部结构也藏着铸造线索。',
    partModel: '/models/houmuwu/parts/legs.glb',
  },
};

export async function loadHoumuwuHotspots() {
  const raw = await fetch('/houmuwu_hotspots.json').then((r) => {
    if (!r.ok) throw new Error(`后母戊鼎热点配置加载失败：${r.status}`);
    return r.json();
  });
  return {
    ...raw,
    title: '后母戊鼎',
    referenceImage: '/assets/houmuwu/houmuwu-structure.svg',
    completionCount: 4,
    hotspots: raw.hotspots.map((hotspot) => {
      const content = CONTENT[hotspot.id];
      return ({
      ...hotspot,
      ...content,
      enabled: true,
      hitNodes: hotspot.targets.map((_, index) => `hit_${hotspot.id}_${index}`),
      highlightNodes: [],
      detailImages: [],
      partModel: content?.partModel || null,
      knowledgeByDepth: { basic: content.basicKnowledge, research: content.knowledge },
      storyByDepth: { basic: content.basicStory, research: content.story },
    }); }),
  };
}
