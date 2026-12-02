import { EventBus, GestureEvent } from '../input/event-bus.js';
import { createThrottledSave, loadContentDepth, loadHoumuwuStoryProgress, saveContentDepth, saveHoumuwuStoryProgress } from '../utils/progress-store.js';

const CHAPTERS = [
  { n: '01', title: '看见 · 重器', prompt: '张开手掌移动，或拖动鼠标，从不同方向观察后母戊鼎。' },
  { n: '02', title: '解密 · 三字铭文', prompt: '从铭文位置、现代释文和比较证据出发，理解名称为什么会发生变化。' },
  { n: '03', title: '铸造 · 重器流传', prompt: '从陶范、合铸与分铸的线索，走到这件重器在近现代被发现和保护的经历。' },
];

const CONNECTION_QUESTIONS = [
  {
    idiom: '三足鼎立', mark: '三',
    prompt: '这个成语里的“鼎”，让你想到怎样的局面？',
    choices: ['三方力量彼此对峙', '三个人一起做饭', '三只鼎排成一列'], correct: 0,
    fact: '鼎有三足或四足。“三足鼎立”借三足相互支撑的形态，比喻三方势力相互对峙。',
  },
  {
    idiom: '一言九鼎', mark: '九',
    prompt: '为什么一句话能和“九鼎”放在一起？',
    choices: ['说话声音特别大', '承诺分量极重', '需要九个人传话'], correct: 1,
    fact: '鼎曾与权力和礼制联系在一起。“一言九鼎”用极重的鼎比喻话语有分量、承诺可信。',
  },
  {
    idiom: '问鼎中原', mark: '问',
    prompt: '“问鼎”后来为什么与天下权力有关？',
    choices: ['询问铸鼎价格', '寻找失落炊具', '试探或争夺最高权力'], correct: 2,
    fact: '古代传说中九鼎象征王权，“问鼎”因而有试探、觊觎或争夺最高权力的含义。',
  },
];

const INSCRIPTION_SLIDES = [
  {
    src: '/assets/houmuwu/inscription/01-location.svg',
    title: '三个字藏在哪里',
    alt: '后母戊鼎铭文位置教学示意图',
    caption: '铭文位于鼎腹内壁。当前三维模型没有复原内部铭文，因此这里使用原创二维教学示意，不把现代文字伪装成原器铭文。',
    basicCaption: '铭文位于鼎腹内壁。当前三维模型没有内部铭文，所以这里用二维图帮助观察。',
  },
  {
    src: '/assets/houmuwu/inscription/02-three-characters.svg',
    title: '先看现代释文',
    alt: '后母戊三字现代释文教学图',
    caption: '“后母戊”是今天常见的释文写法。这一屏帮助辨认三个字，不是拓片、扫描图，也不是对原字形的复刻。',
    basicCaption: '今天常用“后母戊”三个字介绍这件鼎。这是帮助理解的现代释文。',
  },
  {
    src: '/assets/houmuwu/inscription/03-name-comparison.svg',
    title: '为什么有两个名称',
    alt: '司母戊鼎与后母戊鼎名称比较教学图',
    caption: '这件鼎曾长期称为“司母戊鼎”。中国国家博物馆现使用“后母戊鼎”；不同机构和研究者仍可能采用不同释读。',
    basicCaption: '它曾长期叫“司母戊鼎”，现在中国国家博物馆使用“后母戊鼎”这个名称。',
  },
  {
    src: '/assets/houmuwu/inscription/04-evidence.svg',
    title: '先看证据再判断',
    alt: '铭文释读证据比较教学图',
    caption: '释读需要综合器物铭文、字形结构、同时期材料和器物身份。后母辛铭文器物提供了重要的比较材料，但展示争议时仍应区分证据与解释。',
    basicCaption: '研究古文字要比较字形和同时期器物。新的证据会帮助人们重新理解历史。',
  },
];

const CRAFT_SLIDES = [
  { title: '陶范如何变成青铜器' },
  { title: '一次铸成与再次浇铸' },
  { title: '为什么柱足内部是空的' },
  { title: '从地下重见天日' },
];

const RELATED_ARTIFACTS = [
  { mark: '辛', title: '“后母辛”青铜觥', relation: '从“后母”铭文继续追问身份与纪念', href: 'https://www.chnmuseum.cn/zp/zpml/kgfjp/202107/t20210728_250875.shtml' },
  { mark: '鸮', title: '“妇好”青铜鸮尊', relation: '比较商代礼器的动物造型与分铸工艺', href: 'https://www.chnmuseum.cn/zp/zpml/kgfjp/202107/t20210728_250872.shtml' },
  { mark: '羊', title: '四羊青铜方尊', relation: '观察云雷纹、扉棱与立体装饰的结合', href: 'https://www.chnmuseum.cn/zp/zpml/kgfjp/202108/t20210806_250991.shtml' },
];

export class HoumuwuStory {
  constructor(doc, { explore }) {
    this.doc = doc;
    this.explore = explore;
    this.viewer = null;
    this.config = null;
    this.active = false;
    this.connectionIndex = 0;
    this.connectionAnswers = [];
    this.connectionCompleted = false;
    this._connectionAdvanceTimer = null;
    this.chapter = 0;
    this.rotation = 0;
    this.inscriptionIndex = 0;
    this.inscriptionViewed = new Set();
    this.craftIndex = 0;
    this.craftViewed = new Set();
    this.summary = false;
    this.completed = false;
    this.contentDepth = loadContentDepth();
    this._storyWriter = createThrottledSave((progress) => saveHoumuwuStoryProgress(progress));
    this._grabDom();
    this._bind();
    globalThis.addEventListener?.('pagehide', () => this._storyWriter.flush());
  }

  _grabDom() {
    const $ = (s) => this.doc.querySelector(s);
    this.el = { start: $('#museStart'), panel: $('#musePanel'), close: $('#museClose'), steps: [...this.doc.querySelectorAll('.muse-step')], depth: $('#museDepth'), depthButtons: [...this.doc.querySelectorAll('[data-depth]')], overall: $('#museOverall'), overallText: $('#museOverallText'), overallTrack: [...this.doc.querySelectorAll('#museOverallTrack i')], reset: $('#museReset'), kicker: $('#museKicker'), title: $('#museTitle'), prompt: $('#musePrompt'), body: $('#museBody'), progress: $('#museProgressFill'), prev: $('#musePrev'), next: $('#museNext') };
  }

  _bind() {
    this.el.start?.addEventListener('click', () => this.start());
    this.el.close?.addEventListener('click', () => this.stop());
    this.el.reset?.addEventListener('click', () => this._confirmReset());
    this.el.depthButtons.forEach((button) => button.addEventListener('click', () => this.setContentDepth(button.dataset.depth)));
    this.el.prev?.addEventListener('click', () => {
      if (!this.active) return;
      if (!this.connectionCompleted) {
        if (this.connectionIndex > 0) {
          this.connectionIndex--;
          this._saveProgress();
          this._render();
        }
        return;
      }
      if (this.summary) {
        this.summary = false;
        this._render();
        return;
      }
      if (this.chapter === 2 && this.craftIndex > 0) {
        this.craftIndex--;
        this._saveProgress();
        this._render();
        return;
      }
      if (this.chapter === 1 && this.inscriptionIndex > 0) {
        this.inscriptionIndex--;
        this._saveProgress();
        this._render();
        return;
      }
      this.go(this.chapter - 1);
    });
    this.el.next?.addEventListener('click', () => {
      if (!this.active) return;
      if (this.summary) {
        this.stop();
        return;
      }
      if (!this.connectionCompleted) {
        const question = CONNECTION_QUESTIONS[this.connectionIndex];
        if (this.connectionAnswers[this.connectionIndex] !== question.correct) return;
        this._advanceConnection();
        return;
      }
      if (this.chapter < 1) {
        this.go(this.chapter + 1);
      } else if (this.chapter === 1) {
        if (this.inscriptionIndex < INSCRIPTION_SLIDES.length - 1) {
          this.inscriptionIndex++;
          this.inscriptionViewed.add(this.inscriptionIndex);
          this._saveProgress();
          this._render();
        } else {
          this.go(2);
        }
      } else {
        if (this.craftIndex < CRAFT_SLIDES.length - 1) {
          this.craftIndex++;
          this.craftViewed.add(this.craftIndex);
          this._saveProgress();
          this._render();
        } else {
          this.summary = true;
          this._saveProgress(true);
          this._render();
        }
      }
    });
    [GestureEvent.HAND_MOVE, GestureEvent.TWO_HAND_ROTATE, GestureEvent.MODEL_ROTATE]
      .forEach((type) => EventBus.on(type, (event) => this._onMotion(type, event.payload)));
    EventBus.on(GestureEvent.GAME_GESTURE, (event) => {
      if (!this.active || this.connectionCompleted || this.summary) return;
      const choice = { one_finger: 0, two_fingers: 1, three_fingers: 2 }[event.payload?.gestureId];
      if (choice !== undefined) this._selectConnectionAnswer(choice, { gesture: true });
    });
    this.explore.onProgress = () => this._renderOverall();
  }

  setViewer(viewer, config) {
    this.viewer = viewer;
    this.config = config;
    this.contentDepth = loadContentDepth();
    this.explore.setContentDepth(this.contentDepth);
    this._renderDepthButtons();
    if (this.el.depth) this.el.depth.hidden = false;
    if (this.el.overall) this.el.overall.hidden = false;
    if (this.el.start) {
      const saved = loadHoumuwuStoryProgress();
      this.el.start.hidden = false;
      this.el.start.textContent = saved.completed ? '查看完成总结' : this._hasSavedProgress(saved) ? '继续深度探索' : '开始深度探索';
    }
    this._renderOverall();
  }

  clearViewer() {
    if (this.active) this.stop({ resumeExplore: false });
    this.viewer = null;
    this.config = null;
    if (this.el.depth) this.el.depth.hidden = true;
    if (this.el.overall) this.el.overall.hidden = true;
    if (this.el.start) this.el.start.hidden = true;
  }

  start() {
    if (!this.viewer || !this.config) return;
    const saved = loadHoumuwuStoryProgress();
    this.contentDepth = loadContentDepth();
    this.active = true;
    this.connectionIndex = saved.connectionIndex;
    this.connectionAnswers = [...saved.connectionAnswers];
    this.connectionCompleted = saved.connectionCompleted;
    this.summary = saved.completed;
    this.completed = saved.completed;
    this.chapter = saved.completed ? 2 : Math.min(saved.chapter, 2);
    this.rotation = saved.rotation;
    this.inscriptionIndex = saved.inscriptionIndex;
    this.inscriptionViewed = new Set(saved.inscriptionViewed.length ? saved.inscriptionViewed : [0]);
    this.craftIndex = saved.completed ? CRAFT_SLIDES.length - 1 : saved.craftIndex;
    this.craftViewed = new Set(saved.craftViewed.length ? saved.craftViewed : [0]);
    this.doc.body.classList.add('muse-active');
    this.explore.suspend();
    this.el.panel.hidden = false;
    this._render();
  }

  stop({ resumeExplore = true } = {}) {
    if (!this.active) return;
    clearTimeout(this._connectionAdvanceTimer);
    this._connectionAdvanceTimer = null;
    this.active = false;
    this.doc.body.classList.remove('muse-active');
    this.el.panel.hidden = true;
    this._saveProgress();
    this._storyWriter.flush();
    if (resumeExplore) this.explore.resume();
    if (this.el.start) {
      const saved = loadHoumuwuStoryProgress();
      this.el.start.textContent = saved.completed ? '查看完成总结' : this._hasSavedProgress(saved) ? '继续深度探索' : '开始深度探索';
    }
  }

  go(index) {
    if (!this.active || index < 0 || index >= CHAPTERS.length) return;
    this.chapter = index;
    if (index === 1) {
      this.inscriptionViewed.add(this.inscriptionIndex);
      INSCRIPTION_SLIDES.forEach(({ src }) => { const image = new Image(); image.src = src; });
    }
    if (index === 2) this.craftViewed.add(this.craftIndex);
    this._render();
    this._saveProgress();
  }

  allowsModelMotion() { return this.active && this.connectionCompleted && !this.summary; }

  setContentDepth(depth) {
    this.contentDepth = saveContentDepth(depth);
    this.explore.setContentDepth(this.contentDepth);
    this._renderDepthButtons();
    if (this.active) this._render();
  }

  _onMotion(type, payload) {
    if (!this.active || this.chapter !== 0) return;
    const delta = type === GestureEvent.HAND_MOVE
      ? Math.abs(payload.dx || 0) + Math.abs(payload.dy || 0)
      : Math.abs(payload.delta || payload.dy || 0);
    this.rotation = Math.min(1, this.rotation + delta * 0.45);
    this._saveProgress();
    this._updateProgress();
    if (this.rotation >= 0.7) this.el.next.disabled = false;
  }

  _render() {
    if (this.summary) {
      this._renderSummary();
      this._renderOverall();
      return;
    }
    if (!this.connectionCompleted) {
      this._renderConnection();
      this._renderOverall();
      return;
    }
    const chapter = CHAPTERS[this.chapter];
    this._renderDepthButtons();
    this.el.steps.forEach((step, index) => {
      step.hidden = index >= CHAPTERS.length;
      step.textContent = ['看见', '解密', '铸造'][index] || '';
      step.classList.toggle('is-active', index === this.chapter);
    });
    this.el.kicker.textContent = `后母戊鼎 · ${chapter.n}`;
    this.el.title.textContent = chapter.title;
    this.el.prompt.textContent = chapter.prompt;
    this.el.prev.disabled = this.chapter === 0;
    this.el.next.textContent = this.chapter === 2
      ? (this.craftIndex === CRAFT_SLIDES.length - 1 ? '完成探索' : '下一屏')
      : this.chapter === 1
        ? (this.inscriptionIndex === INSCRIPTION_SLIDES.length - 1 ? '进入第三章' : '下一屏')
        : '下一章';
    if (this.chapter === 0) {
      const detail = this.contentDepth === 'research'
        ? '器身与四足整体铸造，完成它需要超过一吨金属原料。先从不同方向观察器形。'
        : '它高133厘米、重832.84千克。先从不同方向看看这件巨大的方鼎。';
      this.el.body.innerHTML = `<div class="muse-discovery"><b>133 厘米 · 832.84 千克</b><span>${detail}</span></div><div class="muse-mini-task"><b>观察任务</b><span>旋转模型约半圈，建立对这件方鼎整体轮廓的认识。</span></div>`;
      this.el.next.disabled = this.rotation < 0.7;
    } else if (this.chapter === 1) {
      this._renderInscription();
    } else {
      this._renderCraft();
    }
    this._updateProgress();
    this._renderOverall();
  }

  _renderConnection() {
    const question = CONNECTION_QUESTIONS[this.connectionIndex];
    const selected = this.connectionAnswers[this.connectionIndex];
    this._renderDepthButtons();
    this.el.steps.forEach((step) => {
      step.hidden = false;
      step.classList.remove('is-active');
      const index = this.el.steps.indexOf(step);
      step.hidden = index >= CHAPTERS.length;
      step.textContent = ['看见', '解密', '铸造'][index] || '';
    });
    this.el.kicker.textContent = `进入探索 · ${this.connectionIndex + 1} / ${CONNECTION_QUESTIONS.length}`;
    this.el.title.textContent = question.idiom;
    this.el.prompt.textContent = question.prompt;
    this.el.body.innerHTML = `<article class="muse-connection">
      <div class="mkc-mark" aria-hidden="true">${question.mark}</div>
      <div class="mkc-choices">${question.choices.map((choice, index) => `<button type="button" data-connection-choice="${index}" class="${selected === index ? (index === question.correct ? 'is-correct' : 'is-wrong') : ''}" aria-pressed="${selected === index}"><i>${index + 1}</i>${choice}</button>`).join('')}</div>
      ${selected === undefined ? '<small>点击选项，或伸出 1 / 2 / 3 根手指作答</small>' : `<p class="mkc-feedback ${selected === question.correct ? 'is-correct' : 'is-wrong'}"><b>${selected === question.correct ? '回答正确' : '回答错误，请再选一次'}</b><span>${selected === question.correct ? question.fact : `正确答案是“${question.choices[question.correct]}”。${question.fact}`}</span></p>`}
    </article>`;
    this.doc.querySelectorAll('[data-connection-choice]').forEach((button) => button.addEventListener('click', () => {
      this._selectConnectionAnswer(Number(button.dataset.connectionChoice));
    }));
    this.el.prev.disabled = this.connectionIndex === 0;
    this.el.next.disabled = selected !== question.correct;
    this.el.next.textContent = this.connectionIndex === CONNECTION_QUESTIONS.length - 1 ? '走近后母戊鼎' : '下一个成语';
    this.el.progress.style.width = `${((this.connectionIndex + (selected === question.correct ? 1 : 0)) / CONNECTION_QUESTIONS.length) * 100}%`;
  }

  _selectConnectionAnswer(index, { gesture = false } = {}) {
    if (!Number.isInteger(index) || index < 0 || index > 2) return;
    clearTimeout(this._connectionAdvanceTimer);
    this._connectionAdvanceTimer = null;
    this.connectionAnswers[this.connectionIndex] = index;
    this._saveProgress();
    this._render();
    if (gesture && index === CONNECTION_QUESTIONS[this.connectionIndex].correct) {
      const answeredIndex = this.connectionIndex;
      this._connectionAdvanceTimer = setTimeout(() => {
        if (!this.active || this.connectionCompleted || this.connectionIndex !== answeredIndex) return;
        this._advanceConnection();
      }, 900);
    }
  }

  _advanceConnection() {
    clearTimeout(this._connectionAdvanceTimer);
    this._connectionAdvanceTimer = null;
    if (this.connectionIndex < CONNECTION_QUESTIONS.length - 1) {
      this.connectionIndex++;
    } else {
      this.connectionCompleted = true;
    }
    this._saveProgress();
    this._render();
  }

  _renderInscription() {
    if (!this.active || this.chapter !== 1) return;
    const slide = INSCRIPTION_SLIDES[this.inscriptionIndex];
    this.el.body.innerHTML = `
      <article class="muse-inscription">
        <div class="mi-frame"><img src="${slide.src}" alt="${slide.alt}" /></div>
        <div class="mi-meta"><b>${this.inscriptionIndex + 1} / ${INSCRIPTION_SLIDES.length}　${slide.title}</b><span>${this.contentDepth === 'research' ? slide.caption : slide.basicCaption}</span></div>
        <div class="mi-dots" aria-label="铭文解密进度">
          ${INSCRIPTION_SLIDES.map((item, index) => `<button type="button" data-inscription-slide="${index}" class="${index === this.inscriptionIndex ? 'is-active' : ''}" aria-label="查看${item.title}">${index + 1}</button>`).join('')}
        </div>
        <small>原创教学示意 · 不是拓片、原器扫描或三维模型内部截图</small>
      </article>`;
    this.doc.querySelectorAll('[data-inscription-slide]').forEach((button) => {
      button.addEventListener('click', () => {
        this.inscriptionIndex = Number(button.dataset.inscriptionSlide);
        this.inscriptionViewed.add(this.inscriptionIndex);
        this._saveProgress();
        this._render();
      });
    });
    this.el.next.disabled = false;
    this._updateProgress(this.inscriptionViewed.size / INSCRIPTION_SLIDES.length);
  }

  _renderCraft() {
    if (!this.active || this.chapter !== 2) return;
    const header = `<div class="mc-head"><b>${this.craftIndex + 1} / ${CRAFT_SLIDES.length}</b><span>${CRAFT_SLIDES[this.craftIndex].title}</span></div>`;
    let content = '';
    if (this.craftIndex === 0) {
      content = `<div class="mc-cast-flow">
        <span><i>1</i><b>塑模</b><small>先形成器物的基本形体</small></span>
        <span><i>2</i><b>制范</b><small>用陶土取得外范与内芯</small></span>
        <span><i>3</i><b>合范</b><small>拼合后留下容纳金属液的空隙</small></span>
        <span><i>4</i><b>浇铸</b><small>注入金属液，冷却后去除陶范</small></span>
      </div><p class="mc-note">${this.contentDepth === 'research' ? '商周青铜器多使用陶范法。国博教育资料介绍，经推算铸造这件大鼎需要20余块外范；这一数字属于研究推算。' : '陶范像一套可以拼合的陶土模具。金属液冷却后去掉陶范，青铜器的形状就留下来了。'}</p>`;
    } else if (this.craftIndex === 1) {
      content = `<div class="mc-assembly">
        <div><span class="mc-shape body"></span><b>器身与四足</b><small>整体浇铸成形</small></div>
        <em>＋</em>
        <div><span class="mc-shape ears"></span><b>两只鼎耳</b><small>器身完成后再装范浇铸</small></div>
      </div><p class="mc-note">${this.contentDepth === 'research' ? '器身与四足一次浇铸，双耳则在器身完成后再次装范浇铸。模型的三组材质恰好便于分别观察这些结构。' : '大鼎不是所有部分一步完成：器身和四足一起铸成，两只鼎耳后来再浇铸连接。'}</p>`;
    } else if (this.craftIndex === 2) {
      content = `<div class="mc-hollow">
        <div class="mc-leg-cut"><span></span></div>
        <div><b>柱足剖面示意</b><p>${this.contentDepth === 'research' ? '四足内部为空心。国博教育资料解释：较厚的实心柱足会比器壁冷却更慢，空心结构有助于减小冷却差异及连接处受力风险。' : '四根粗壮的鼎足里面并不是实心的。空心结构能让厚足与较薄器壁的冷却差异变小。'}</p><small>示意图用于解释结构，并非对原器进行的断面扫描。</small></div>
      </div>`;
    } else {
      content = `<ol class="mc-timeline">
        <li><b>1939</b><span>大鼎在河南安阳一带出土，正值抗日战争时期。</span></li>
        <li><b>保护</b><span>当地民众为躲避战乱和搜寻，将大鼎重新掩埋保护。</span></li>
        <li><b>1946</b><span>抗战胜利后，大鼎再次出土并重见天日。</span></li>
        <li><b>今天</b><span>现藏中国国家博物馆，成为认识商代青铜文明的重要实物。</span></li>
      </ol>${this.contentDepth === 'research' ? '<p class="muse-research-note">公开资料对具体发现地点的表述有“小屯”和“武官村”等差异；本体验采用较稳妥的“河南安阳一带”，把可确认事实与叙事细节分开。</p>' : ''}<div class="mc-finish"><b>三章探索完成</b><span>你已经从整体观察、铭文和铸造证据三条路径认识了后母戊鼎。</span></div>`;
    }
    this.el.body.innerHTML = `<article class="muse-craft">${header}${content}<div class="mi-dots">${CRAFT_SLIDES.map((slide, index) => `<button type="button" data-craft-slide="${index}" class="${index === this.craftIndex ? 'is-active' : ''}" aria-label="查看${slide.title}">${index + 1}</button>`).join('')}</div><a class="mc-source" href="https://m.chnmuseum.cn/Portals/0/web/zt/100n/guobao_content-4.html?id=26" target="_blank" rel="noreferrer">内容依据：中国国家博物馆公开教育资料</a></article>`;
    this.doc.querySelectorAll('[data-craft-slide]').forEach((button) => button.addEventListener('click', () => {
      this.craftIndex = Number(button.dataset.craftSlide);
      this.craftViewed.add(this.craftIndex);
      this._saveProgress();
      this._render();
    }));
    this.el.next.disabled = false;
    this._updateProgress(this.craftViewed.size / CRAFT_SLIDES.length);
  }

  _updateProgress(forced = null) {
    const value = forced ?? (this.chapter === 0 ? this.rotation : this.chapter === 1 ? this.inscriptionViewed.size / INSCRIPTION_SLIDES.length : this.chapter === 2 ? this.craftViewed.size / CRAFT_SLIDES.length : 0);
    this.el.progress.style.width = `${Math.min(1, value) * 100}%`;
  }

  _renderDepthButtons() {
    this.el.depthButtons.forEach((button) => {
      const active = button.dataset.depth === this.contentDepth;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  _chapterProgress() {
    return [
      Math.min(1, this.rotation / 0.7),
      this.chapter < 1 ? 0 : Math.min(1, this.inscriptionViewed.size / INSCRIPTION_SLIDES.length),
      this.chapter < 2 ? 0 : Math.min(1, this.craftViewed.size / CRAFT_SLIDES.length),
    ];
  }

  _renderOverall() {
    if (!this.el.overallText) return;
    const values = this.summary ? [1, 1, 1] : this._chapterProgress();
    const percent = Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 100);
    const chapters = values.filter((value) => value >= 1).length;
    this.el.overallText.textContent = `${percent}% · ${chapters}/3章`;
    this.el.overallTrack[0]?.parentElement?.style.setProperty('--chapter-count', values.length);
    this.el.overallTrack.forEach((segment, index) => {
      segment.hidden = index >= values.length;
      segment.style.setProperty('--chapter-progress', `${(values[index] || 0) * 100}%`);
    });
  }

  _renderSummary() {
    const discovery = this.explore.progressSummary();
    const names = discovery.discovered.map((id) => this.config.hotspots.find((hotspot) => hotspot.id === id)?.label || id);
    this.el.steps.forEach((step, index) => {
      step.hidden = index >= CHAPTERS.length;
      step.textContent = ['看见', '解密', '铸造'][index] || '';
      step.classList.toggle('is-active', index < CHAPTERS.length);
    });
    this.el.kicker.textContent = '后母戊鼎 · 三章完成';
    this.el.title.textContent = '探索总结';
    this.el.prompt.textContent = '你已经通过整体观察、铭文解密与铸造流传认识了这件商代重器。';
    this.el.body.innerHTML = `<article class="muse-complete-summary">
      <span class="mcs-badge">探索完成</span>
      <h3 class="mcs-title">一件重器，三条认识路径</h3>
      <div class="mcs-stats"><span><b>3 / 3</b><small>章节完成</small></span><span><b>${discovery.count} / ${discovery.total}</b><small>自由探索发现</small></span><span><b>${this.contentDepth === 'research' ? '研究' : '基础'}</b><small>内容深度</small></span></div>
      <ul class="mcs-map"><li><b>文化连接</b>：从三足鼎立、一言九鼎与问鼎中原认识“鼎”的文化意象</li><li><b>整体观察</b>：认识方鼎的尺度、轮廓与庄重器形</li><li><b>铭文解密</b>：区分现代释文、原器证据与学术解释</li><li><b>铸造流传</b>：理解陶范工艺、分铸线索与保护历程</li>${names.length ? `<li><b>自由探索</b>：你还在主展台发现了${names.join('、')}</li>` : ''}</ul>
      <section class="mcs-related"><b>沿着线索继续看</b><div>${RELATED_ARTIFACTS.map((item) => `<a href="${item.href}" target="_blank" rel="noreferrer"><i>${item.mark}</i><span><strong>${item.title}</strong><small>${item.relation}</small></span><em>↗</em></a>`).join('')}</div></section>
      <button type="button" class="mcs-restart" id="museRestart">再次探索 · 清空本轮记录</button>
    </article>`;
    this.doc.querySelector('#museRestart')?.addEventListener('click', () => this._confirmReset());
    this.el.prev.disabled = false;
    this.el.next.disabled = false;
    this.el.next.textContent = '退出探索';
    this.el.progress.style.width = '100%';
  }

  _confirmReset() {
    if (!globalThis.confirm?.('确定重置后母戊鼎的三章与六个热点进度吗？内容深度设置会保留。')) return;
    this.explore.resetProgress();
    clearTimeout(this._connectionAdvanceTimer);
    this._connectionAdvanceTimer = null;
    this.connectionIndex = 0;
    this.connectionAnswers = [];
    this.connectionCompleted = false;
    this.chapter = 0;
    this.rotation = 0;
    this.inscriptionIndex = 0;
    this.inscriptionViewed = new Set([0]);
    this.craftIndex = 0;
    this.craftViewed = new Set([0]);
    this.summary = false;
    this._saveProgress(false);
    this._storyWriter.flush();
    if (this.active) this._render();
    if (this.el.start) this.el.start.textContent = '开始深度探索';
  }

  _hasSavedProgress(saved) {
    return saved.connectionAnswers.length > 0 || saved.connectionCompleted || saved.chapter > 0
      || saved.rotation > 0 || saved.inscriptionViewed.length > 1 || saved.craftViewed.length > 1;
  }

  _saveProgress(completed = null) {
    if (completed !== null) this.completed = completed;
    this._storyWriter.schedule({
      flowVersion: 2,
      connectionIndex: this.connectionIndex,
      connectionAnswers: [...this.connectionAnswers],
      connectionCompleted: this.connectionCompleted,
      chapter: this.chapter,
      rotation: this.rotation,
      inscriptionIndex: this.inscriptionIndex,
      inscriptionViewed: [...this.inscriptionViewed],
      craftIndex: this.craftIndex,
      craftViewed: [...this.craftViewed],
      completed: this.completed,
    });
  }
}
