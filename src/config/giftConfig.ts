/**
 * 单文件个性化配置中心（spec §5.1）。
 * 所有文案、媒体地址、歌单、运势、兑换券、信件与愿望种子均收口于此。
 * 默认内置一套完整中文示例数据，替换昵称/照片/语音/暗号即可送给朋友。
 */

import {
  INITIAL_RECIPIENT_NAME,
  INITIAL_SENDER_NAME,
  useProfileNamesStore,
} from '../state/useProfileNamesStore';

export interface GiftConfig {
  recipient: {
    nickname: string;
    welcomeSubtitle: string;
  };
  sender: {
    name: string;
  };
  newYearTargetIso: string; // 默认 "2027-01-01T00:00:00+08:00"
  treeQuotes: Array<{ id: string; tag: string; text: string; color: string }>;
  memories: Array<{
    id: string;
    imageUrl?: string;
    dateLabel: string;
    caption: string;
    backNote: string;
    gradient: [string, string];
  }>;
  playlist: Array<{
    id: string;
    title: string;
    artist: string;
    audioUrl?: string;
    synthPreset: 'jingle' | 'auld' | 'starlight';
  }>;
  voiceMessage: {
    title: string;
    durationLabel: string;
    audioUrl?: string;
    transcript: string;
  };
  fortunes: Array<{
    id: string;
    title: string;
    rarity: 'SSR' | 'SR' | 'R';
    poem: string;
    luckyItem: string;
    accentColor: string;
  }>;
  favoritePet: {
    animal: 'cat' | 'shiba';
    petName: string;
    drinkLabel: string;
    planetColor: string;
  };
  coupons: Array<{
    id: string;
    title: string;
    subtitle: string;
    emoji: string;
    validUntil: string;
  }>;
  letters: {
    openLetter: {
      title: string;
      paragraphs: string[];
      signature: string;
    };
    secretLetter: {
      title: string;
      riddleQuestion: string;
      acceptedAnswers: string[];
      hint: string;
      paragraphs: string[];
      signature: string;
    };
  };
  seedWishes: Array<{ id: string; author: string; text: string; color: string }>;
  travelerQuips: string[];
  hiddenBottle: {
    title: string;
    message: string;
    bonusCouponTitle: string;
  };
  videos: {
    memoriesUrl: string;
    finaleUrl: string;
  };
}

export const giftConfig: GiftConfig = {
  recipient: {
    nickname: INITIAL_RECIPIENT_NAME,
    welcomeSubtitle: '欢迎登岛，提灯的人。这里藏着 2027 的第一束光。',
  },
  sender: {
    name: INITIAL_SENDER_NAME,
  },

  newYearTargetIso: '2027-01-01T00:00:00+08:00',

  treeQuotes: [
    {
      id: 'quote-glow',
      tag: '友情',
      text: '你负责发光，我负责在台下鼓掌。',
      color: '#FFD875',
    },
    {
      id: 'quote-takeout',
      tag: '干饭',
      text: '新的一年，愿你的外卖永远比预计早到十分钟。',
      color: '#FF7EB3',
    },
    {
      id: 'quote-bloom',
      tag: '好运',
      text: '会开的花，早晚都会开；会来的好运，正在扫码进站。',
      color: '#4FFFB0',
    },
    {
      id: 'quote-brave',
      tag: '勇气',
      text: '怕什么前路漫漫，你可是连早八都打赢过的人。',
      color: '#B388FF',
    },
    {
      id: 'quote-rich',
      tag: '暴富',
      text: '愿你钱包鼓鼓，快乐不找零。',
      color: '#FFB347',
    },
    {
      id: 'quote-health',
      tag: '健康',
      text: '记得早点睡，梦里也要给自己盖好被子。',
      color: '#9EFFEB',
    },
    {
      id: 'quote-freedom',
      tag: '自由',
      text: '想去的远方，今年就出发；想见的人，今年就见面。',
      color: '#7CE7CF',
    },
    {
      id: 'quote-recharge',
      tag: '快乐',
      text: '如果生活偶尔卡顿，就重启一下，我在这儿给你递充电器。',
      color: '#FFD1DC',
    },
  ],

  memories: [
    {
      id: 'memory-first-snow',
      dateLabel: '2023 · 初雪那天',
      caption: '在便利店门口分一根烤肠，谁也没说冷。',
      backNote: '其实我记得，你把围巾分了我一半。',
      gradient: ['#FFB199', '#FF0844'],
    },
    {
      id: 'memory-summer-ride',
      dateLabel: '2024 · 盛夏夜骑',
      caption: '绕城一圈，只为找那家传说中不排队的烧烤。',
      backNote: '结果还是排了四十分钟，但笑到肚子疼。',
      gradient: ['#4FACFE', '#00F2FE'],
    },
    {
      id: 'memory-sea-flip',
      dateLabel: '2025 · 海边翻车',
      caption: '你教我看浪，我教会了浪怎么把我拍倒。',
      backNote: '你笑了整整三天，还把照片设成了聊天背景。',
      gradient: ['#43E97B', '#38F9D7'],
    },
    {
      id: 'memory-rehearsal',
      dateLabel: '2026 · 跨年彩排',
      caption: '提前对着烟花许愿，生怕零点太吵听不见。',
      backNote: '今年，我们把愿望正式交上去。',
      gradient: ['#A18CD1', '#FBC2EB'],
    },
  ],

  playlist: [
    {
      id: 'track-jingle',
      title: '冬日八音盒',
      artist: '星境自动演奏',
      synthPreset: 'jingle',
    },
    {
      id: 'track-auld',
      title: '零点以后',
      artist: '果冻海小乐队',
      synthPreset: 'auld',
    },
  ],

  voiceMessage: {
    title: '来自暖炉旁的一分钟',
    durationLabel: '01:12',
    transcript:
      '喂，听得到吗？外面风有点大，我躲进木屋里给你录这段。想说的其实不复杂：谢谢你今年也还在。新的一年不用太厉害，能好好吃饭、好好睡觉、偶尔想起我，就已经很好了。要是哪天觉得累了，就来岛上坐坐，炉子一直给你留着。',
  },

  fortunes: [
    {
      id: 'fortune-rice-king',
      title: '天选干饭王',
      rarity: 'SSR',
      poem: '一箸扫千军，外卖夜夜新。锅里常翻滚，体重不近身。',
      luckyItem: '超大号围裙',
      accentColor: '#FFD875',
    },
    {
      id: 'fortune-koi',
      title: '锦鲤附体',
      rarity: 'SSR',
      poem: '转发不转水，好运自己追。地铁有座位，抽奖必中杯。',
      luckyItem: '橙色小鱼干',
      accentColor: '#FFB347',
    },
    {
      id: 'fortune-wish-express',
      title: '愿望直达车',
      rarity: 'SSR',
      poem: '心事装上车，一站到星河。所求皆有应，所行皆有着。',
      luckyItem: '一张不排队的车票',
      accentColor: '#B388FF',
    },
    {
      id: 'fortune-sleep-champion',
      title: '早睡冠军',
      rarity: 'SR',
      poem: '十点半关灯，梦里数星星。闹钟响三遍，起床也轻盈。',
      luckyItem: '云朵眼罩',
      accentColor: '#9EFFEB',
    },
    {
      id: 'fortune-idea-fountain',
      title: '灵感喷泉',
      rarity: 'SR',
      poem: '洗澡有妙计，走路遇好题。键盘一敲下，方案自己齐。',
      luckyItem: '永远有墨的笔',
      accentColor: '#4FFFB0',
    },
    {
      id: 'fortune-social-lucky',
      title: '社交欧皇',
      rarity: 'SR',
      poem: '开口有人接，冷场从不来。群聊一发言，表情包成排。',
      luckyItem: '万能接话卡',
      accentColor: '#FF7EB3',
    },
    {
      id: 'fortune-weather-child',
      title: '天气之子',
      rarity: 'SR',
      poem: '出门云让路，回家雨刚停。晒被有太阳，拍照有晚星。',
      luckyItem: '折叠小晴伞',
      accentColor: '#7CE7CF',
    },
    {
      id: 'fortune-steady-happy',
      title: '稳稳的幸福',
      rarity: 'R',
      poem: '不求天天中大奖，只求顿顿有热汤。日子慢慢向前走，烦恼统统靠边站。',
      luckyItem: '保温杯里的热水',
      accentColor: '#FFD1DC',
    },
    {
      id: 'fortune-wallet-heal',
      title: '钱包回血',
      rarity: 'R',
      poem: '旧衣兜里摸出钱，购物车里等来券。该花就花别心疼，月底依旧有存款。',
      luckyItem: '缝在内衬的小红包',
      accentColor: '#FFE494',
    },
    {
      id: 'fortune-cat-dog',
      title: '猫狗双全',
      rarity: 'R',
      poem: '猫在窗台晒太阳，狗在门口摇尾巴。你在中间摊成饼，人间幸福不过如此。',
      luckyItem: '一袋分享装冻干',
      accentColor: '#FF8EC7',
    },
  ],

  favoritePet: {
    animal: 'cat',
    petName: '糯米',
    drinkLabel: '三分糖 · 草莓波波奶茶',
    planetColor: '#FF8EC7',
  },

  coupons: [
    {
      id: 'coupon-umbrella',
      title: '随叫随到券',
      subtitle: '心情下雨时，十分钟内在线撑伞。',
      emoji: '☔',
      validUntil: '2027-12-31',
    },
    {
      id: 'coupon-meal-buddy',
      title: '干饭搭子券',
      subtitle: '火锅、烧烤、炸鸡任选一家，我请。',
      emoji: '🍲',
      validUntil: '2027-12-31',
    },
    {
      id: 'coupon-late-talk',
      title: '废话接收券',
      subtitle: '深夜废话不限量，包听包回，绝不敷衍。',
      emoji: '📞',
      validUntil: '2027-12-31',
    },
    {
      id: 'coupon-travel',
      title: '旅行陪跑券',
      subtitle: '想去的地方，帮你查攻略、拍照、拎包。',
      emoji: '🎒',
      validUntil: '2027-12-31',
    },
  ],

  letters: {
    openLetter: {
      title: '写在登岛之前',
      paragraphs: [
        '如果你看到这封信，说明你已经提着灯，走到了这座小岛的入口。别紧张，这里没有关卡，也没有需要完成的任务，只有一些我想认真说给你听的话。',
        '认识你的这些年，我见过你意气风发的样子，也见过你垂头丧气的样子。很幸运的是，不管哪一种，你都愿意让我在场。朋友这两个字，放在我们身上，大概就是“不用解释也懂”。',
        '所以新的一年，我不祝你一帆风顺，因为那太不真实。我祝你遇到风浪的时候，记得自己会游泳；遇到好事的时候，记得第一时间来炫耀；遇到烂人的时候，记得你身后还站着一个我。',
        '岛上还有一封信，要等到零点之后，或者你答对我设的小暗号才能拆。别急着找答案，先好好看看沿途的灯。',
      ],
      signature: `—— 你的老朋友，${INITIAL_SENDER_NAME}`,
    },
    secretLetter: {
      title: '零点之后才能拆的信',
      riddleQuestion: '每年零点钟声响起时，我们说的第一句话是什么？',
      acceptedAnswers: ['新年快乐', 'Happy New Year', '新年快乐！', 'happy new year!'],
      hint: '答案就是每年零点那句最老套、但也最真诚的祝福，中英文都算。',
      paragraphs: [
        '恭喜你，答对了。也恭喜我们，又一起跨过了一年。',
        '有些话在白天说会显得矫情，所以我把它们藏在零点之后：谢谢你在我讲冷笑话时配合地笑，谢谢你记得我不吃香菜，谢谢你在我说“没事”的时候多问了一句“真的吗”。',
        '2027 年，愿你有说走就走的底气，也有随时停下来的权利。愿你被这个世界温柔以待，如果没有，就回来找我，我们一起对它不讲武德。',
        '最后一件事：不管以后我们各自走到哪里，这座岛上的灯，永远给你留一盏。',
      ],
      signature: `—— 零点后依然在线的 ${INITIAL_SENDER_NAME}`,
    },
  },

  seedWishes: [
    {
      id: 'seed-wish-gentle',
      author: INITIAL_RECIPIENT_NAME,
      text: '2027，少一点内耗，多一点好吃的。',
      color: '#FFD875',
    },
    {
      id: 'seed-wish-lucky',
      author: '守灯人',
      text: '愿你在每个普通的日子里，都能捡到一点小确幸。',
      color: '#7CE7CF',
    },
    {
      id: 'seed-wish-pet',
      author: '糯米',
      text: '喵。罐头。谢谢。',
      color: '#FF8EC7',
    },
  ],

  travelerQuips: [
    '走累了，待会儿该找你兑换一杯热奶茶！',
    '雪落下来啦，但愿你今年每天都有好心情~',
    '如果今天有点累，就让我替你提一会儿灯吧。',
    '偷偷告诉你，东岸海底好像藏着一只会发光的漂流瓶哦！',
    '别看我走得慢，我的脚印可是纯金限定的！',
    '2027 快到了，今年也请继续多多关照这位老朋友~',
  ],

  hiddenBottle: {
    title: '海底发光漂流瓶 · 隐藏冷笑话',
    message:
      '为什么雪人从来不跟朋友冷战？因为只要聊两句热乎的就先化了！恭喜你在果冻海深处捡到这枚彩蛋，祝你的 2027 像果冻一样 Q 弹又发光。',
    bonusCouponTitle: '隐藏加码券 · 免单热奶茶一杯（加倍芋圆版）',
  },

  videos: {
    memoriesUrl: '/videos/memories-2026.mp4',
    finaleUrl: '/videos/finale-2027.mp4',
  },
};

/** 同步后端 `.env` 配置的收件人/写信人名称到全局配置与响应式 Store。 */
export function applyRuntimeProfileNames(names?: {
  recipientName?: string;
  senderName?: string;
}): void {
  if (!names) return;
  const nextRecipient = names.recipientName?.trim();
  const nextSender = names.senderName?.trim();
  if (nextRecipient) {
    giftConfig.recipient.nickname = nextRecipient;
    if (giftConfig.seedWishes[0]) {
      giftConfig.seedWishes[0].author = nextRecipient;
    }
  }
  if (nextSender) {
    giftConfig.sender.name = nextSender;
    giftConfig.letters.openLetter.signature = `—— 你的老朋友，${nextSender}`;
    giftConfig.letters.secretLetter.signature = `—— 零点后依然在线的 ${nextSender}`;
  }
  useProfileNamesStore.getState().setNames({
    recipientName: nextRecipient,
    senderName: nextSender,
  });
}
