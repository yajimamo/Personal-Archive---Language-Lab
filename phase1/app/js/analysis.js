/* ============================================================
   analysis.js — 相関分析＆3枠レコメンドエンジン
   - status === "done" のデータから「客観タグ × 感情タグ」を集計
   - スマホ表示に適した上位ペアランキングを生成
   - 「なりたい気持ち」「種別」から3枠提案を算出
   ============================================================ */

(function (global) {
  'use strict';

  const PAL = (global.PAL = global.PAL || {});

  /**
   * 作品一覧から相関マトリクスと集計情報を構築
   * @param {Array<Object>} works
   */
  function buildCorrelationProfile(works) {
    const matrix = {};      // matrix[objTag][emoTag] = count
    const objTotals = {};   // done作品での各客観タグの出現数（感情タグ付き）
    const emoTotals = {};   // done作品での各感情タグの出現数
    const pairStats = {};   // "obj||emo" -> { count, rateSum, rateCount }

    let doneCount = 0;
    let doneWithEmoCount = 0;

    (works || []).forEach(function (w) {
      if (w.status !== 'done') return;
      doneCount++;
      const objTags = Array.isArray(w.objectiveTags) ? w.objectiveTags : [];
      const emoTags = Array.isArray(w.emotionTags) ? w.emotionTags : [];
      if (emoTags.length === 0) return;
      doneWithEmoCount++;

      objTags.forEach(function (ot) {
        objTotals[ot] = (objTotals[ot] || 0) + 1;
        if (!matrix[ot]) matrix[ot] = {};
      });

      emoTags.forEach(function (et) {
        emoTotals[et] = (emoTotals[et] || 0) + 1;
      });

      objTags.forEach(function (ot) {
        emoTags.forEach(function (et) {
          matrix[ot][et] = (matrix[ot][et] || 0) + 1;
          const key = ot + '||' + et;
          if (!pairStats[key]) {
            pairStats[key] = { objTag: ot, emoTag: et, count: 0, rateSum: 0, rateCount: 0 };
          }
          pairStats[key].count += 1;
          if (w.rate > 0) {
            pairStats[key].rateSum += w.rate;
            pairStats[key].rateCount += 1;
          }
        });
      });
    });

    const rankedPairs = Object.keys(pairStats)
      .map(function (key) {
        const s = pairStats[key];
        const objTotal = objTotals[s.objTag] || 1;
        return {
          objTag: s.objTag,
          emoTag: s.emoTag,
          count: s.count,
          shareInObj: Math.round((s.count / objTotal) * 100),
          avgRate: s.rateCount > 0 ? Math.round((s.rateSum / s.rateCount) * 10) / 10 : null
        };
      })
      .sort(function (a, b) {
        if (b.count !== a.count) return b.count - a.count;
        if (b.shareInObj !== a.shareInObj) return b.shareInObj - a.shareInObj;
        return (b.avgRate || 0) - (a.avgRate || 0);
      });

    return {
      matrix: matrix,
      objTotals: objTotals,
      emoTotals: emoTotals,
      rankedPairs: rankedPairs,
      doneCount: doneCount,
      doneWithEmoCount: doneWithEmoCount
    };
  }

  /**
   * 感想メモから読みやすい抜粋を作成
   */
  function makeExcerpt(note, maxLen) {
    const limit = maxLen || 92;
    if (!note) return '';
    const single = String(note).replace(/\s+/g, ' ').trim();
    if (single.length <= limit) return single;
    return single.slice(0, limit) + '…';
  }

  /**
   * カテゴリ一致判定
   */
  function matchesCategory(work, categoryFilter) {
    if (!categoryFilter || categoryFilter === 'すべて') return true;
    return work.category === categoryFilter;
  }

  /**
   * 気分セレクターに基づき3枠レコメンドを算出
   * @param {Array<Object>} works
   * @param {Object} profile - buildCorrelationProfile の戻り値
   * @param {Object} opts - { targetMood, category }
   */
  function getRecommendations(works, profile, opts) {
    const targetMood = opts && opts.targetMood ? opts.targetMood : '';
    const category = opts && opts.category ? opts.category : 'すべて';
    const effectiveMood = targetMood;

    const matrix = (profile && profile.matrix) || {};
    const filteredWorks = (works || []).filter(function (w) {
      return matchesCategory(w, category);
    });

    // ------------------------------------------------------------
    // 3：過去の名作（done）
    // ------------------------------------------------------------
    const donePool = filteredWorks.filter(function (w) { return w.status === 'done'; });
    let doneCandidates;

    if (effectiveMood) {
      doneCandidates = donePool
        .filter(function (w) {
          return Array.isArray(w.emotionTags) && w.emotionTags.indexOf(effectiveMood) !== -1;
        })
        .sort(function (a, b) {
          if (b.rate !== a.rate) return b.rate - a.rate;
          const bLen = (b.note || '').length;
          const aLen = (a.note || '').length;
          if (bLen !== aLen) return bLen - aLen;
          return (b.dateLogged || '').localeCompare(a.dateLogged || '');
        });
    } else {
      // 気分未選択時は高評価＋感想あり作品をピックアップ
      doneCandidates = donePool
        .filter(function (w) { return w.rate >= 4; })
        .sort(function (a, b) {
          if (b.rate !== a.rate) return b.rate - a.rate;
          return (b.dateLogged || '').localeCompare(a.dateLogged || '');
        });
    }

    const doneRecommendations = doneCandidates.slice(0, 3).map(function (w) {
      return {
        work: w,
        excerpt: makeExcerpt(w.note, 96),
        matchedMood: effectiveMood || null
      };
    });

    // ------------------------------------------------------------
    // 2：積読・ウィッシュリスト（notYet）
    //   score = sum( matrix[tag][targetEmotion] for tag in work.objectiveTags )
    // ------------------------------------------------------------
    const notYetPool = filteredWorks.filter(function (w) { return w.status === 'notYet'; });
    const scoredNotYet = notYetPool.map(function (w) {
      const objTags = Array.isArray(w.objectiveTags) ? w.objectiveTags : [];
      let score = 0;
      const breakdown = [];

      if (effectiveMood) {
        objTags.forEach(function (tag) {
          const val = (matrix[tag] && matrix[tag][effectiveMood]) ? matrix[tag][effectiveMood] : 0;
          if (val > 0) {
            score += val;
            breakdown.push({ tag: tag, val: val });
          }
        });
        breakdown.sort(function (a, b) { return b.val - a.val; });
      } else {
        // 未選択時は全体でよく読んでいる・満足度の高い客観タグとの合致度
        objTags.forEach(function (tag) {
          const val = (profile && profile.objTotals && profile.objTotals[tag]) ? profile.objTotals[tag] : 0;
          if (val > 0) {
            score += val;
            breakdown.push({ tag: tag, val: val });
          }
        });
        breakdown.sort(function (a, b) { return b.val - a.val; });
      }

      return {
        work: w,
        score: score,
        breakdown: breakdown
      };
    });

    scoredNotYet.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      const aHasMemo = (a.work.note || '').trim() ? 1 : 0;
      const bHasMemo = (b.work.note || '').trim() ? 1 : 0;
      if (bHasMemo !== aHasMemo) return bHasMemo - aHasMemo;
      return (b.work.dateLogged || '').localeCompare(a.work.dateLogged || '');
    });

    const notYetRecommendations = scoredNotYet
      .filter(function (item) { return effectiveMood ? item.score > 0 : true; })
      .slice(0, 3);

    // ------------------------------------------------------------
    // 1：新規ジャンル（新規開拓ヒント）
    // ------------------------------------------------------------
    const allObjTags = (PAL.adapters && PAL.adapters.ALL_OBJECTIVE_TAGS) || [];
    let topGenres = [];
    let exploreGenres = [];

    if (effectiveMood) {
      topGenres = Object.keys(matrix)
        .map(function (objTag) {
          return {
            tag: objTag,
            count: matrix[objTag][effectiveMood] || 0,
            total: (profile.objTotals && profile.objTotals[objTag]) || 0
          };
        })
        .filter(function (g) { return g.count > 0; })
        .sort(function (a, b) { return b.count - a.count; })
        .slice(0, 2);

      // まだ done が少ない（開拓余地のある）ジャンルを1つ添える
      exploreGenres = allObjTags
        .filter(function (tag) {
          const total = (profile.objTotals && profile.objTotals[tag]) || 0;
          return total <= 2;
        })
        .slice(0, 2);
    } else {
      topGenres = Object.keys(profile.objTotals || {})
        .map(function (objTag) {
          return { tag: objTag, count: profile.objTotals[objTag], total: profile.objTotals[objTag] };
        })
        .sort(function (a, b) { return b.count - a.count; })
        .slice(0, 2);

      exploreGenres = allObjTags
        .filter(function (tag) {
          return ((profile.objTotals && profile.objTotals[tag]) || 0) <= 2;
        })
        .slice(0, 2);
    }

    const switchTip = effectiveMood
      ? '「' + effectiveMood + '」を味わいたいときは、'
      : 'これまでの傾向から、';

    const newSlot = {
      effectiveMood: effectiveMood || null,
      switchTip: switchTip,
      topGenres: topGenres,
      exploreGenres: exploreGenres,
      category: category
    };

    return {
      effectiveMood: effectiveMood || null,
      done: doneRecommendations,
      notYet: notYetRecommendations,
      newSlot: newSlot
    };
  }

  PAL.analysis = {
    buildCorrelationProfile: buildCorrelationProfile,
    getRecommendations: getRecommendations,
    makeExcerpt: makeExcerpt
  };
})(window);
