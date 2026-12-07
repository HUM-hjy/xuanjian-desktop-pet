'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.XJQuotes = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const CHAR_QUOTES = {
    '李通崖': {
      tap: ['重海虽阔，立身惟稳。', '风起望月湖，且看潮落。', '道途悠远，急不得。'],
      switch: ['通崖在此，诸事可安。'],
      'pomo-start': ['定心一念，如岳不移。'],
      'pomo-end': ['一息功成，收气归元。'],
    },
    '李周巍': {
      tap: ['明煌之道，行则必至。', '枪锋所指，但问前程。', '莫负晨光，自当精进。'],
      switch: ['周巍候教。'],
      'pomo-start': ['心火不熄，寸阴当惜。'],
      'pomo-end': ['此番砺行，颇有进境。'],
    },
    '李清虹': {
      tap: ['危雀巡天，万象自明。', '衣甲可换，剑意不迁。', '莫扰我静观风向。'],
      switch: ['清虹至此。'],
      'pomo-start': ['敛翼凝神，一击必中。'],
      'pomo-end': ['风定云收，歇息片刻。'],
    },
    '李曦明': {
      tap: ['一灯照卷，万籁俱寂。', '谷风引火，明而不灼。', '案头事多，慢慢理清。'],
      switch: ['曦明见礼。'],
      'pomo-start': ['收心入静，如对青灯。'],
      'pomo-end': ['卷合茶温，暂歇一回。'],
    },
    '李曦峻': {
      tap: ['松岭有霜，其心愈坚。', '行事沉毅，方能守成。', '山风冷冽，正好清醒。'],
      switch: ['曦峻在此。'],
      'pomo-start': ['如临深涧，专注此局。'],
    },
    '李曦治': {
      tap: ['云衢路远，步步经营。', '凡事留三分余地，反得周全。'],
      switch: ['曦治在此。'],
    },
    '李尺泾': {
      tap: ['青穗在握，剑气自生。', '剑修之道，直前而已。', '今日剑意颇顺。'],
      switch: ['尺泾持剑而来。'],
      'pomo-start': ['一剑斩杂念，且专此程。'],
      'pomo-end': ['剑归匣中，可舒眉一叹。'],
    },
    '李玄锋': {
      tap: ['金庚煞锐，百折不回。', '罡弦未动，锋芒已成。'],
      switch: ['玄锋到。'],
    },
    '李玄宣': {
      tap: ['持盈保泰，不争一时之先。', '水满则溢，恰到好处最难。'],
      switch: ['玄宣在此守候。'],
    },
    '李项平': {
      tap: ['避死延生，谋而后动。', '退一步海阔，算周全再行。'],
      switch: ['项平见过。'],
    },
    '李渊蛟': {
      tap: ['行气吞灵，海岳可纳。', '潮声入耳，灵台清明。'],
      switch: ['渊蛟随侍一旁。'],
    },
    '陆江仙': {
      tap: ['明鉴映心，尘埃自落。', '沧溟浩渺，一鉴知秋。', '你今日气色尚可。'],
      switch: ['陆江仙在此。'],
      'pomo-start': ['镜水无波，最宜凝神。'],
      'pomo-end': ['鉴光微敛，且息片刻。'],
    },
    '崔决吟': {
      tap: ['清凤栖梧，不染俗尘。', '既在此案头，且听片刻风声。'],
      switch: ['决吟在此。'],
    },
    '卫悬因': {
      tap: ['玄楼高峙，因果自悬。', '观星测象，不如手头勤勉。'],
      switch: ['悬因在此。'],
    },
    '汀兰': {
      tap: ['水畔幽兰，不随波流。', '风过洲渚，心自恬淡。'],
      switch: ['汀兰见过。'],
    },
    '宁婉': {
      tap: ['秋湖静水，照见本心。', '莫急，茶还温着。'],
      switch: ['宁婉在此。'],
    },
    '尹歆雨': {
      tap: ['况雨微凉，正好静心。', '檐下听雨，不问纷扰。'],
      switch: ['歆雨在此。'],
    },
    '溪上翁': {
      tap: ['钓罢寒江雪，且看眼前人。', '老夫这钓竿，比你沉得住气。'],
      switch: ['溪上翁在此。'],
    },
    '宁迢宵': {
      tap: ['素夜星稀，正好推演一局。', '长夜虽沉，自有微光。'],
      switch: ['迢宵在此。'],
    },
    '刘长迭': {
      tap: ['远变之道，在通权达变。', '世事多变，唯守本真。'],
      switch: ['长迭到。'],
    },
    '堇莲': {
      tap: ['世事如棋，落子无悔。', '莲台静观，自有分寸。'],
      switch: ['堇莲在此。'],
    },
    '空衡': {
      tap: ['诸相皆空，一念自衡。', '莫起妄念，手头事自成。'],
      switch: ['空衡合十。'],
    },
    '迟步梓': {
      tap: ['行路虽缓，不坠青云之志。', '步步踏实，胜过虚浮。'],
      switch: ['步梓在此。'],
    },
    '白榕': {
      tap: ['古木有荫，静待花开。', '心静自然凉。'],
      switch: ['白榕在此。'],
    },
    '屠龙蹇': {
      tap: ['纵有蛟龙在前，亦敢拔剑一试。', '莫小看案头这些小事。'],
      switch: ['屠龙蹇到。'],
    },
    '李绛迁': {
      tap: ['绛迁在此，有事吩咐便是。', '稳扎稳打，方见真章。'],
      switch: ['绛迁在此。'],
    },
    '李绛淳': {
      tap: ['守一不移，日积月累自成气候。', '案头清净，正好做事。'],
      switch: ['绛淳在此。'],
    },
    '李木田': {
      tap: ['田亩生息，皆需耐心候时。', '一分耕耘，自有一分收成。'],
      switch: ['木田在此。'],
    },
  };

  const GENERIC = {
    tap: [
      '清风拂袖，且专眼前一事。',
      '莫急，一步一步皆作数。',
      '墨干笔稳，今日宜成事。',
      '案头长明，与君共勉。',
      '神完气足，不妨继续。',
    ],
    switch: [
      '{name}，已候于案头。',
      '{name}，请多指教。',
    ],
    'pomo-start': [
      '收束心神，一炷香工夫开始。',
      '屏息静气，此刻只管眼前事。',
    ],
    'pomo-end': [
      '此轮已毕，起身舒展一下筋骨吧。',
      '一炷香已尽，饮口茶歇息片刻。',
    ],
    'break-end': [
      '小憩已足，可再整衣冠续前程。',
      '气脉已顺，随时再起一轮。',
    ],
    agent: [
      '已为你召出 {agent}，请尽展所长。',
      '{agent} 已应召前来助阵。',
    ],
  };

  function greetingByHour(hour) {
    const h = Number.isFinite(Number(hour)) ? Number(hour) : new Date().getHours();
    if (h >= 5 && h < 9) return '晨光微熹，今日诸事顺遂。';
    if (h >= 9 && h < 12) return '日上中天，正好凝神治事。';
    if (h >= 12 && h < 14) return '午后易倦，不妨小憩半盏茶。';
    if (h >= 14 && h < 18) return '长日清和，手头进展如何？';
    if (h >= 18 && h < 22) return '暮色四合，案头灯火可亲。';
    return '夜深露重，早些收卷安歇。';
  }

  function pickFrom(pool, lastText) {
    if (!pool || !pool.length) return '';
    if (pool.length === 1) return pool[0];
    const filtered = lastText ? pool.filter((s) => s !== lastText) : pool;
    const src = filtered.length ? filtered : pool;
    return src[Math.floor(Math.random() * src.length)];
  }

  function pickQuote(charId, event, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    if (event === 'greeting') {
      return greetingByHour(o.hour);
    }
    const charName = o.charName || charId || '桌宠';
    const agentName = o.agentName || 'AI 助手';
    const perChar = CHAR_QUOTES[charId];
    let pool = perChar && Array.isArray(perChar[event]) ? perChar[event].slice() : [];
    if (!pool.length) {
      pool = Array.isArray(GENERIC[event]) ? GENERIC[event].slice() : GENERIC.tap.slice();
    } else if (event === 'tap' && GENERIC.tap.length) {
      pool.push(GENERIC.tap[0]);
    }
    const formatted = pool.map((s) =>
      String(s).replace(/\{name\}/g, charName).replace(/\{agent\}/g, agentName)
    );
    return pickFrom(formatted, o.lastText || '');
  }

  return {
    CHAR_QUOTES,
    GENERIC,
    pickQuote,
    greetingByHour,
  };
});
