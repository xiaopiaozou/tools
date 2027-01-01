/* Netflav.com page data; page markup is Next.js, real data lives in __NEXT_DATA__.
   Work ids in URLs are 10-char tokens, not the 24-char _id in JSON; cards are
   therefore parsed from the DOM. Covers: JSON cover table across all sections,
   falling back to the dmm URL derived from the work code. */
Park.register({
  i18n: {
    en: {"JAV 视频，支持热门列表、搜索与 HLS 播放": "JAV videos with popular feeds, search and HLS playback"},
    ja: {"JAV 视频，支持热门列表、搜索与 HLS 播放": "JAV 動画、人気リスト・検索・HLS 再生に対応"},
    ko: {"JAV 视频，支持热门列表、搜索与 HLS 播放": "JAV 동영상, 인기 목록, 검색 및 HLS 재생 지원"},
  },
  key: 'netflav', name: 'Netflav', version: '0.0.5', minAppVersion: '0.13.6', type: 'video', category: 'jav',
  thumbnails: true,
  color: '#E91E63', description: 'JAV 视频，支持热门列表、搜索与 HLS 播放',
  homepage: 'https://netflav.com', domains: ['netflav.com'], language: 'zh-Hant',
  network: {mode: 'browser', origin: 'https://netflav.com', vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://netflav.com'},
  imageHeaders: {Referer: 'https://netflav.com/'},
  linkPatterns: ['netflav\\.com/video\\?id=([A-Za-z0-9]{6,32})'],
  idPattern: '^[A-Za-z0-9]{6,32}$', idExample: 'yqTpfrgRkA',
  feeds: [{key: 'trending', label: '熱門'}, {key: 'censored', label: '有碼'},
    {key: 'uncensored', label: '無碼'}, {key: 'chinese', label: '中文字幕'}],
  defaultFeed: 'trending',
  searchHint: '搜索番号或作品名',
  BASE: 'https://netflav.com',
  identity(code) {
    const value = String(code || '').trim();
    return {workCode: /^[A-Za-z]{2,12}-\d{2,8}[A-Za-z]?$/.test(value) ? value.toUpperCase() : '', editions: []};
  },
  validId(id) {
    const value = String(id);
    if (!/^[A-Za-z0-9]{6,32}$/.test(value)) throw Park.error('NOT_FOUND', '影片編號無效');
    return value;
  },
  async getPage(path, params = {}) {
    const response = await this.http.get(this.BASE + path, {params, document: true});
    if (!response.ok) throw Park.error('HTTP', 'Netflav HTTP {value0}', {params: {value0: response.status}, status: response.status});
    const doc = Park.html.parse(response.body);
    const script = doc.querySelector('script#__NEXT_DATA__');
    let state = null;
    try { state = JSON.parse(script.textContent).props.initialState; } catch (_) { state = null; }
    if (!state) throw Park.error('PARSE', '頁面數據解析失敗');
    return {doc, state};
  },
  codeOf(text) {
    const match = /[A-Za-z]{2,12}-\d{2,8}[A-Za-z]?/.exec(String(text || ''));
    return match ? match[0].toUpperCase() : '';
  },
  dmmCover(code) {
    const match = /^([A-Za-z]{2,12})-(\d{2,8})$/.exec(String(code || ''));
    if (!match) return '';
    const maker = match[1].toLowerCase();
    const num = String(Number(match[2])).padStart(5, '0');
    return 'https://pics.dmm.co.jp/digital/video/' + maker + num + '/' + maker + num + 'pl.jpg';
  },
  cards(doc, state, key) {
    const coverByCode = new Map();
    const addDocs = (list) => {
      for (const entry of list || []) {
        const code = this.codeOf(entry.code || entry.title_zh || entry.title_en || entry.title);
        const cover = String(entry.preview_hp || entry.preview || '').trim();
        if (code && /^https:\/\//.test(cover) && !coverByCode.has(code)) coverByCode.set(code, cover);
      }
    };
    for (const name of ['trending', 'censored', 'uncensored', 'chinese', 'search']) {
      const section = (state || {})[name];
      if (section && Array.isArray(section.docs)) addDocs(section.docs);
    }
    const items = [];
    for (const cell of doc.querySelectorAll('.grid_0_cell')) {
      const anchor = cell.querySelector('a[href*="/video?id="]');
      const match = anchor && /\/video\?id=([A-Za-z0-9]{6,32})/.exec(anchor.getAttribute('href') || '');
      const title = Park.html.text(cell.querySelector('.grid_0_title')).replace(/\s+/g, ' ').trim();
      if (!match || !title || items.some(i => i.id === match[1])) continue;
      const img = cell.querySelector('img[src], img[data-src]');
      const domCover = img && (img.getAttribute('data-src') || img.getAttribute('src'));
      const code = this.codeOf(title);
      const cover = /^https:\/\//.test(domCover || '') ? domCover
        : (coverByCode.get(code) || this.dmmCover(code));
      items.push({id: match[1], title, cover, coverAspect: 16 / 9, duration: '', workCode: code, editions: []});
    }
    return items;
  },
  async feed(key, req) {
    const {doc, state} = await this.getPage('/', {});
    const items = this.cards(doc, state, key);
    if (!items.length) throw Park.error('PARSE', '列表解析失敗');
    return {items, page: 1, totalPages: 1, hasNext: false};
  },
  async search(req) {
    const keyword = String(req.keyword || '').trim();
    if (!keyword) return {items: [], page: 1, totalPages: 1, hasNext: false};
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    const {doc, state} = await this.getPage('/search', {q: keyword, page});
    const section = state.search || {};
    const pages = Math.max(1, Number(section.pages) || 1);
    const items = this.cards(doc, state, 'search');
    return {items, page, totalPages: pages, hasNext: page < pages};
  },
  async detail(id) {
    id = this.validId(id);
    const {state} = await this.getPage('/video', {id});
    const data = state.video && state.video.data;
    if (!data || !data._id) throw Park.error('NOT_FOUND', '影片不存在');
    const title = String(data.title_zh || data.title_en || data.title || '').trim();
    const cover = String(data.preview_hp || data.preview || '').trim();
    const names = [];
    for (const raw of data.actors || []) {
      const name = String(raw).replace(/^(jp|zh|en):/, '').trim();
      if (name && !names.includes(name)) names.push(name);
    }
    const tags = [];
    const seen = new Set();
    for (const raw of data.tags || []) {
      const name = String(raw).replace(/^(jp|zh|en):/, '').trim();
      if (name && !seen.has(name)) { seen.add(name); tags.push({name, keyword: '', filters: {}}); }
    }
    return {id, title, cover: /^https:\/\//.test(cover) ? cover : '', coverAspect: 16 / 9,
      ...this.identity(data.code), url: this.BASE + '/video?id=' + id,
      description: String(data.description || '').trim(), duration: String(data.duration || ''),
      authors: names, tags: tags.length ? [{namespace: 'tag', label: '標籤', tags}] : [],
      variants: [], related: []};
  },
  async thumbnails(id, page) {
    id = this.validId(id);
    const {state} = await this.getPage('/video', {id});
    const data = state.video && state.video.data;
    const list = (data && (data.previewImages || data.previewImagesUrl)) || [];
    const urls = [];
    for (const raw of Array.isArray(list) ? list : []) {
      const url = typeof raw === 'string' ? raw : String((raw && raw.url) || '');
      if (/^https:\/\//.test(url) && !urls.includes(url)) urls.push(url);
    }
    const size = 20;
    const start = Math.max(0, (Math.floor(Number(page) || 1) - 1) * size);
    return {thumbnails: urls.slice(start, start + size), hasNext: start + size < urls.length};
  },
  async videos(id) {
    id = this.validId(id);
    const {state} = await this.getPage('/video', {id});
    const data = state.video && state.video.data;
    if (!data) throw Park.error('NOT_FOUND', '影片不存在');
    const sources = [];
    const push = (value, label) => {
      const url = typeof value === 'string' ? value : String((value && (value.url || value.src)) || '');
      if (/^https:\/\/[^"'\s]+\.m3u8/i.test(url) && !sources.some(s => s.url === url)) {
        sources.push({url, quality: 720, label, format: 'hls', preferred: !sources.length,
          headers: {Referer: this.BASE + '/video?id=' + id + '/', Origin: this.BASE}});
      }
    };
    push(data.previewVideo, '原画');
    for (const entry of data.srcs || []) push(entry, '來源');
    for (const entry of data.otherSrcs || []) push(entry, '來源');
    if (!sources.length) throw Park.error('UNSUPPORTED', '此影片沒有可用的 HLS 清晰度');
    return sources;
  },
});