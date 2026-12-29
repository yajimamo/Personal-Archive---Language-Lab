/* ============================================================
   csv.js — RFC-4180準拠 CSVパーサー＆作品データ正規化
   - メモ内の \r / \n / \r\n 改行・ダブルクォートエスケープ・UTF-8 BOM に対応
   - category 欠損時は apiType から補完し、不明時は「その他」として扱う（元apiTypeは保持）
   - マージ／上書きインポート対応
   ============================================================ */

(function (global) {
  'use strict';

  const PAL = (global.PAL = global.PAL || {});

  const DEFAULT_CATEGORY_MAP = {
    book: '本',
    movie: '映画',
    tv: 'ドラマ'
  };

  /**
   * 文字列から安定したハッシュIDを生成（apiId欠損時用）
   */
  function simpleHash(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  /**
   * RFC-4180準拠CSVパーサー（CR単独改行 \r にも完全対応）
   * @param {string} rawText
   * @returns {Array<Object>}
   */
  function parseCsvToObjects(rawText) {
    if (!rawText) return [];
    let text = String(rawText);
    // UTF-8 BOM 除去
    if (text.charCodeAt(0) === 0xfeff) {
      text = text.slice(1);
    }

    const rows = [];
    let currentRow = [];
    let currentField = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];

      if (inQuotes) {
        if (ch === '"') {
          if (i + 1 < text.length && text[i + 1] === '"') {
            currentField += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else if (ch === '\r') {
          if (i + 1 < text.length && text[i + 1] === '\n') {
            i++;
          }
          currentField += '\n';
        } else {
          currentField += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          currentRow.push(currentField);
          currentField = '';
        } else if (ch === '\r' || ch === '\n') {
          if (ch === '\r' && i + 1 < text.length && text[i + 1] === '\n') {
            i++;
          }
          currentRow.push(currentField);
          if (currentRow.length > 1 || currentRow[0] !== '') {
            rows.push(currentRow);
          }
          currentRow = [];
          currentField = '';
        } else {
          currentField += ch;
        }
      }
    }

    // 最終行の取り込み
    if (currentField !== '' || currentRow.length > 0) {
      currentRow.push(currentField);
      if (currentRow.length > 1 || currentRow[0] !== '') {
        rows.push(currentRow);
      }
    }

    if (rows.length === 0) return [];

    const headers = rows[0].map(function (h) { return String(h || '').trim(); });
    const result = [];
    for (let r = 1; r < rows.length; r++) {
      const vals = rows[r];
      const obj = {};
      let hasValue = false;
      for (let c = 0; c < headers.length; c++) {
        const key = headers[c];
        if (!key) continue;
        const val = vals[c] !== undefined ? vals[c] : '';
        if (String(val).trim() !== '') hasValue = true;
        obj[key] = val;
      }
      if (hasValue) result.push(obj);
    }
    return result;
  }

  /**
   * categories.csv から { type: name } マップを生成
   */
  function buildCategoryMap(categoriesCsvText) {
    const map = Object.assign({}, DEFAULT_CATEGORY_MAP);
    if (!categoriesCsvText) return map;
    const rows = parseCsvToObjects(categoriesCsvText);
    rows.forEach(function (row) {
      const type = String(row.type || '').trim();
      const name = String(row.name || '').trim();
      if (type && name) {
        map[type] = name;
      }
    });
    return map;
  }

  /**
   * apiType / category の正規化
   * categoryが空の場合は apiType から補完し、それでも不明な場合は「その他」として扱う
   */
  function normalizeCategory(rawCategory, rawApiType, categoryMap) {
    const cat = String(rawCategory || '').trim();
    const apiType = String(rawApiType || 'none').trim() || 'none';
    if (cat === '本' || cat === '映画' || cat === 'ドラマ') {
      return cat;
    }
    if (cat && cat !== 'none') {
      return cat;
    }
    if (apiType !== 'none' && categoryMap && categoryMap[apiType]) {
      return categoryMap[apiType];
    }
    return 'その他';
  }

  /**
   * WorkレコードのID生成（apiIdがある場合は apiType + '_' + apiId、なければハッシュ）
   */
  function generateWorkId(title, category, apiType, apiId, author) {
    const cleanApiId = String(apiId || '').trim();
    const cleanApiType = String(apiType || 'none').trim() || 'none';
    if (cleanApiId) {
      return cleanApiType + '_' + cleanApiId;
    }
    return 'h_' + simpleHash([title, category, author || ''].join('|'));
  }

  /**
   * CSVテキストを正規化された Work 配列へ変換し、自動二重タグ付けを行う
   * @param {string} worksCsvText
   * @param {string} [categoriesCsvText]
   * @returns {Array<Object>}
   */
  function importWorksFromCsv(worksCsvText, categoriesCsvText) {
    const categoryMap = buildCategoryMap(categoriesCsvText);
    const rows = parseCsvToObjects(worksCsvText);
    const adapters = PAL.adapters;

    const works = [];
    const seenIds = {};

    rows.forEach(function (row) {
      const title = String(row.title || '').trim();
      if (!title) return;

      const note = String(row.note || '').replace(/\r\n?/g, '\n').trim();
      const rawApiType = String(row.apiType || 'none').trim() || 'none';
      const apiType = (rawApiType === 'book' || rawApiType === 'movie' || rawApiType === 'tv') ? rawApiType : 'none';
      const category = normalizeCategory(row.category, apiType, categoryMap);
      const apiId = String(row.apiId || '').trim() || null;
      const author = String(row.author || '').trim() || null;
      const dateLogged = String(row.dateLogged || '').trim() || '';
      const rawRate = parseFloat(row.rate);
      const rate = Number.isFinite(rawRate) ? Math.max(0, Math.min(5, rawRate)) : 0;
      const status = String(row.status || '').trim() === 'done' ? 'done' : 'notYet';

      let id = generateWorkId(title, category, apiType, apiId, author);
      if (seenIds[id]) {
        seenIds[id] += 1;
        id = id + '_' + seenIds[id];
      } else {
        seenIds[id] = 1;
      }

      const work = {
        id: id,
        title: title,
        note: note,
        category: category,
        dateLogged: dateLogged,
        rate: rate,
        status: status,
        apiId: apiId,
        author: author,
        apiType: apiType,
        objectiveTags: [],
        emotionTags: [],
        tagsEditedManually: false
      };

      work.objectiveTags = adapters.extractObjectiveTags(work);
      // 主観（感情）タグは done かつ note がある作品を対象に自動付与
      work.emotionTags = (work.status === 'done' && work.note)
        ? adapters.extractEmotionTags(work.note)
        : [];

      works.push(work);
    });

    return works;
  }

  /**
   * 既存作品と新規CSV取込結果をマージ
   * 既存の手動編集タグ（tagsEditedManually=true）は保持する
   */
  function mergeWorks(existingWorks, incomingWorks) {
    const byId = {};
    existingWorks.forEach(function (w) {
      byId[w.id] = w;
    });

    let added = 0;
    let updated = 0;

    incomingWorks.forEach(function (inc) {
      const prev = byId[inc.id];
      if (!prev) {
        byId[inc.id] = inc;
        added++;
      } else {
        const merged = Object.assign({}, prev, {
          title: inc.title,
          note: inc.note,
          category: inc.category,
          dateLogged: inc.dateLogged,
          rate: inc.rate,
          status: inc.status,
          apiId: inc.apiId,
          author: inc.author,
          apiType: inc.apiType
        });
        if (!prev.tagsEditedManually) {
          merged.objectiveTags = inc.objectiveTags;
          merged.emotionTags = inc.emotionTags;
        }
        byId[inc.id] = merged;
        updated++;
      }
    });

    return {
      works: Object.keys(byId).map(function (k) { return byId[k]; }),
      added: added,
      updated: updated
    };
  }

  PAL.csv = {
    parseCsvToObjects: parseCsvToObjects,
    buildCategoryMap: buildCategoryMap,
    importWorksFromCsv: importWorksFromCsv,
    mergeWorks: mergeWorks
  };
})(window);
