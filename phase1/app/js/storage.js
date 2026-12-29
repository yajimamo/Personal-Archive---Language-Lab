/* ============================================================
   storage.js — localStorage永続化 & JSON入出力
   基本設計書のキー仕様に準拠：
     - pal_works_v1（作品データ＋二重タグ）
     - pal_posts_v1（擬似投稿・コメントスレッド）
   ============================================================ */

(function (global) {
  'use strict';

  const PAL = (global.PAL = global.PAL || {});

  const WORKS_KEY = 'pal_works_v1';
  const POSTS_KEY = 'pal_posts_v1';

  function loadWorks() {
    try {
      const raw = global.localStorage.getItem(WORKS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.warn('Failed to load works from localStorage:', e);
      return [];
    }
  }

  function saveWorks(works) {
    try {
      global.localStorage.setItem(WORKS_KEY, JSON.stringify(works || []));
      return true;
    } catch (e) {
      console.warn('Failed to save works to localStorage:', e);
      return false;
    }
  }

  function loadPosts() {
    try {
      const raw = global.localStorage.getItem(POSTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.warn('Failed to load posts from localStorage:', e);
      return [];
    }
  }

  function savePosts(posts) {
    try {
      global.localStorage.setItem(POSTS_KEY, JSON.stringify(posts || []));
      return true;
    } catch (e) {
      console.warn('Failed to save posts to localStorage:', e);
      return false;
    }
  }

  /**
   * 全データをJSONファイルとしてダウンロード
   */
  function exportAllToJson(works, posts) {
    const payload = {
      app: 'Personal Archive & Language Lab',
      phase: 1,
      exportedAt: new Date().toISOString(),
      [WORKS_KEY]: works || [],
      [POSTS_KEY]: posts || []
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const now = new Date();
    const ymd = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0')
    ].join('');
    a.href = url;
    a.download = 'pal_backup_' + ymd + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /**
   * JSONテキストを検証・パースして works / posts を返す
   */
  function parseImportedJson(jsonText) {
    const data = JSON.parse(jsonText);
    if (!data || typeof data !== 'object') {
      throw new Error('JSONの形式が正しくありません。');
    }
    const works = Array.isArray(data[WORKS_KEY])
      ? data[WORKS_KEY]
      : (Array.isArray(data.works) ? data.works : null);
    const posts = Array.isArray(data[POSTS_KEY])
      ? data[POSTS_KEY]
      : (Array.isArray(data.posts) ? data.posts : null);

    if (works === null && posts === null) {
      throw new Error('作品データ（pal_works_v1）または投稿データ（pal_posts_v1）が見つかりません。');
    }

    return {
      works: works || [],
      posts: posts || []
    };
  }

  PAL.storage = {
    WORKS_KEY: WORKS_KEY,
    POSTS_KEY: POSTS_KEY,
    loadWorks: loadWorks,
    saveWorks: saveWorks,
    loadPosts: loadPosts,
    savePosts: savePosts,
    exportAllToJson: exportAllToJson,
    parseImportedJson: parseImportedJson
  };
})(window);
