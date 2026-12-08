/**
 * 🐾 萌宠乐园全屏剧场（T-08）。
 *
 * - 治愈冬日小窝 + 交互式插画萌宠「糯米」（戴圣诞围巾的软萌小猫/柴犬，可摸摸头、喂冻干、递热奶茶，
 *   带眨眼、开心眯眼、弹跳、爱心飘浮与俏皮气泡回应）；
 * - 好朋友专属兑换券卡包（`giftConfig.coupons` + 若已发现海底漂流瓶则自动亮出隐藏加码奶茶券）：
 *   点击核销弹出「已盖章 · 随时兑现」印章动画并持久化至 `localStorage`。
 */

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Coffee, Heart, Sparkles, Ticket } from 'lucide-react';
import { playCouponStampSfx, playPetHappySfx } from '../audio/theaterSfx';
import { giftConfig } from '../config/giftConfig';
import { useIslandStore } from '../state/useIslandStore';
import TheaterShell from './TheaterShell';

type PetMood = 'idle' | 'happy' | 'yum' | 'cozy';

export default function PetScene() {
  const redeemedCouponIds = useIslandStore((state) => state.redeemedCouponIds);
  const redeemCoupon = useIslandStore((state) => state.redeemCoupon);
  const hiddenBottleFound = useIslandStore((state) => state.hiddenBottleFound);

  const [mood, setMood] = useState<PetMood>('idle');
  const [affection, setAffection] = useState(3);
  const [petLine, setPetLine] = useState(
    `喵~ 我是${giftConfig.favoritePet.petName}，听说你是带着好心情登岛的！`,
  );
  const [heartBurst, setHeartBurst] = useState(0);

  const triggerInteraction = (nextMood: PetMood, line: string) => {
    setMood(nextMood);
    setPetLine(line);
    setAffection((prev) => Math.min(99, prev + 1));
    setHeartBurst((prev) => prev + 1);
    playPetHappySfx();
  };

  const handleRedeem = (couponId: string, title: string) => {
    if (redeemedCouponIds.includes(couponId)) return;
    redeemCoupon(couponId);
    playCouponStampSfx();
    setPetLine(`盖章成功！「${title}」已收进你口袋，记得随时找某人兑现哦~`);
  };

  const allCoupons = [
    ...giftConfig.coupons,
    ...(hiddenBottleFound
      ? [
          {
            id: 'coupon-hidden-bottle-bonus',
            title: giftConfig.hiddenBottle.bonusCouponTitle,
            subtitle: '来自果冻海深处漂流瓶的额外隐藏彩蛋！',
            emoji: '🧋',
            validUntil: '2027-12-31',
          },
        ]
      : []),
  ];

  const isHappy = mood !== 'idle';

  return (
    <TheaterShell
      ariaLabel="萌宠乐园全屏剧场"
      badge={`🐾 ${giftConfig.favoritePet.petName}的好感 +${affection}`}
      backgroundClassName="bg-[radial-gradient(circle_at_50%_12%,#311830_0%,#150E22_52%,#070A16_100%)]"
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3.5 overflow-y-auto px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-1">
        {/* 互动萌宠展示舞台 */}
        <div className="relative shrink-0 overflow-hidden rounded-[1.75rem] border border-pink-200/22 bg-black/32 px-4 py-4 text-center shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-2xl">
          {/* 漂浮爱心特效 */}
          <AnimatePresence>
            {heartBurst > 0 ? (
              <motion.div
                key={`hearts-${heartBurst}`}
                initial={{ opacity: 0, y: 10, scale: 0.7 }}
                animate={{ opacity: [0, 1, 0], y: -38, scale: 1.15 }}
                transition={{ duration: 0.95, ease: 'easeOut' }}
                className="pointer-events-none absolute left-1/2 top-14 -translate-x-1/2 text-lg"
              >
                💗 ✨ 💛
              </motion.div>
            ) : null}
          </AnimatePresence>

          {/* 拟物治愈冬日萌宠插画（直接点击即可摸摸头） */}
          <motion.button
            type="button"
            onClick={() =>
              triggerInteraction(
                'happy',
                `呼噜呼噜~ ${giftConfig.recipient.nickname}的手最暖和了，新年也请多来摸我！`,
              )
            }
            animate={
              mood === 'yum'
                ? { y: [0, -10, 0, -6, 0], scale: [1, 1.05, 1] }
                : mood === 'happy'
                  ? { rotate: [-3, 3, -2, 0] }
                  : { y: [0, -3, 0] }
            }
            transition={{ duration: mood === 'idle' ? 2.8 : 0.65, repeat: mood === 'idle' ? Infinity : 0 }}
            aria-label={`摸摸${giftConfig.favoritePet.petName}`}
            className="mx-auto block cursor-pointer focus:outline-none"
          >
            <svg viewBox="0 0 180 155" className="h-32 w-40 drop-shadow-[0_12px_24px_rgba(255,142,199,0.28)]">
              {/* 暖光垫子 */}
              <ellipse cx="90" cy="138" rx="64" ry="12" fill="rgba(255,180,218,0.2)" />
              {/* 左耳 & 右耳 */}
              <polygon points="48,54 38,16 74,36" fill="#FFF4EC" stroke="#F0D7C8" strokeWidth="2" />
              <polygon points="48,46 44,24 65,37" fill="#FFB3CE" />
              <polygon points="132,54 142,16 106,36" fill="#FFF4EC" stroke="#F0D7C8" strokeWidth="2" />
              <polygon points="132,46 136,24 115,37" fill="#FFB3CE" />
              {/* 圆润身子 */}
              <ellipse cx="90" cy="112" rx="44" ry="30" fill="#FFF5EE" />
              {/* 圆脑袋 */}
              <ellipse cx="90" cy="68" rx="48" ry="40" fill="#FFF8F2" />
              {/* 腮红 */}
              <ellipse cx="58" cy="76" rx="8" ry="4.5" fill="#FF98BE" opacity="0.55" />
              <ellipse cx="122" cy="76" rx="8" ry="4.5" fill="#FF98BE" opacity="0.55" />
              {/* 眼睛（互动时变成弯弯开心月牙眼） */}
              {isHappy ? (
                <>
                  <path d="M62 66 Q70 58 78 66" fill="none" stroke="#362238" strokeWidth="3.2" strokeLinecap="round" />
                  <path d="M102 66 Q110 58 118 66" fill="none" stroke="#362238" strokeWidth="3.2" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <circle cx="70" cy="65" r="5.5" fill="#322036" />
                  <circle cx="68.5" cy="63" r="2" fill="#FFFFFF" />
                  <circle cx="110" cy="65" r="5.5" fill="#322036" />
                  <circle cx="108.5" cy="63" r="2" fill="#FFFFFF" />
                </>
              )}
              {/* 粉鼻子与小猫嘴 */}
              <polygon points="87,74 93,74 90,78" fill="#FF85AE" />
              <path
                d="M82 81 Q86 86 90 80 Q94 86 98 81"
                fill="none"
                stroke="#4F3448"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              {/* 圣诞红金小围巾 */}
              <path
                d="M52 98 Q90 112 128 98 Q126 110 90 120 Q54 110 52 98 Z"
                fill="#D6416E"
              />
              <rect x="102" y="106" width="13" height="24" rx="5" fill="#D6416E" />
              <circle cx="90" cy="111" r="4.5" fill="#FFE082" />
            </svg>
          </motion.button>

          {/* 萌宠气泡 */}
          <p className="mx-auto mt-1 max-w-xs rounded-2xl border border-pink-200/20 bg-white/[0.06] px-3.5 py-2 text-xs leading-5 text-pink-50">
            {petLine}
          </p>

          {/* 3 个治愈互动按钮 */}
          <div className="mt-3 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() =>
                triggerInteraction('happy', '喵呜~ 被你顺毛顺到直接开机咕噜噜了！')
              }
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-pink-200/25 bg-pink-300/14 py-2 text-xs font-medium text-pink-100 transition hover:bg-pink-300/24 active:scale-95"
            >
              <Heart className="h-3.5 w-3.5 text-pink-300" />
              摸摸头
            </button>
            <button
              type="button"
              onClick={() =>
                triggerInteraction('yum', '咔嚓咔嚓！冻干真香，祝你 2027 吃嘛嘛香还不长肉！')
              }
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-amber-200/25 bg-amber-300/14 py-2 text-xs font-medium text-amber-100 transition hover:bg-amber-300/24 active:scale-95"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              喂冻干
            </button>
            <button
              type="button"
              onClick={() =>
                triggerInteraction(
                  'cozy',
                  `给你留了一杯「${giftConfig.favoritePet.drinkLabel}」，热乎的！`,
                )
              }
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-teal-200/25 bg-teal-300/14 py-2 text-xs font-medium text-teal-100 transition hover:bg-teal-300/24 active:scale-95"
            >
              <Coffee className="h-3.5 w-3.5 text-teal-300" />
              热奶茶
            </button>
          </div>
        </div>

        {/* 好朋友专属兑换券卡包 */}
        <div className="shrink-0 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-100">
              <Ticket className="h-4 w-4 text-amber-300" />
              <span>好朋友专属兑换券</span>
            </div>
            <span className="text-[0.65rem] text-slate-400">
              已核销 {redeemedCouponIds.length}/{allCoupons.length}
            </span>
          </div>

          {allCoupons.map((coupon) => {
            const redeemed = redeemedCouponIds.includes(coupon.id);
            return (
              <div
                key={coupon.id}
                className={`relative overflow-hidden rounded-2xl border p-3.5 transition ${
                  redeemed
                    ? 'border-emerald-300/35 bg-emerald-950/35'
                    : 'border-amber-200/28 bg-gradient-to-r from-[#1A142D]/88 to-[#27162C]/85'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-white/[0.06] text-xl">
                      {coupon.emoji}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white">{coupon.title}</p>
                      <p className="mt-0.5 text-[0.7rem] leading-5 text-slate-300/90">
                        {coupon.subtitle}
                      </p>
                      <p className="mt-1 text-[0.6rem] text-amber-200/65">
                        有效期至 {coupon.validUntil} · 随时截图生效
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={redeemed}
                    onClick={() => handleRedeem(coupon.id, coupon.title)}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-[0.68rem] font-semibold transition active:scale-95 ${
                      redeemed
                        ? 'inline-flex items-center gap-1 border border-emerald-300/45 bg-emerald-300/18 text-emerald-200'
                        : 'border border-amber-200/50 bg-amber-300/20 text-amber-100 hover:bg-amber-300/32'
                    }`}
                  >
                    {redeemed ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        已核销
                      </>
                    ) : (
                      '盖章领取'
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </TheaterShell>
  );
}
