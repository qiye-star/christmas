import { beforeEach, describe, expect, it } from 'vitest';
import { giftConfig } from '../config/giftConfig';
import {
  APP_ERROR_CODES,
  STORAGE_KEYS,
  isSecretLetterUnlocked,
  readPersistedIslandState,
  useIslandStore,
  verifySecretAnswer,
} from './useIslandStore';
import type { WishLantern } from './useIslandStore';

const secretAnswers = giftConfig.letters.secretLetter.acceptedAnswers;

beforeEach(() => {
  useIslandStore.getState().resetAll();
  window.localStorage.clear();
});

describe('§5.1 giftConfig 配置完整性', () => {
  it('包含完整的收件人、跨年时间与树挂饰金句', () => {
    expect(giftConfig.recipient.nickname.length).toBeGreaterThan(0);
    expect(giftConfig.recipient.welcomeSubtitle.length).toBeGreaterThan(0);
    expect(Number.isNaN(Date.parse(giftConfig.newYearTargetIso))).toBe(false);

    expect(giftConfig.treeQuotes).toHaveLength(8);
    expect(new Set(giftConfig.treeQuotes.map((quote) => quote.id)).size).toBe(8);
    for (const quote of giftConfig.treeQuotes) {
      expect(quote.tag.length).toBeGreaterThan(0);
      expect(quote.text.length).toBeGreaterThan(0);
      expect(quote.color).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it('包含 4 张拍立得回忆与 2 首示例歌单', () => {
    expect(giftConfig.memories).toHaveLength(4);
    expect(new Set(giftConfig.memories.map((memory) => memory.id)).size).toBe(4);
    for (const memory of giftConfig.memories) {
      expect(memory.dateLabel.length).toBeGreaterThan(0);
      expect(memory.caption.length).toBeGreaterThan(0);
      expect(memory.backNote.length).toBeGreaterThan(0);
      expect(memory.gradient).toHaveLength(2);
    }

    expect(giftConfig.playlist).toHaveLength(2);
    for (const track of giftConfig.playlist) {
      expect(track.title.length).toBeGreaterThan(0);
      expect(track.artist.length).toBeGreaterThan(0);
      expect(['jingle', 'auld', 'starlight']).toContain(track.synthPreset);
    }
  });

  it('包含 1 段语音祝福与 10 条 2027 运势签', () => {
    expect(giftConfig.voiceMessage.title.length).toBeGreaterThan(0);
    expect(giftConfig.voiceMessage.durationLabel).toMatch(/^\d{2}:\d{2}$/);
    expect(giftConfig.voiceMessage.transcript.length).toBeGreaterThan(0);

    expect(giftConfig.fortunes).toHaveLength(10);
    expect(new Set(giftConfig.fortunes.map((fortune) => fortune.id)).size).toBe(10);
    for (const fortune of giftConfig.fortunes) {
      expect(['SSR', 'SR', 'R']).toContain(fortune.rarity);
      expect(fortune.poem.length).toBeGreaterThan(0);
      expect(fortune.luckyItem.length).toBeGreaterThan(0);
      expect(fortune.accentColor).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it('包含萌宠奶茶配置、4 张兑换券、两封信与 3 条种子愿望', () => {
    expect(['cat', 'shiba']).toContain(giftConfig.favoritePet.animal);
    expect(giftConfig.favoritePet.petName.length).toBeGreaterThan(0);
    expect(giftConfig.favoritePet.drinkLabel.length).toBeGreaterThan(0);
    expect(giftConfig.favoritePet.planetColor).toMatch(/^#[0-9A-Fa-f]{6}$/);

    expect(giftConfig.coupons).toHaveLength(4);
    expect(new Set(giftConfig.coupons.map((coupon) => coupon.id)).size).toBe(4);
    for (const coupon of giftConfig.coupons) {
      expect(coupon.title.length).toBeGreaterThan(0);
      expect(coupon.subtitle.length).toBeGreaterThan(0);
      expect(coupon.emoji.length).toBeGreaterThan(0);
      expect(coupon.validUntil.length).toBeGreaterThan(0);
    }

    expect(giftConfig.letters.openLetter.paragraphs.length).toBeGreaterThan(0);
    expect(giftConfig.letters.openLetter.signature.length).toBeGreaterThan(0);
    expect(giftConfig.letters.secretLetter.riddleQuestion.length).toBeGreaterThan(0);
    expect(giftConfig.letters.secretLetter.hint.length).toBeGreaterThan(0);
    expect(giftConfig.letters.secretLetter.acceptedAnswers.length).toBeGreaterThan(0);
    expect(giftConfig.letters.secretLetter.paragraphs.length).toBeGreaterThan(0);

    expect(giftConfig.seedWishes).toHaveLength(3);

    expect(giftConfig.travelerQuips).toHaveLength(6);
    for (const quip of giftConfig.travelerQuips) {
      expect(quip.length).toBeGreaterThan(0);
    }

    expect(giftConfig.hiddenBottle.title.length).toBeGreaterThan(0);
    expect(giftConfig.hiddenBottle.message.length).toBeGreaterThan(0);
    expect(giftConfig.hiddenBottle.bonusCouponTitle.length).toBeGreaterThan(0);

    expect(giftConfig.videos.memoriesUrl).toBe('/videos/memories-2026.mp4');
    expect(giftConfig.videos.finaleUrl).toBe('/videos/finale-2027.mp4');
  });
});

describe('§5.2 密信暗号与时间解锁', () => {
  it('空输入返回 SECRET_EMPTY，不匹配返回 SECRET_MISMATCH', () => {
    expect(verifySecretAnswer('', secretAnswers)).toEqual({
      ok: false,
      errorCode: 'SECRET_EMPTY',
    });
    expect(verifySecretAnswer('   ', secretAnswers)).toEqual({
      ok: false,
      errorCode: 'SECRET_EMPTY',
    });
    expect(verifySecretAnswer('这是一句完全不对的暗号', secretAnswers)).toEqual({
      ok: false,
      errorCode: 'SECRET_MISMATCH',
    });
  });

  it('暗号校验忽略大小写与首尾空格', () => {
    expect(verifySecretAnswer('  HAPPY NEW YEAR  ', secretAnswers)).toEqual({ ok: true });
    expect(verifySecretAnswer('  新年快乐  ', secretAnswers)).toEqual({ ok: true });
  });

  it('跨年时间之前保持锁定，到达零点自动解锁', () => {
    const targetMs = Date.parse(giftConfig.newYearTargetIso);
    const locked = { secretUnlocked: false, demoMidnightMode: false };

    expect(isSecretLetterUnlocked(locked, targetMs - 1)).toBe(false);
    expect(isSecretLetterUnlocked(locked, targetMs)).toBe(true);
  });

  it('手动解锁与零点演示模式均可提前解锁', () => {
    const targetMs = Date.parse(giftConfig.newYearTargetIso);

    expect(
      isSecretLetterUnlocked(
        { secretUnlocked: true, demoMidnightMode: false },
        targetMs - 1,
      ),
    ).toBe(true);
    expect(
      isSecretLetterUnlocked(
        { secretUnlocked: false, demoMidnightMode: true },
        targetMs - 1,
      ),
    ).toBe(true);
  });

  it('store 内方法同样遵守跨年时间规则并持久化手动解锁', () => {
    const targetMs = Date.parse(giftConfig.newYearTargetIso);
    expect(useIslandStore.getState().isSecretLetterUnlocked(targetMs - 1)).toBe(false);

    useIslandStore.getState().unlockSecret();

    expect(useIslandStore.getState().secretUnlocked).toBe(true);
    expect(useIslandStore.getState().isSecretLetterUnlocked(targetMs - 1)).toBe(true);
    expect(window.localStorage.getItem(STORAGE_KEYS.secret)).toBe('1');
  });

  it('错误码集合覆盖 spec 规定的 8 种情况', () => {
    expect(APP_ERROR_CODES).toHaveLength(8);
    expect(new Set(APP_ERROR_CODES).size).toBe(8);
    expect(APP_ERROR_CODES).toEqual(
      expect.arrayContaining([
        'WEBGL_UNSUPPORTED',
        'AUDIO_BLOCKED',
        'MOTION_DENIED',
        'SECRET_EMPTY',
        'SECRET_MISMATCH',
        'EXPORT_FAILED',
        'MODEL_LOAD_FAILED',
        'VIDEO_LOAD_FAILED',
      ]),
    );
  });
});

describe('§5.2 愿望、核销与探索持久化', () => {
  it('放飞愿望后写入 starlight_island_wishes_v1', () => {
    const wish = useIslandStore.getState().addWish({
      author: '  小满  ',
      text: '  2027 好运翻倍  ',
      color: '#FFD875',
    });

    expect(wish.id).toMatch(/^wish_/);
    expect(wish.author).toBe('小满');
    expect(wish.text).toBe('2027 好运翻倍');
    expect(wish.createdAt).toBeGreaterThan(0);
    expect(wish.seed).toBeGreaterThanOrEqual(0);
    expect(wish.seed).toBeLessThan(1_000_000);

    const raw = window.localStorage.getItem(STORAGE_KEYS.wishes);
    expect(raw).not.toBeNull();

    const stored = JSON.parse(raw as string) as WishLantern[];
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      id: wish.id,
      author: '小满',
      text: '2027 好运翻倍',
      color: '#FFD875',
    });
  });

  it('愿望可追加与删除，并同步本地存储', () => {
    const first = useIslandStore.getState().addWish({
      author: '小满',
      text: '第一盏灯',
      color: '#FFD875',
    });
    useIslandStore.getState().addWish({
      author: '守灯人',
      text: '第二盏灯',
      color: '#7CE7CF',
    });

    expect(readPersistedIslandState().wishes).toHaveLength(2);

    useIslandStore.getState().removeWish(first.id);
    expect(useIslandStore.getState().wishes).toHaveLength(1);

    const stored = JSON.parse(
      window.localStorage.getItem(STORAGE_KEYS.wishes) as string,
    ) as WishLantern[];
    expect(stored).toHaveLength(1);
    expect(stored[0].text).toBe('第二盏灯');
  });

  it('兑换券核销幂等并写入 starlight_island_redeemed_v1', () => {
    const couponId = giftConfig.coupons[0].id;

    useIslandStore.getState().redeemCoupon(couponId);
    useIslandStore.getState().redeemCoupon(couponId);

    expect(useIslandStore.getState().redeemedCouponIds).toEqual([couponId]);
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEYS.redeemed) as string)).toEqual([
      couponId,
    ]);
  });

  it('已探索地标去重并写入 starlight_island_visited_v1', () => {
    useIslandStore.getState().markVisited('tree');
    useIslandStore.getState().markVisited('tree');
    useIslandStore.getState().markVisited('observatory');

    expect(useIslandStore.getState().visitedLandmarks).toEqual(['tree', 'observatory']);
    expect(
      JSON.parse(window.localStorage.getItem(STORAGE_KEYS.visited) as string),
    ).toEqual(['tree', 'observatory']);
  });

  it('从本地存储恢复时清洗非法数据并去重', () => {
    const seededWish: WishLantern = {
      id: 'wish_seed',
      author: '种子',
      text: '从去年漂浮过来的愿望',
      color: '#FFD875',
      createdAt: 1_700_000_000_000,
      seed: 42,
    };

    window.localStorage.setItem(
      STORAGE_KEYS.wishes,
      JSON.stringify([seededWish, { broken: true }]),
    );
    window.localStorage.setItem(
      STORAGE_KEYS.redeemed,
      JSON.stringify(['coupon-a', 'coupon-a', 42]),
    );
    window.localStorage.setItem(STORAGE_KEYS.secret, '1');
    window.localStorage.setItem(
      STORAGE_KEYS.visited,
      JSON.stringify(['tree', 'tree', 'unknown-place']),
    );
    window.localStorage.setItem(STORAGE_KEYS.bottle, '1');

    useIslandStore.getState().hydrateFromStorage();

    const state = useIslandStore.getState();
    expect(state.wishes).toEqual([seededWish]);
    expect(state.redeemedCouponIds).toEqual(['coupon-a']);
    expect(state.secretUnlocked).toBe(true);
    expect(state.visitedLandmarks).toEqual(['tree']);
    expect(state.hiddenBottleFound).toBe(true);

    expect(readPersistedIslandState()).toMatchObject({
      wishes: [seededWish],
      redeemedCouponIds: ['coupon-a'],
      secretUnlocked: true,
      visitedLandmarks: ['tree'],
      hiddenBottleFound: true,
    });
  });

  it('resetAll 清空内存状态并移除五个存储键', () => {
    useIslandStore.getState().addWish({
      author: '小满',
      text: '临时愿望',
      color: '#FFD875',
    });
    useIslandStore.getState().redeemCoupon(giftConfig.coupons[0].id);
    useIslandStore.getState().unlockSecret();
    useIslandStore.getState().markVisited('cabin');
    useIslandStore.getState().discoverHiddenBottle();
    useIslandStore.getState().cycleWeatherMode();
    useIslandStore.getState().triggerTravelerQuip();
    useIslandStore.getState().setDemoMidnightMode(true);

    useIslandStore.getState().resetAll();

    const state = useIslandStore.getState();
    expect(state.wishes).toEqual([]);
    expect(state.redeemedCouponIds).toEqual([]);
    expect(state.secretUnlocked).toBe(false);
    expect(state.visitedLandmarks).toEqual([]);
    expect(state.hiddenBottleFound).toBe(false);
    expect(state.hiddenBottleModalOpen).toBe(false);
    expect(state.weatherMode).toBe('normal');
    expect(state.introDone).toBe(false);
    expect(state.travelerQuip).toBeNull();
    expect(state.demoMidnightMode).toBe(false);

    for (const key of Object.values(STORAGE_KEYS)) {
      expect(window.localStorage.getItem(key)).toBeNull();
    }
  });
});

describe('§4.1 三层隐藏彩蛋与角色互动状态', () => {
  it('发现海底漂流瓶后打开弹窗并持久化至 starlight_island_bottle_v1', () => {
    expect(STORAGE_KEYS.bottle).toBe('starlight_island_bottle_v1');
    expect(useIslandStore.getState().hiddenBottleFound).toBe(false);
    expect(useIslandStore.getState().hiddenBottleModalOpen).toBe(false);

    useIslandStore.getState().discoverHiddenBottle();

    expect(useIslandStore.getState().hiddenBottleFound).toBe(true);
    expect(useIslandStore.getState().hiddenBottleModalOpen).toBe(true);
    expect(window.localStorage.getItem(STORAGE_KEYS.bottle)).toBe('1');

    useIslandStore.getState().closeHiddenBottleModal();
    expect(useIslandStore.getState().hiddenBottleModalOpen).toBe(false);
    expect(useIslandStore.getState().hiddenBottleFound).toBe(true);
  });

  it('cycleWeatherMode 在三种全岛天象间循环切换', () => {
    expect(useIslandStore.getState().weatherMode).toBe('normal');

    useIslandStore.getState().cycleWeatherMode();
    expect(useIslandStore.getState().weatherMode).toBe('aurora_burst');

    useIslandStore.getState().cycleWeatherMode();
    expect(useIslandStore.getState().weatherMode).toBe('meteor_shower');

    useIslandStore.getState().cycleWeatherMode();
    expect(useIslandStore.getState().weatherMode).toBe('normal');
  });

  it('triggerTravelerQuip 随机产出吐槽气泡并可清空，markIntroDone 标记开场完成', () => {
    expect(useIslandStore.getState().travelerQuip).toBeNull();
    expect(useIslandStore.getState().introDone).toBe(false);

    useIslandStore.getState().triggerTravelerQuip();
    const first = useIslandStore.getState().travelerQuip;
    expect(first).not.toBeNull();
    expect(giftConfig.travelerQuips).toContain(first);
    expect(useIslandStore.getState().introDone).toBe(true);

    useIslandStore.getState().triggerTravelerQuip();
    const second = useIslandStore.getState().travelerQuip;
    expect(giftConfig.travelerQuips).toContain(second);
    expect(second).not.toBe(first);

    useIslandStore.getState().clearTravelerQuip();
    expect(useIslandStore.getState().travelerQuip).toBeNull();

    useIslandStore.getState().resetAll();
    expect(useIslandStore.getState().introDone).toBe(false);
    useIslandStore.getState().markIntroDone();
    expect(useIslandStore.getState().introDone).toBe(true);
  });
});
