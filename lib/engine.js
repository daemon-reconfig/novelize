// Imperative reading engine. React owns the chrome (sheet, menus); this owns the text, because
// books can have thousands of paragraphs and we want direct control over DOM, scroll and paging.

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const LAST = -2;

export class Engine {
  /**
   * @param {object} o
   *  root, flow, pager, cols, pageInfo : elements
   *  getTr(ch) -> {title, blocks}|null    translated text (if any) for a chapter
   *  onPos(pos), onTap(x, y, e), onChapterShown(ch), onAct(name)
   */
  constructor(o) {
    Object.assign(this, o);
    this.s = {};
    this.mode = 'scroll';
    this.rendered = [];
    this.ch = 0;
    this.page = 0;
    this.pages = 1;
    this.termRe = null;
    this.termMap = new Map();
    this.imgURLs = {};
    this.raf = 0;
    this.speaking = null;
    this._scroll = () => {
      if (this.raf) return;
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        this.tick();
      });
    };
    this._resize = () => {
      clearTimeout(this._rt);
      this._rt = setTimeout(() => this.relayout(), 120);
    };
    this._click = (e) => this.handleClick(e);
    this._wheel = (e) => this.handleWheel(e);
    this._ts = (e) => {
      const t = e.touches[0];
      this.touch = { x: t.clientX, y: t.clientY, t: Date.now() };
    };
    this._te = (e) => this.handleSwipe(e);
    addEventListener('scroll', this._scroll, { passive: true });
    addEventListener('resize', this._resize);
    this.root.addEventListener('click', this._click);
    this.pager.addEventListener('wheel', this._wheel, { passive: true });
    this.pager.addEventListener('touchstart', this._ts, { passive: true });
    this.pager.addEventListener('touchend', this._te, { passive: true });
  }

  destroy() {
    removeEventListener('scroll', this._scroll);
    removeEventListener('resize', this._resize);
    this.root.removeEventListener('click', this._click);
    this.pager.removeEventListener('wheel', this._wheel);
    this.pager.removeEventListener('touchstart', this._ts);
    this.pager.removeEventListener('touchend', this._te);
    Object.values(this.imgURLs).forEach((u) => URL.revokeObjectURL(u));
  }

  setBook(book) {
    Object.values(this.imgURLs).forEach((u) => URL.revokeObjectURL(u));
    this.book = book;
    this.imgURLs = {};
    for (const [k, b] of Object.entries(book.images || {})) this.imgURLs[k] = URL.createObjectURL(b);
  }

  setTerms(terms = []) {
    const list = terms.filter((t) => t.from && t.on !== false).sort((a, b) => b.from.length - a.from.length);
    this.termMap = new Map(list.map((t) => [t.from.toLowerCase(), t.to]));
    if (!list.length) return (this.termRe = null);
    const parts = list.map((t) => {
      const w0 = /^[\p{L}\p{N}_]/u.test(t.from) && /^[A-Za-z0-9]/.test(t.from);
      const w1 = /[\p{L}\p{N}_]$/u.test(t.from) && /[A-Za-z0-9]$/.test(t.from);
      return (w0 ? '(?<![\\p{L}\\p{N}_])' : '') + reEsc(t.from) + (w1 ? '(?![\\p{L}\\p{N}_])' : '');
    });
    try {
      this.termRe = new RegExp(parts.join('|'), 'giu');
    } catch {
      this.termRe = new RegExp(list.map((t) => reEsc(t.from)).join('|'), 'gi');
    }
  }

  fmt(text) {
    if (!text) return '';
    let out = '';
    if (!this.termRe) out = esc(text);
    else {
      let last = 0;
      this.termRe.lastIndex = 0;
      text.replace(this.termRe, (m, off) => {
        out += esc(text.slice(last, off)) + `<b class="term">${esc(this.termMap.get(m.toLowerCase()) || m)}</b>`;
        last = off + m.length;
        return m;
      });
      out += esc(text.slice(last));
    }
    return out.replace(/\n/g, '<br>');
  }

  displayText(ch, b) {
    const blk = this.book.chapters[ch].blocks[b];
    const tr = this.s.trOn ? this.getTr(ch) : null;
    return (tr && tr.blocks[b]) || blk?.x || '';
  }
  chapterTitle(ch) {
    const tr = this.s.trOn ? this.getTr(ch) : null;
    return (tr && tr.title) || this.book.chapters[ch].title;
  }

  titleHTML(title, sub) {
    const m = title.match(/^\s*(?:chapter|chap\.?|ch\.?|episode|ep\.?)\s*(\d+)\s*[:.\-–—|]?\s*(.*)$/i) || title.match(/^\s*第\s*(\d+)\s*[章节回話话]\s*(.*)$/);
    const num = m ? `<span class="ch-num">${m[1]}</span>` : '';
    const name = m ? m[2] : title;
    return `<h2 class="ch-title" data-b="-1">${num}${name ? `<span class="ch-name">${this.fmt(name)}</span>` : ''}${sub ? `<small>${esc(sub)}</small>` : ''}</h2>`;
  }

  chapterHTML(i) {
    const ch = this.book.chapters[i];
    const n = this.book.chapters.length;
    const tr = this.s.trOn ? this.getTr(i) : null;
    const both = tr && this.s.trShow === 'both';
    let h = `<section class="chap" data-ch="${i}">` + this.titleHTML(tr?.title || ch.title, both && tr?.title ? ch.title : '');
    ch.blocks.forEach((b, j) => {
      if (b.t === 'img') {
        const u = this.imgURLs[b.s];
        if (u) h += `<figure data-b="${j}"><img src="${u}" alt="" loading="lazy"></figure>`;
      } else if (b.t === 'hr') h += `<div class="scene" data-b="${j}" aria-hidden="true"><i></i><i></i><i></i></div>`;
      else {
        const tag = b.t === 'h' ? 'h3' : 'p';
        const t = tr?.blocks[j];
        if (t && both) h += `<${tag} data-b="${j}" class="orig">${this.fmt(b.x)}</${tag}><${tag} data-b="${j}" class="tr">${this.fmt(t)}</${tag}>`;
        else h += `<${tag} data-b="${j}">${this.fmt(t || b.x)}</${tag}>`;
      }
    });
    if (this.mode === 'chapter') {
      h += '<nav class="ch-end">';
      if (i < n - 1) h += `<button class="ch-next" data-act="next"><small>Up next</small><span>${esc(this.chapterTitle(i + 1))}</span></button>`;
      else h += `<div class="book-end">You've reached the end of the book.</div>`;
      if (i > 0) h += `<button class="ch-prev" data-act="prev">Back to ${esc(this.chapterTitle(i - 1))}</button>`;
      h += '</nav>';
    } else if (this.mode === 'scroll' && i === n - 1) h += `<div class="book-end">You've reached the end of the book.</div>`;
    return h + '</section>';
  }

  /* --------------------------------- opening --------------------------------- */

  setSettings(s) {
    const prevMode = this.mode;
    const needsRerender = this.s.trOn !== s.trOn || this.s.trLang !== s.trLang || this.s.trShow !== s.trShow;
    this.s = s;
    if (!this.book) return;
    if (s.mode !== prevMode || needsRerender) {
      const pos = this.lastPos || this.getPos();
      this.mode = s.mode;
      this.open(pos.ch, pos.b);
    } else this.relayout();
  }

  open(ch, b = -1, opts = {}) {
    if (!this.book) return;
    const n = this.book.chapters.length;
    ch = Math.max(0, Math.min(n - 1, ch | 0));
    this.ch = ch;
    this.mode = this.s.mode || 'scroll';
    document.body.classList.toggle('paged', this.mode === 'paged');
    this.pager.hidden = this.mode !== 'paged';
    this.flow.hidden = this.mode === 'paged';
    if (this.mode === 'paged') {
      this.flow.innerHTML = '';
      this.rendered = [];
      this.cols.innerHTML = this.chapterHTML(ch);
      this.layoutPager();
      const target = b === LAST ? this.pages - 1 : b >= 0 ? this.pageOfBlock(b) : 0;
      this.goPage(target, false);
      this.afterImages(() => {
        const keep = this.blockOfPage(this.page);
        this.layoutPager();
        this.goPage(b === LAST ? this.pages - 1 : this.pageOfBlock(keep), false);
      });
    } else {
      this.cols.innerHTML = '';
      this.flow.innerHTML = '';
      this.rendered = [];
      if (this.mode === 'chapter') {
        this.flow.innerHTML = this.chapterHTML(ch);
        this.rendered = [ch];
      } else this.append(ch);
      this.scrollToBlock(ch, b, opts.frac);
      if (this.mode === 'scroll') requestAnimationFrame(() => this.fill());
    }
    this.onChapterShown?.(ch);
    this.emitPos();
  }

  afterImages(fn) {
    const imgs = [...this.cols.querySelectorAll('img')].filter((i) => !i.complete);
    if (!imgs.length) return;
    let left = imgs.length;
    imgs.forEach((i) => i.addEventListener('load', () => --left === 0 && fn(), { once: true }));
  }

  scrollToBlock(ch, b, frac) {
    const sec = this.flow.querySelector(`.chap[data-ch="${ch}"]`);
    if (!sec) return;
    let y;
    if (b > 0) {
      const el = sec.querySelector(`[data-b="${b}"]`);
      y = el ? el.getBoundingClientRect().top + scrollY - 12 : sec.getBoundingClientRect().top + scrollY;
    } else y = sec.getBoundingClientRect().top + scrollY - (this.mode === 'scroll' && ch > 0 ? 0 : 0);
    if (frac && b <= 0) y += sec.offsetHeight * frac;
    window.scrollTo(0, Math.max(0, y));
  }

  /* ------------------------------ infinite scroll ------------------------------ */

  append(i) {
    this.flow.insertAdjacentHTML('beforeend', this.chapterHTML(i));
    this.rendered.push(i);
    this.onChapterShown?.(i);
  }
  prepend(i) {
    const anchor = this.flow.firstElementChild;
    const before = anchor ? anchor.getBoundingClientRect().top : 0;
    this.flow.insertAdjacentHTML('afterbegin', this.chapterHTML(i));
    this.rendered.unshift(i);
    if (anchor) window.scrollBy(0, anchor.getBoundingClientRect().top - before);
  }
  removeFirst() {
    const first = this.flow.firstElementChild;
    const anchor = first?.nextElementSibling;
    if (!anchor) return;
    const before = anchor.getBoundingClientRect().top;
    first.remove();
    this.rendered.shift();
    window.scrollBy(0, anchor.getBoundingClientRect().top - before);
  }
  removeLast() {
    this.flow.lastElementChild?.remove();
    this.rendered.pop();
  }
  fill() {
    if (this.mode !== 'scroll' || !this.rendered.length) return;
    const n = this.book.chapters.length;
    const H = innerHeight;
    const docH = document.documentElement.scrollHeight;
    let changed = false;
    const first = this.rendered[0], last = this.rendered[this.rendered.length - 1];
    if (scrollY + H > docH - H * 1.5 && last < n - 1) {
      this.append(last + 1);
      changed = true;
    } else if (scrollY < H * 1.2 && first > 0) {
      this.prepend(first - 1);
      changed = true;
    } else if (this.rendered.length > 5) {
      const cur = this.getPos().ch;
      if (cur - this.rendered[0] > this.rendered[this.rendered.length - 1] - cur) this.removeFirst();
      else this.removeLast();
      changed = true;
    }
    if (changed) requestAnimationFrame(() => this.fill());
  }

  rerenderChapter(i) {
    if (this.mode === 'paged') {
      if (i !== this.ch) return;
      const b = this.blockOfPage(this.page);
      this.cols.innerHTML = this.chapterHTML(i);
      this.layoutPager();
      this.goPage(this.pageOfBlock(b), false);
      return;
    }
    const sec = this.flow.querySelector(`.chap[data-ch="${i}"]`);
    if (!sec) return;
    const pos = this.getPos();
    const above = sec.getBoundingClientRect().bottom < 0;
    const next = sec.nextElementSibling;
    const before = next ? next.getBoundingClientRect().top : 0;
    sec.outerHTML = this.chapterHTML(i);
    if (pos.ch === i) this.scrollToBlock(i, pos.b);
    else if (above && next) window.scrollBy(0, next.getBoundingClientRect().top - before);
  }

  /* ----------------------------------- paging ----------------------------------- */

  layoutPager() {
    const W = this.pager.clientWidth || innerWidth;
    const px = Math.max(this.s.mx || 18, (W - (this.s.mw || 760)) / 2);
    const c = this.cols.style;
    c.left = px + 'px';
    c.width = W - 2 * px + 'px';
    c.columnWidth = W - 2 * px + 'px';
    c.columnGap = 2 * px + 'px';
    this.pageW = W;
    const base = this.cols.getBoundingClientRect().left;
    let right = 0;
    const kids = this.cols.querySelectorAll('[data-b], .chap > *');
    const lastKids = [...kids].slice(-3);
    for (const k of lastKids) for (const r of k.getClientRects()) right = Math.max(right, r.right - base);
    const sw = this.cols.scrollWidth;
    this.pages = Math.max(1, Math.ceil((Math.max(right, sw > W ? sw : 0) - 2) / W));
  }
  goPage(p, anim = true) {
    this.page = Math.max(0, Math.min(this.pages - 1, p));
    this.cols.style.transition = anim ? '' : 'none';
    this.cols.style.transform = `translateX(${-this.page * this.pageW}px)`;
    if (!anim) void this.cols.offsetWidth;
    this.cols.style.transition = '';
    if (this.pageInfo) this.pageInfo.textContent = `${this.page + 1} / ${this.pages}`;
    this.emitPos();
  }
  pageOfBlock(b) {
    if (b < 0) return 0;
    const el = this.cols.querySelector(`[data-b="${b}"]`);
    if (!el) return 0;
    const base = this.cols.getBoundingClientRect().left;
    const r = el.getClientRects()[0] || el.getBoundingClientRect();
    return Math.max(0, Math.floor((r.left - base + 2) / this.pageW));
  }
  blockOfPage(p) {
    const base = this.cols.getBoundingClientRect().left;
    let lastBefore = -1;
    for (const el of this.cols.querySelectorAll('[data-b]')) {
      for (const r of el.getClientRects()) {
        const pg = Math.floor((r.left - base + 2) / this.pageW);
        if (pg === p) return +el.dataset.b;
        if (pg < p) lastBefore = +el.dataset.b;
      }
    }
    return lastBefore;
  }
  nextPage() {
    if (this.mode !== 'paged') return this.scrollPage(1);
    if (this.page < this.pages - 1) this.goPage(this.page + 1);
    else if (this.ch < this.book.chapters.length - 1) this.open(this.ch + 1, -1);
  }
  prevPage() {
    if (this.mode !== 'paged') return this.scrollPage(-1);
    if (this.page > 0) this.goPage(this.page - 1);
    else if (this.ch > 0) this.open(this.ch - 1, LAST);
  }
  scrollPage(dir) {
    window.scrollBy({ top: dir * (innerHeight - 80), behavior: 'smooth' });
  }
  nextChapter() {
    const p = this.getPos();
    if (p.ch < this.book.chapters.length - 1) this.open(p.ch + 1, -1);
  }
  prevChapter() {
    const p = this.getPos();
    if (p.ch > 0) this.open(p.ch - 1, -1);
  }

  relayout() {
    if (!this.book) return;
    if (this.mode === 'paged') {
      const b = this.lastPos?.ch === this.ch ? this.lastPos.b : this.blockOfPage(this.page);
      this.layoutPager();
      this.goPage(this.pageOfBlock(b), false);
    } else {
      const p = this.lastPos;
      if (p) this.scrollToBlock(p.ch, p.b);
    }
  }

  /* ---------------------------------- position ---------------------------------- */

  getPos() {
    if (!this.book) return { ch: 0, b: -1, frac: 0 };
    const n = this.book.chapters.length;
    if (this.mode === 'paged') {
      const frac = this.pages > 1 ? this.page / this.pages : 0;
      return { ch: this.ch, b: this.blockOfPage(this.page), frac, page: this.page, pages: this.pages, pct: ((this.ch + frac) / n) * 100 };
    }
    const x = this.flow.getBoundingClientRect().left + this.flow.clientWidth / 2;
    let el = null;
    for (const y of [14, 40, 80, 140, 220]) {
      const hit = document.elementFromPoint(x, y);
      el = hit?.closest?.('[data-b]');
      if (el && this.flow.contains(el)) break;
      el = null;
    }
    let sec = el?.closest('.chap');
    if (!sec) sec = [...this.flow.querySelectorAll('.chap')].find((s) => s.getBoundingClientRect().bottom > 10);
    if (!sec) return this.lastPos || { ch: this.ch, b: -1, frac: 0, pct: 0 };
    const ch = +sec.dataset.ch;
    const r = sec.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (-r.top + 10) / Math.max(1, r.height - innerHeight * 0.5)));
    return { ch, b: el ? +el.dataset.b : -1, frac, pct: ((ch + frac) / n) * 100 };
  }
  emitPos() {
    const p = this.getPos();
    this.lastPos = p;
    this.ch = p.ch;
    this.onPos?.(p);
  }
  tick() {
    if (this.mode === 'paged') return;
    this.fill();
    this.emitPos();
  }

  /* ----------------------------------- input ----------------------------------- */

  handleClick(e) {
    if (this.swiped) {
      this.swiped = false;
      return;
    }
    const act = e.target.closest?.('[data-act]');
    if (act) {
      if (act.dataset.act === 'next') this.nextChapter();
      if (act.dataset.act === 'prev') this.prevChapter();
      return;
    }
    if (e.target.closest?.('button, a, input, select, textarea, label, .ui-layer')) return;
    const sel = getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim()) return;
    this.onTap?.(e.clientX, e.clientY, e);
  }
  handleWheel(e) {
    if (this.mode !== 'paged') return;
    const now = Date.now();
    if (now - (this.lastWheel || 0) < 350 || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 8) return;
    this.lastWheel = now;
    (e.deltaY || e.deltaX) > 0 ? this.nextPage() : this.prevPage();
  }
  handleSwipe(e) {
    if (this.mode !== 'paged' || !this.touch) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - this.touch.x, dy = t.clientY - this.touch.y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3 && Date.now() - this.touch.t < 700) {
      this.swiped = true;
      setTimeout(() => (this.swiped = false), 400);
      dx < 0 ? this.nextPage() : this.prevPage();
    }
  }

  /* ------------------------------------ TTS ------------------------------------ */

  highlight(ch, b) {
    this.root.querySelectorAll('.speaking').forEach((e) => e.classList.remove('speaking'));
    if (ch == null) return;
    const shown = this.mode === 'paged' ? this.ch === ch : this.rendered.includes(ch);
    if (!shown) this.open(ch, b);
    const host = this.mode === 'paged' ? this.cols : this.flow;
    const els = host.querySelectorAll(`.chap[data-ch="${ch}"] [data-b="${b}"]`);
    const el = els[els.length - 1];
    if (!el) return;
    els.forEach((x) => x.classList.add('speaking'));
    if (this.mode === 'paged') {
      const p = this.pageOfBlock(b);
      if (p !== this.page) this.goPage(p);
    } else {
      const r = el.getBoundingClientRect();
      if (r.top < 40 || r.bottom > innerHeight - 60) window.scrollBy({ top: r.top - innerHeight * 0.3, behavior: 'smooth' });
    }
  }
}
