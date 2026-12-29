/* ============================================================
   app.js — Personal Archive & Language Lab Phase 1 UI制御
   ============================================================ */

(function (global) {
  'use strict';

  const PAL = global.PAL;
  const adapters = PAL.adapters;
  const csvMod = PAL.csv;
  const storage = PAL.storage;
  const analysis = PAL.analysis;

  // ------------------------------------------------------------
  // アプリケーション状態
  // ------------------------------------------------------------
  const state = {
    activeTab: 'nav',
    works: [],
    posts: [],
    profile: null,

    // 気分セレクター
    targetMood: '',
    recCategory: 'すべて',

    // 相関分析
    corrEmotionFilter: '',
    corrExpanded: false,

    // 作品一覧フィルタ
    searchQuery: '',
    libCategory: 'すべて',
    libStatus: 'all',
    libSort: 'dateDesc',
    activeObjTag: '',
    activeEmoTag: '',
    libVisibleCount: 20,

    // タグ編集モーダル
    editingWorkId: null,
    editingObjTags: [],
    editingEmoTags: [],

    // 投稿フォーム
    postCategory: 'book',
    starterHintIdx: 0
  };

  const POST_CAT_LABELS = {
    book: '本',
    movie: '映画',
    tv: 'ドラマ',
    other: 'その他'
  };

  const CATEGORY_TO_POST_CAT = {
    '本': 'book',
    '映画': 'movie',
    'ドラマ': 'tv',
    'その他': 'other'
  };

  const STARTER_HINTS = [
    '一番印象に残った場面は、',
    'ちょっと違和感を感じたのは、',
    '自分の経験と重なったのは、',
    '読み（観）終えて今いちばん残っている気持ちは、',
    'ひとことで要約するなら、'
  ];

  // お試し用ミニサンプル（架空の作品・感想データ）
  const SAMPLE_CSV = [
    'title,note,category,dateAdded,dateLogged,score,rate,status,imageType,apiId,author,apiType',
    '夜明けの図書館,"静かな空気感が心地よく、登場人物の優しさにほっこりした。余韻がずっと残る。",本,,2026/06/27,,5.0,done,none,,,book',
    '星を数える時計,"すれ違いの描写が切なくて思わず泣けた。ラストシーンの映像がとても綺麗。",映画,,2026/12/19,,5.0,done,none,,,movie',
    '静かなカフェの論理,"視点を整理するヒントが多くてためになった。少し引っかかる点もあったが考えさせられる。",本,,2026/12/23,,4.0,done,none,,架空 太郎,book',
    '霧の向こうの列車,"テンポが良くて面白い！謎解き要素もあって最後まで飽きずに見られた。",ドラマ,,2026/09/23,,4.5,done,none,,,tv',
    '積読の地図,"ミステリー要素があるらしい。時間があるときにじっくり読みたい。",本,,2026/05/24,,0.0,notYet,none,,架空 花子,book',
    '週末のスケッチブック,"穏やかな日常を描いた映画とのこと。ほっとしたい日に観る予定。",映画,,2026/07/21,,0.0,notYet,none,,,movie'
  ].join('\n');

  // ------------------------------------------------------------
  // ユーティリティ
  // ------------------------------------------------------------
  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, variant) {
    const container = $('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast' + (variant ? ' is-' + variant : '');
    el.textContent = message;
    container.appendChild(el);
    setTimeout(function () {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 260);
    }, 2800);
  }

  function formatDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const m = d.getMonth() + 1;
    const day = d.getDate();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return m + '/' + day + ' ' + hh + ':' + mm;
  }

  function readFileAsText(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function (e) { resolve(String(e.target.result || '')); };
      reader.onerror = function () { reject(new Error('ファイルの読み込みに失敗しました。')); };
      reader.readAsText(file, 'utf-8');
    });
  }

  function recomputeProfile() {
    state.profile = analysis.buildCorrelationProfile(state.works);
  }

  function persistWorks() {
    storage.saveWorks(state.works);
  }

  function persistPosts() {
    storage.savePosts(state.posts);
  }

  // ------------------------------------------------------------
  // 全体レンダリング
  // ------------------------------------------------------------
  function renderAll() {
    recomputeProfile();
    renderSummary();
    renderMoodChips();
    renderRecommendations();
    renderCorrelationSection();
    renderWorkList();
    renderPostWorkSelect();
    renderTimeline();
    updateTagDatalists();
  }

  function renderSummary() {
    const total = state.works.length;
    let done = 0;
    let notYet = 0;
    state.works.forEach(function (w) {
      if (w.status === 'done') done++;
      else notYet++;
    });

    $('stat-total').textContent = String(total);
    $('stat-done').textContent = String(done);
    $('stat-notyet').textContent = String(notYet);
    $('empty-hero').hidden = total > 0;
    $('csv-mode-row').hidden = total === 0;
  }

  // ------------------------------------------------------------
  // 気分セレクター & 3枠レコメンド
  // ------------------------------------------------------------
  function renderMoodChips() {
    const emoTags = adapters.ALL_EMOTION_TAGS;
    const targetContainer = $('target-mood-chips');

    targetContainer.innerHTML = emoTags.map(function (tag) {
      const sel = state.targetMood === tag ? ' is-selected' : '';
      return '<button type="button" class="chip' + sel + '" data-target-mood="' + escapeHtml(tag) + '">' + escapeHtml(tag) + '</button>';
    }).join('');

    // 種別セグメント
    const segBtns = document.querySelectorAll('#rec-category-filter .seg-btn');
    segBtns.forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-cat') === state.recCategory);
    });
  }

  function renderTagBadges(objTags, emoTags) {
    const parts = [];
    (objTags || []).forEach(function (t) {
      parts.push('<span class="tag tag-obj">' + escapeHtml(t) + '</span>');
    });
    (emoTags || []).forEach(function (t) {
      parts.push('<span class="tag tag-emo">' + escapeHtml(t) + '</span>');
    });
    return parts.length ? '<div class="tag-list">' + parts.join('') + '</div>' : '';
  }

  function renderRecommendations() {
    const hintEl = $('rec-status-hint');
    const notYetBody = $('rec-notyet-body');
    const doneBody = $('rec-done-body');
    const newBody = $('rec-new-body');

    if (state.works.length === 0) {
      hintEl.textContent = 'CSV取込後に提案表示';
      notYetBody.innerHTML = '<p class="rec-empty">データを取り込むと、相関スコア上位の積読・未視聴作品がここに表示されます。</p>';
      doneBody.innerHTML = '<p class="rec-empty">該当する感情タグを持つ既読・既視聴作品と自分の感想抜粋が表示されます。</p>';
      newBody.innerHTML = '<p class="rec-empty">相関傾向に基づくおすすめジャンルが表示されます。</p>';
      return;
    }

    const rec = analysis.getRecommendations(state.works, state.profile, {
      targetMood: state.targetMood,
      category: state.recCategory
    });

    if (state.targetMood) {
      hintEl.textContent = '目標：「' + state.targetMood + '」';
    } else {
      hintEl.textContent = '定番＆高評価を表示中';
    }

    // 2：積読・リスト（notYet）
    if (rec.notYet.length === 0) {
      notYetBody.innerHTML = '<p class="rec-empty">この条件（種別・気持ち）に一致する未読・未視聴候補が見つかりませんでした。種別を「すべて」にするか、他の気持ちを試してみてください。</p>';
    } else {
      notYetBody.innerHTML = rec.notYet.map(function (item) {
        const w = item.work;
        const reasonParts = item.breakdown.slice(0, 2).map(function (b) {
          return b.tag + '(+' + b.val + ')';
        });
        const reasonText = rec.effectiveMood
          ? ('相関根拠：' + (reasonParts.length ? reasonParts.join(' / ') : '関連タグ'))
          : ('これまでの記録数：' + (reasonParts.length ? reasonParts.join(' / ') : '一般'));
        const memoHint = w.note
          ? '<p class="rec-item-excerpt">メモ：' + escapeHtml(analysis.makeExcerpt(w.note, 68)) + '</p>'
          : '';
        return (
          '<div class="rec-item">' +
            '<div class="rec-item-top">' +
              '<p class="rec-item-title">' + escapeHtml(w.title) + '</p>' +
              '<span class="score-pill">スコア ' + item.score + '</span>' +
            '</div>' +
            '<p class="rec-item-meta">' + escapeHtml(w.category) + (w.author ? ' ・ ' + escapeHtml(w.author) : '') + '</p>' +
            renderTagBadges(w.objectiveTags, []) +
            memoHint +
            '<p class="rec-reason">' + escapeHtml(reasonText) + '</p>' +
          '</div>'
        );
      }).join('');
    }

    // 3：過去の名作（done）
    if (rec.done.length === 0) {
      doneBody.innerHTML = '<p class="rec-empty">該当する感情タグを持つ完了作品がありません。下の作品一覧からタグを追加すると反映されます。</p>';
    } else {
      doneBody.innerHTML = rec.done.map(function (item) {
        const w = item.work;
        const star = w.rate > 0 ? '<span class="rate-pill">★ ' + w.rate.toFixed(1) + '</span>' : '';
        const excerpt = item.excerpt
          ? '<p class="rec-item-excerpt">' + escapeHtml(item.excerpt) + '</p>'
          : '';
        return (
          '<div class="rec-item">' +
            '<div class="rec-item-top">' +
              '<p class="rec-item-title">' + escapeHtml(w.title) + '</p>' +
              star +
            '</div>' +
            '<p class="rec-item-meta">' + escapeHtml(w.category) + (w.author ? ' ・ ' + escapeHtml(w.author) : '') + (w.dateLogged ? ' ・ ' + escapeHtml(w.dateLogged) : '') + '</p>' +
            renderTagBadges(w.objectiveTags, w.emotionTags) +
            excerpt +
          '</div>'
        );
      }).join('');
    }

    // 1：新規ジャンル（新規開拓ヒント）
    const ns = rec.newSlot;
    let newHtml = '<div class="new-genre-box">';
    if (ns.topGenres.length > 0) {
      const topText = ns.topGenres.map(function (g) {
        return '「' + escapeHtml(g.tag) + '」(' + g.count + '件)';
      }).join(' や ');
      newHtml += '<p>' + escapeHtml(ns.switchTip) + 'あなたの記録上では <strong>' + topText + '</strong> がもっとも相性が良さそうです。</p>';
    } else {
      newHtml += '<p>まだこの感情に紐づく完了データが少ないため、まずは1〜2作品の感情タグを追加してみると傾向が見えてきます。</p>';
    }
    if (ns.exploreGenres.length > 0) {
      const expText = ns.exploreGenres.map(function (t) { return '「' + escapeHtml(t) + '」'; }).join('・');
      newHtml += '<p>まだ記録が少ない開拓余地ジャンル：' + expText + '</p>';
    }
    newHtml += '<div class="placeholder-note">Phase 2予定：Google Books API / TMDB API と連携して、この傾向に合う未登録作品候補を自動検索します。</div>';
    newHtml += '</div>';
    newBody.innerHTML = newHtml;
  }

  // ------------------------------------------------------------
  // 相関プロファイル（スマホ向けランキングカード表示）
  // ------------------------------------------------------------
  function renderCorrelationSection() {
    const profile = state.profile;
    const filterRow = $('corr-emotion-filter');
    const listEl = $('corr-ranking-list');
    const footerEl = $('corr-footer');
    const metaEl = $('corr-meta');

    metaEl.textContent = 'done ' + profile.doneWithEmoCount + '件集計';

    // 感情フィルタチップ（すべて + 出現数ありの感情タグ）
    const activeEmoTags = adapters.ALL_EMOTION_TAGS.filter(function (tag) {
      return (profile.emoTotals[tag] || 0) > 0;
    });
    const chipItems = ['<button type="button" class="chip' + (state.corrEmotionFilter === '' ? ' is-selected-indigo' : '') + '" data-corr-emo="">すべて</button>'];
    activeEmoTags.forEach(function (tag) {
      const sel = state.corrEmotionFilter === tag ? ' is-selected-indigo' : '';
      chipItems.push('<button type="button" class="chip' + sel + '" data-corr-emo="' + escapeHtml(tag) + '">' + escapeHtml(tag) + ' <span style="opacity:.65">' + profile.emoTotals[tag] + '</span></button>');
    });
    filterRow.innerHTML = chipItems.join('');

    let pairs = profile.rankedPairs;
    if (state.corrEmotionFilter) {
      pairs = pairs.filter(function (p) { return p.emoTag === state.corrEmotionFilter; });
    }

    if (pairs.length === 0) {
      listEl.innerHTML = '<div class="empty-state">相関データがありません。<code>done</code> かつ感想メモ付きの作品を取り込むとランキングが表示されます。</div>';
      footerEl.hidden = true;
      return;
    }

    const limit = state.corrExpanded ? Math.min(pairs.length, 24) : 8;
    const visiblePairs = pairs.slice(0, limit);
    const maxCount = pairs[0].count || 1;

    listEl.innerHTML = visiblePairs.map(function (pair, idx) {
      const pct = Math.max(8, Math.round((pair.count / maxCount) * 100));
      const topClass = idx < 3 ? ' is-top3' : '';
      const avgText = pair.avgRate !== null ? ('平均★' + pair.avgRate.toFixed(1)) : '評価なし';
      return (
        '<button type="button" class="corr-card' + topClass + '" data-filter-obj="' + escapeHtml(pair.objTag) + '" data-filter-emo="' + escapeHtml(pair.emoTag) + '">' +
          '<div class="corr-card-top">' +
            '<span class="corr-rank">' + (idx + 1) + '</span>' +
            '<div class="corr-pair">' +
              '<span class="tag tag-obj">' + escapeHtml(pair.objTag) + '</span>' +
              '<span class="corr-times">×</span>' +
              '<span class="tag tag-emo">' + escapeHtml(pair.emoTag) + '</span>' +
            '</div>' +
            '<div class="corr-count"><strong>' + pair.count + '</strong><span>回</span></div>' +
          '</div>' +
          '<div class="corr-bar-track"><div class="corr-bar-fill" style="width:' + pct + '%"></div></div>' +
          '<div class="corr-sub">' +
            '<span>このジャンルの ' + pair.shareInObj + '% に出現</span>' +
            '<span>' + escapeHtml(avgText) + '</span>' +
          '</div>' +
        '</button>'
      );
    }).join('');

    if (pairs.length > 8) {
      footerEl.hidden = false;
      $('btn-toggle-corr').textContent = state.corrExpanded
        ? '上位8件に戻す'
        : ('もっと見る（全' + Math.min(pairs.length, 24) + '件中）');
    } else {
      footerEl.hidden = true;
    }
  }

  // ------------------------------------------------------------
  // 作品一覧・検索・絞り込み
  // ------------------------------------------------------------
  function getFilteredWorks() {
    const q = state.searchQuery.trim().toLowerCase();
    const list = state.works.filter(function (w) {
      if (state.libCategory !== 'すべて' && w.category !== state.libCategory) return false;
      if (state.libStatus !== 'all' && w.status !== state.libStatus) return false;
      if (state.activeObjTag && (!Array.isArray(w.objectiveTags) || w.objectiveTags.indexOf(state.activeObjTag) === -1)) return false;
      if (state.activeEmoTag && (!Array.isArray(w.emotionTags) || w.emotionTags.indexOf(state.activeEmoTag) === -1)) return false;
      if (q) {
        const hay = [
          w.title,
          w.author || '',
          w.note || '',
          (w.objectiveTags || []).join(' '),
          (w.emotionTags || []).join(' ')
        ].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    list.sort(function (a, b) {
      if (state.libSort === 'rateDesc') {
        if (b.rate !== a.rate) return b.rate - a.rate;
        return (b.dateLogged || '').localeCompare(a.dateLogged || '');
      }
      if (state.libSort === 'titleAsc') {
        return a.title.localeCompare(b.title, 'ja');
      }
      // dateDesc
      return (b.dateLogged || '').localeCompare(a.dateLogged || '');
    });

    return list;
  }

  function renderWorkList() {
    const filtered = getFilteredWorks();
    const listEl = $('work-list');
    const footerEl = $('work-list-footer');
    const countEl = $('lib-count');
    const activeBar = $('active-tag-filter-bar');
    const activeChips = $('active-tag-filter-chips');

    countEl.textContent = filtered.length + '件';

    if (state.activeObjTag || state.activeEmoTag) {
      activeBar.hidden = false;
      const chips = [];
      if (state.activeObjTag) chips.push('<span class="tag tag-obj">' + escapeHtml(state.activeObjTag) + '</span>');
      if (state.activeEmoTag) chips.push('<span class="tag tag-emo">' + escapeHtml(state.activeEmoTag) + '</span>');
      activeChips.innerHTML = chips.join('');
    } else {
      activeBar.hidden = true;
    }

    $('btn-clear-search').hidden = !state.searchQuery;

    if (filtered.length === 0) {
      listEl.innerHTML = state.works.length === 0
        ? '<div class="empty-state">まだ作品が登録されていません。</div>'
        : '<div class="empty-state">条件に一致する作品が見つかりませんでした。</div>';
      footerEl.hidden = true;
      return;
    }

    const visible = filtered.slice(0, state.libVisibleCount);
    listEl.innerHTML = visible.map(function (w) {
      const statusBadge = w.status === 'done'
        ? '<span class="tag tag-status-done">done</span>'
        : '<span class="tag tag-status-notyet">notYet</span>';
      const rateStr = w.rate > 0 ? '<span class="rate-pill">★' + w.rate.toFixed(1) + '</span>' : '';
      const manualMark = w.tagsEditedManually ? '<span class="meta-hint">手動調整済</span>' : '';
      const noteHtml = w.note
        ? '<p class="work-note-snippet">' + escapeHtml(w.note) + '</p>'
        : '';

      return (
        '<article class="work-card">' +
          '<div class="work-card-head">' +
            '<h3 class="work-title">' + escapeHtml(w.title) + '</h3>' +
            '<button type="button" class="work-edit-btn" data-edit-work="' + escapeHtml(w.id) + '">タグ編集</button>' +
          '</div>' +
          '<div class="work-meta">' +
            '<span class="tag tag-cat">' + escapeHtml(w.category) + '</span>' +
            statusBadge +
            rateStr +
            (w.author ? '<span>' + escapeHtml(w.author) + '</span>' : '') +
            (w.dateLogged ? '<span>' + escapeHtml(w.dateLogged) + '</span>' : '') +
            manualMark +
          '</div>' +
          renderTagBadges(w.objectiveTags, w.emotionTags) +
          noteHtml +
        '</article>'
      );
    }).join('');

    if (filtered.length > state.libVisibleCount) {
      footerEl.hidden = false;
      $('btn-load-more-works').textContent = 'さらに表示（残り ' + (filtered.length - state.libVisibleCount) + '件）';
    } else {
      footerEl.hidden = true;
    }
  }

  // ------------------------------------------------------------
  // タグ編集モーダル
  // ------------------------------------------------------------
  function updateTagDatalists() {
    const objSet = {};
    const emoSet = {};
    adapters.ALL_OBJECTIVE_TAGS.forEach(function (t) { objSet[t] = true; });
    adapters.ALL_EMOTION_TAGS.forEach(function (t) { emoSet[t] = true; });
    state.works.forEach(function (w) {
      (w.objectiveTags || []).forEach(function (t) { objSet[t] = true; });
      (w.emotionTags || []).forEach(function (t) { emoSet[t] = true; });
    });

    $('datalist-obj-tags').innerHTML = Object.keys(objSet).map(function (t) {
      return '<option value="' + escapeHtml(t) + '">';
    }).join('');
    $('datalist-emo-tags').innerHTML = Object.keys(emoSet).map(function (t) {
      return '<option value="' + escapeHtml(t) + '">';
    }).join('');
  }

  function openEditModal(workId) {
    const work = state.works.find(function (w) { return w.id === workId; });
    if (!work) return;

    state.editingWorkId = workId;
    state.editingObjTags = Array.isArray(work.objectiveTags) ? work.objectiveTags.slice() : [];
    state.editingEmoTags = Array.isArray(work.emotionTags) ? work.emotionTags.slice() : [];

    $('edit-work-meta').innerHTML =
      '<strong>' + escapeHtml(work.title) + '</strong>' +
      '<span class="meta-hint">' + escapeHtml(work.category) + ' / ' + escapeHtml(work.status) +
      (work.author ? ' / ' + escapeHtml(work.author) : '') +
      (work.apiId ? ' / ID: ' + escapeHtml(work.apiId) : '') + '</span>';

    $('edit-work-note').textContent = work.note || '（メモなし）';
    $('input-add-obj-tag').value = '';
    $('input-add-emo-tag').value = '';

    renderEditableTags();
    $('modal-edit-work').hidden = false;
  }

  function renderEditableTags() {
    $('edit-obj-tags').innerHTML = state.editingObjTags.length
      ? state.editingObjTags.map(function (t, i) {
        return '<span class="editable-tag tag-obj">' + escapeHtml(t) +
          '<button type="button" data-remove-obj="' + i + '" aria-label="削除">×</button></span>';
      }).join('')
      : '<span class="meta-hint">タグなし</span>';

    $('edit-emo-tags').innerHTML = state.editingEmoTags.length
      ? state.editingEmoTags.map(function (t, i) {
        return '<span class="editable-tag tag-emo">' + escapeHtml(t) +
          '<button type="button" data-remove-emo="' + i + '" aria-label="削除">×</button></span>';
      }).join('')
      : '<span class="meta-hint">タグなし</span>';

    // クイック感情タグパレット
    $('quick-emo-palette').innerHTML = adapters.ALL_EMOTION_TAGS
      .filter(function (t) { return state.editingEmoTags.indexOf(t) === -1; })
      .map(function (t) {
        return '<button type="button" class="palette-chip" data-quick-emo="' + escapeHtml(t) + '">+ ' + escapeHtml(t) + '</button>';
      }).join('');
  }

  function saveEditedWorkTags() {
    const work = state.works.find(function (w) { return w.id === state.editingWorkId; });
    if (!work) return;
    work.objectiveTags = state.editingObjTags.slice();
    work.emotionTags = state.editingEmoTags.slice();
    work.tagsEditedManually = true;
    persistWorks();
    closeModal('modal-edit-work');
    renderAll();
    showToast('タグを保存しました', 'accent');
  }

  // ------------------------------------------------------------
  // タブ2：擬似投稿（日本語版HelloTalk）
  // ------------------------------------------------------------
  function renderPostWorkSelect() {
    // 紐づけ中の作品が存在しなくなっていたらクリア
    const hiddenId = $('post-work-id');
    if (hiddenId && hiddenId.value) {
      const exists = state.works.some(function (w) { return w.id === hiddenId.value; });
      if (!exists) {
        hiddenId.value = '';
        $('post-work-search').value = '';
        $('btn-clear-post-work').hidden = true;
      }
    }
  }

  function renderWorkSuggestions(query) {
    const listEl = $('post-work-suggest-list');
    const searchInput = $('post-work-search');
    const q = String(query || '').trim().toLowerCase();

    if (!q) {
      listEl.hidden = true;
      listEl.innerHTML = '';
      searchInput.setAttribute('aria-expanded', 'false');
      return;
    }

    const matches = state.works
      .filter(function (w) {
        const hay = [w.title, w.author || '', w.category || ''].join(' ').toLowerCase();
        return hay.indexOf(q) !== -1;
      })
      .sort(function (a, b) {
        // タイトル前方一致を優先
        const aStarts = a.title.toLowerCase().indexOf(q) === 0 ? 1 : 0;
        const bStarts = b.title.toLowerCase().indexOf(q) === 0 ? 1 : 0;
        if (bStarts !== aStarts) return bStarts - aStarts;
        return (b.dateLogged || '').localeCompare(a.dateLogged || '');
      })
      .slice(0, 15);

    if (matches.length === 0) {
      listEl.innerHTML = '<li class="work-suggest-empty">該当する作品が見つかりません</li>';
    } else {
      listEl.innerHTML = matches.map(function (w) {
        const sub = [w.category, w.author].filter(Boolean).join(' ・ ');
        return (
          '<li class="work-suggest-item" role="option" data-suggest-id="' + escapeHtml(w.id) + '">' +
            '<span class="work-suggest-title">' + escapeHtml(w.title) + '</span>' +
            '<span class="work-suggest-meta">' + escapeHtml(sub) + '</span>' +
          '</li>'
        );
      }).join('');
    }

    listEl.hidden = false;
    searchInput.setAttribute('aria-expanded', 'true');
  }

  function renderTimeline() {
    const listEl = $('timeline-list');
    const countEl = $('timeline-count');
    const badgeEl = $('post-count-badge');

    countEl.textContent = state.posts.length + '件';
    if (state.posts.length > 0) {
      badgeEl.hidden = false;
      badgeEl.textContent = String(state.posts.length);
    } else {
      badgeEl.hidden = true;
    }

    if (state.posts.length === 0) {
      listEl.innerHTML = '<div class="empty-state">まだ投稿がありません。今日のひとことや気になった作品について、気軽に書いてみましょう。</div>';
      return;
    }

    listEl.innerHTML = state.posts.map(function (post) {
      const catLabel = POST_CAT_LABELS[post.category] || 'その他';
      const workChip = post.workTitle
        ? '<div class="post-work-link">📖 ' + escapeHtml(post.workTitle) + '</div>'
        : '';
      const tagChips = renderTagBadges([], post.tags);

      const commentsHtml = (post.comments || []).map(function (c) {
        const cls = c.authorType === 'empathy'
          ? 'comment-empathy'
          : (c.authorType === 'prompt' ? 'comment-prompt' : 'comment-user');
        return (
          '<div class="comment-item ' + cls + '">' +
            '<div class="comment-head">' +
              '<span class="comment-author">' + escapeHtml(c.authorName) + '</span>' +
              '<span class="comment-time">' + escapeHtml(formatDateTime(c.createdAt)) + '</span>' +
            '</div>' +
            '<p class="comment-body">' + escapeHtml(c.body) + '</p>' +
          '</div>'
        );
      }).join('');

      return (
        '<article class="card post-card" data-post-id="' + escapeHtml(post.id) + '">' +
          '<div class="post-card-head">' +
            '<div class="post-badges">' +
              '<span class="tag tag-cat">' + escapeHtml(catLabel) + '</span>' +
              '<span class="post-date">' + escapeHtml(formatDateTime(post.createdAt)) + '</span>' +
            '</div>' +
            '<button type="button" class="post-delete-btn" data-delete-post="' + escapeHtml(post.id) + '">削除</button>' +
          '</div>' +
          workChip +
          '<p class="post-body">' + escapeHtml(post.body) + '</p>' +
          tagChips +
          '<div class="post-toolbar">' +
            '<span class="meta-hint">コメント ' + (post.comments ? post.comments.length : 0) + '件</span>' +
            '<button type="button" class="btn-phase2" data-phase2-en="' + escapeHtml(post.id) + '">🌐 英語にしてみる（Phase 2予定）</button>' +
          '</div>' +
          '<div class="comments-thread">' + commentsHtml + '</div>' +
          '<form class="reply-form" data-reply-form="' + escapeHtml(post.id) + '">' +
            '<textarea rows="1" placeholder="コメントに返信して考えを深める..."></textarea>' +
            '<button type="submit" class="btn btn-secondary btn-sm">返信</button>' +
          '</form>' +
        '</article>'
      );
    }).join('');
  }

  // ------------------------------------------------------------
  // モーダル制御
  // ------------------------------------------------------------
  function openModal(id) {
    const el = $(id);
    if (el) el.hidden = false;
  }

  function closeModal(id) {
    const el = $(id);
    if (el) el.hidden = true;
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    const isNav = tabName === 'nav';
    $('tab-nav').classList.toggle('is-active', isNav);
    $('tab-nav').setAttribute('aria-selected', String(isNav));
    $('tab-post').classList.toggle('is-active', !isNav);
    $('tab-post').setAttribute('aria-selected', String(!isNav));
    $('panel-nav').classList.toggle('is-active', isNav);
    $('panel-post').classList.toggle('is-active', !isNav);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ------------------------------------------------------------
  // イベント登録
  // ------------------------------------------------------------
  function bindEvents() {
    // タブ切替
    $('tab-nav').addEventListener('click', function () { switchTab('nav'); });
    $('tab-post').addEventListener('click', function () { switchTab('post'); });

    // JSON エクスポート・インポート
    $('btn-export-json').addEventListener('click', function () {
      if (state.works.length === 0 && state.posts.length === 0) {
        showToast('保存するデータがまだありません', 'error');
        return;
      }
      storage.exportAllToJson(state.works, state.posts);
      showToast('JSONバックアップをダウンロードしました', 'accent');
    });

    $('btn-import-json').addEventListener('click', function () {
      $('input-import-json').value = '';
      $('input-import-json').click();
    });

    $('input-import-json').addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      readFileAsText(file)
        .then(function (text) {
          const imported = storage.parseImportedJson(text);
          state.works = imported.works;
          state.posts = imported.posts;
          persistWorks();
          persistPosts();
          renderAll();
          showToast('JSONを読込ました（作品 ' + state.works.length + '件 / 投稿 ' + state.posts.length + '件）', 'accent');
        })
        .catch(function (err) {
          showToast(err.message || 'JSONの読込に失敗しました', 'error');
        });
    });

    // CSVインポートモーダル
    $('btn-open-csv-modal').addEventListener('click', function () {
      openModal('modal-csv');
    });
    $('btn-empty-import-csv').addEventListener('click', function () {
      openModal('modal-csv');
    });

    $('input-csv-works').addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      $('btn-execute-csv-import').disabled = !file;
      $('csv-works-hint').textContent = file
        ? ('選択中: ' + file.name + ' (' + Math.round(file.size / 1024) + ' KB)')
        : 'UTF-8 CSVを選択してください（メモ内改行・\\rにも対応）';
    });

    $('btn-execute-csv-import').addEventListener('click', function () {
      const worksFile = $('input-csv-works').files && $('input-csv-works').files[0];
      const catsFile = $('input-csv-categories').files && $('input-csv-categories').files[0];
      if (!worksFile) return;

      const modeEl = document.querySelector('input[name="csv-mode"]:checked');
      const mode = modeEl ? modeEl.value : 'merge';

      Promise.all([
        readFileAsText(worksFile),
        catsFile ? readFileAsText(catsFile) : Promise.resolve('')
      ])
        .then(function (texts) {
          const incoming = csvMod.importWorksFromCsv(texts[0], texts[1]);
          if (incoming.length === 0) {
            throw new Error('有効な作品レコードが見つかりませんでした。');
          }
          if (state.works.length === 0 || mode === 'overwrite') {
            state.works = incoming;
            showToast(incoming.length + '件を取り込み、自動タグ付け＆分析しました', 'accent');
          } else {
            const res = csvMod.mergeWorks(state.works, incoming);
            state.works = res.works;
            showToast('マージ完了（新規 ' + res.added + '件 / 更新 ' + res.updated + '件）', 'accent');
          }
          persistWorks();
          closeModal('modal-csv');
          $('input-csv-works').value = '';
          $('input-csv-categories').value = '';
          $('btn-execute-csv-import').disabled = true;
          $('csv-works-hint').textContent = 'UTF-8 CSVを選択してください（メモ内改行・\\rにも対応）';
          renderAll();
        })
        .catch(function (err) {
          showToast(err.message || 'CSVの解析に失敗しました', 'error');
        });
    });

    // サンプル読込
    $('btn-load-sample').addEventListener('click', function () {
      state.works = csvMod.importWorksFromCsv(SAMPLE_CSV, '');
      persistWorks();
      renderAll();
      showToast('サンプル6件を読み込みました（CSV取込でいつでも上書きできます）', 'accent');
    });

    // 再分析
    $('btn-reanalyze').addEventListener('click', function () {
      if (state.works.length === 0) {
        showToast('先にCSVを取り込んでください', 'error');
        return;
      }
      let updated = 0;
      state.works.forEach(function (w) {
        if (!w.tagsEditedManually) {
          w.objectiveTags = adapters.extractObjectiveTags(w);
          w.emotionTags = (w.status === 'done' && w.note) ? adapters.extractEmotionTags(w.note) : [];
          updated++;
        }
      });
      persistWorks();
      renderAll();
      showToast('再分析しました（自動更新 ' + updated + '件）', 'accent');
    });

    // 気分セレクター
    $('target-mood-chips').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-target-mood]');
      if (!btn) return;
      const val = btn.getAttribute('data-target-mood');
      state.targetMood = (state.targetMood === val) ? '' : val;
      renderMoodChips();
      renderRecommendations();
    });

    $('rec-category-filter').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-cat]');
      if (!btn) return;
      state.recCategory = btn.getAttribute('data-cat');
      renderMoodChips();
      renderRecommendations();
    });

    $('btn-reset-mood').addEventListener('click', function () {
      state.targetMood = '';
      state.recCategory = 'すべて';
      renderMoodChips();
      renderRecommendations();
    });

    // 相関プロファイル
    $('corr-emotion-filter').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-corr-emo]');
      if (!btn) return;
      state.corrEmotionFilter = btn.getAttribute('data-corr-emo');
      state.corrExpanded = false;
      renderCorrelationSection();
    });

    $('btn-toggle-corr').addEventListener('click', function () {
      state.corrExpanded = !state.corrExpanded;
      renderCorrelationSection();
    });

    $('corr-ranking-list').addEventListener('click', function (e) {
      const card = e.target.closest('.corr-card');
      if (!card) return;
      state.activeObjTag = card.getAttribute('data-filter-obj') || '';
      state.activeEmoTag = card.getAttribute('data-filter-emo') || '';
      state.libStatus = 'done';
      state.libVisibleCount = 20;
      $('lib-filter-status').value = 'done';
      renderWorkList();
      $('library-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
      showToast('「' + state.activeObjTag + ' × ' + state.activeEmoTag + '」で絞り込みました');
    });

    // 作品一覧検索・フィルタ
    $('lib-search').addEventListener('input', function (e) {
      state.searchQuery = e.target.value;
      state.libVisibleCount = 20;
      renderWorkList();
    });
    $('btn-clear-search').addEventListener('click', function () {
      state.searchQuery = '';
      $('lib-search').value = '';
      renderWorkList();
    });
    $('lib-filter-cat').addEventListener('change', function (e) {
      state.libCategory = e.target.value;
      state.libVisibleCount = 20;
      renderWorkList();
    });
    $('lib-filter-status').addEventListener('change', function (e) {
      state.libStatus = e.target.value;
      state.libVisibleCount = 20;
      renderWorkList();
    });
    $('lib-sort').addEventListener('change', function (e) {
      state.libSort = e.target.value;
      renderWorkList();
    });
    $('btn-clear-tag-filter').addEventListener('click', function () {
      state.activeObjTag = '';
      state.activeEmoTag = '';
      renderWorkList();
    });
    $('btn-load-more-works').addEventListener('click', function () {
      state.libVisibleCount += 20;
      renderWorkList();
    });

    $('work-list').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-edit-work]');
      if (!btn) return;
      openEditModal(btn.getAttribute('data-edit-work'));
    });

    // タグ編集モーダル操作
    $('edit-obj-tags').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-remove-obj]');
      if (!btn) return;
      const idx = parseInt(btn.getAttribute('data-remove-obj'), 10);
      state.editingObjTags.splice(idx, 1);
      renderEditableTags();
    });
    $('edit-emo-tags').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-remove-emo]');
      if (!btn) return;
      const idx = parseInt(btn.getAttribute('data-remove-emo'), 10);
      state.editingEmoTags.splice(idx, 1);
      renderEditableTags();
    });
    $('quick-emo-palette').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-quick-emo]');
      if (!btn) return;
      const tag = btn.getAttribute('data-quick-emo');
      if (state.editingEmoTags.indexOf(tag) === -1) {
        state.editingEmoTags.push(tag);
        renderEditableTags();
      }
    });

    function addObjTagFromInput() {
      const val = $('input-add-obj-tag').value.trim();
      if (!val) return;
      if (state.editingObjTags.indexOf(val) === -1) {
        state.editingObjTags.push(val);
      }
      $('input-add-obj-tag').value = '';
      renderEditableTags();
    }

    function addEmoTagFromInput() {
      const val = $('input-add-emo-tag').value.trim();
      if (!val) return;
      if (state.editingEmoTags.indexOf(val) === -1) {
        state.editingEmoTags.push(val);
      }
      $('input-add-emo-tag').value = '';
      renderEditableTags();
    }

    $('btn-add-obj-tag').addEventListener('click', addObjTagFromInput);
    $('input-add-obj-tag').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        addObjTagFromInput();
      }
    });
    $('btn-add-emo-tag').addEventListener('click', addEmoTagFromInput);
    $('input-add-emo-tag').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        addEmoTagFromInput();
      }
    });

    $('btn-auto-retag-one').addEventListener('click', function () {
      const work = state.works.find(function (w) { return w.id === state.editingWorkId; });
      if (!work) return;
      state.editingObjTags = adapters.extractObjectiveTags(work);
      state.editingEmoTags = work.note ? adapters.extractEmotionTags(work.note) : [];
      renderEditableTags();
      showToast('自動タグ候補を再取得しました（保存で確定）');
    });

    $('btn-save-work-tags').addEventListener('click', saveEditedWorkTags);

    // モーダル閉じる（ボタン＆背景クリック）
    document.addEventListener('click', function (e) {
      const closeBtn = e.target.closest('[data-close-modal]');
      if (closeBtn) {
        closeModal(closeBtn.getAttribute('data-close-modal'));
        return;
      }
      if (e.target.classList && e.target.classList.contains('modal-backdrop')) {
        e.target.hidden = true;
      }
    });

    function syncPostCategoryFromWork(work) {
      if (!work) return;
      state.postCategory = CATEGORY_TO_POST_CAT[work.category] || 'other';
      document.querySelectorAll('#post-cat-selector .seg-btn').forEach(function (btn) {
        btn.classList.toggle('is-active', btn.getAttribute('data-post-cat') === state.postCategory);
      });
    }

    // タブ2：投稿フォーム（作品オートコンプリート）
    $('post-work-search').addEventListener('input', function (e) {
      const val = e.target.value;
      const trimmed = val.trim();
      const exactMatch = trimmed
        ? state.works.find(function (work) { return work.title === trimmed; })
        : null;

      if (exactMatch) {
        $('post-work-id').value = exactMatch.id;
        syncPostCategoryFromWork(exactMatch);
      } else {
        $('post-work-id').value = '';
      }
      $('btn-clear-post-work').hidden = !val;
      renderWorkSuggestions(val);
    });

    $('post-work-search').addEventListener('focus', function (e) {
      if (e.target.value.trim() && !$('post-work-id').value) {
        renderWorkSuggestions(e.target.value);
      }
    });

    $('post-work-suggest-list').addEventListener('click', function (e) {
      const item = e.target.closest('[data-suggest-id]');
      if (!item) return;
      const wid = item.getAttribute('data-suggest-id');
      const w = state.works.find(function (work) { return work.id === wid; });
      if (!w) return;

      $('post-work-id').value = w.id;
      $('post-work-search').value = w.title;
      $('btn-clear-post-work').hidden = false;
      $('post-work-suggest-list').hidden = true;
      $('post-work-search').setAttribute('aria-expanded', 'false');
      syncPostCategoryFromWork(w);
    });

    $('btn-clear-post-work').addEventListener('click', function () {
      $('post-work-id').value = '';
      $('post-work-search').value = '';
      $('btn-clear-post-work').hidden = true;
      $('post-work-suggest-list').hidden = true;
      $('post-work-search').setAttribute('aria-expanded', 'false');
    });

    document.addEventListener('click', function (e) {
      if (!e.target.closest('#post-work-autocomplete')) {
        $('post-work-suggest-list').hidden = true;
        $('post-work-search').setAttribute('aria-expanded', 'false');
      }
    });

    $('post-cat-selector').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-post-cat]');
      if (!btn) return;
      state.postCategory = btn.getAttribute('data-post-cat');
      document.querySelectorAll('#post-cat-selector .seg-btn').forEach(function (b) {
        b.classList.toggle('is-active', b === btn);
      });
    });

    $('post-body').addEventListener('input', function (e) {
      $('post-char-count').textContent = e.target.value.length + '字';
    });

    $('btn-insert-prompt-hint').addEventListener('click', function () {
      const ta = $('post-body');
      const hint = STARTER_HINTS[state.starterHintIdx % STARTER_HINTS.length];
      state.starterHintIdx += 1;
      ta.value = ta.value ? (ta.value.trimEnd() + '\n' + hint) : hint;
      ta.focus();
      $('post-char-count').textContent = ta.value.length + '字';
    });

    $('post-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const body = $('post-body').value.trim();
      if (!body) return;

      const workId = $('post-work-id').value || null;
      const linkedWork = workId ? state.works.find(function (w) { return w.id === workId; }) : null;
      const tags = adapters.extractEmotionTags(body);

      const post = {
        id: 'post_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        workId: workId,
        workTitle: linkedWork ? linkedWork.title : null,
        category: state.postCategory,
        body: body,
        tags: tags,
        createdAt: new Date().toISOString(),
        comments: []
      };

      // 差し替え可能な独立関数で仮想読者コメント2件を自動生成
      post.comments = adapters.generateReaderComments(post);

      state.posts.unshift(post);
      persistPosts();

      $('post-body').value = '';
      $('post-char-count').textContent = '0字';
      $('post-work-id').value = '';
      $('post-work-search').value = '';
      $('btn-clear-post-work').hidden = true;
      $('post-work-suggest-list').hidden = true;

      renderTimeline();
      showToast('投稿しました！仮想読者から2件のコメントが届きました', 'accent');
    });

    // タイムライン内アクション（削除・Phase 2・返信）
    $('timeline-list').addEventListener('click', function (e) {
      const delBtn = e.target.closest('[data-delete-post]');
      if (delBtn) {
        const pid = delBtn.getAttribute('data-delete-post');
        if (confirm('この投稿を削除しますか？')) {
          state.posts = state.posts.filter(function (p) { return p.id !== pid; });
          persistPosts();
          renderTimeline();
          showToast('投稿を削除しました');
        }
        return;
      }

      const phase2Btn = e.target.closest('[data-phase2-en]');
      if (phase2Btn) {
        showToast('英語添削・英訳チャレンジ機能は Phase 2（Gemini API連携）で追加予定です');
      }
    });

    $('timeline-list').addEventListener('submit', function (e) {
      const form = e.target.closest('[data-reply-form]');
      if (!form) return;
      e.preventDefault();
      const pid = form.getAttribute('data-reply-form');
      const ta = form.querySelector('textarea');
      const replyBody = ta.value.trim();
      if (!replyBody) return;

      const post = state.posts.find(function (p) { return p.id === pid; });
      if (!post) return;
      if (!Array.isArray(post.comments)) post.comments = [];

      post.comments.push({
        id: 'cmt_usr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        authorType: 'user',
        authorName: 'あなた',
        body: replyBody,
        createdAt: new Date().toISOString()
      });

      persistPosts();
      renderTimeline();
      showToast('返信を追加しました', 'accent');
    });
  }

  // ------------------------------------------------------------
  // 初期化
  // ------------------------------------------------------------
  function init() {
    state.works = storage.loadWorks();
    state.posts = storage.loadPosts();
    bindEvents();
    renderAll();
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
