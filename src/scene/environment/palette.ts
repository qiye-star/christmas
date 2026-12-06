/**
 * 双模式色彩 Token（spec §2.1）。
 *
 * 所有 Shader 与灯光都从同一份调色板取值，保证圣诞 / 跨年切换时
 * 天空、极光、果冻海、雪花与暖光完全同步过渡。
 */

import * as THREE from 'three';
import type { AtmosphereMode } from '../../state/useIslandStore';

export interface AtmospherePalette {
  skyTop: string;
  skyHorizon: string;
  auroraPrimary: string;
  auroraSecondary: string;
  jellyDeep: string;
  jellyShallow: string;
  jellySss: string;
  warmAccent: string;
  foam: string;
  snow: string;
  rock: string;
  abyss: string;
}

export const ATMOSPHERE_PALETTES: Record<AtmosphereMode, AtmospherePalette> = {
  christmas: {
    skyTop: '#090E23',
    skyHorizon: '#161D42',
    auroraPrimary: '#4FFFB0',
    auroraSecondary: '#B388FF',
    jellyDeep: '#0E3B5E',
    jellyShallow: '#39E5C9',
    jellySss: '#9EFFEB',
    warmAccent: '#FFB347',
    foam: '#E6FFFA',
    snow: '#F1F5FA',
    rock: '#465B7E',
    abyss: '#1A2542',
  },
  newyear: {
    skyTop: '#060814',
    skyHorizon: '#1B1438',
    auroraPrimary: '#FFD875',
    auroraSecondary: '#FF7EB3',
    jellyDeep: '#1E1848',
    jellyShallow: '#FF8EC7',
    jellySss: '#FFE494',
    warmAccent: '#FFD875',
    foam: '#FFE9F4',
    snow: '#F1F5FA',
    rock: '#465B7E',
    abyss: '#1A2542',
  },
};

export const ATMOSPHERE_TARGET: Record<AtmosphereMode, number> = {
  christmas: 0,
  newyear: 1,
};

/** 一组可逐帧阻尼插值的 THREE.Color，避免每帧 new。 */
export interface DampedPalette {
  mix: number;
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  auroraPrimary: THREE.Color;
  auroraSecondary: THREE.Color;
  jellyDeep: THREE.Color;
  jellyShallow: THREE.Color;
  jellySss: THREE.Color;
  warmAccent: THREE.Color;
  foam: THREE.Color;
}

export function createDampedPalette(): DampedPalette {
  const christmas = ATMOSPHERE_PALETTES.christmas;
  return {
    mix: 0,
    skyTop: new THREE.Color(christmas.skyTop),
    skyHorizon: new THREE.Color(christmas.skyHorizon),
    auroraPrimary: new THREE.Color(christmas.auroraPrimary),
    auroraSecondary: new THREE.Color(christmas.auroraSecondary),
    jellyDeep: new THREE.Color(christmas.jellyDeep),
    jellyShallow: new THREE.Color(christmas.jellyShallow),
    jellySss: new THREE.Color(christmas.jellySss),
    warmAccent: new THREE.Color(christmas.warmAccent),
    foam: new THREE.Color(christmas.foam),
  };
}

const A: AtmospherePalette = ATMOSPHERE_PALETTES.christmas;
const B: AtmospherePalette = ATMOSPHERE_PALETTES.newyear;
const COLOR_A = {
  skyTop: new THREE.Color(A.skyTop),
  skyHorizon: new THREE.Color(A.skyHorizon),
  auroraPrimary: new THREE.Color(A.auroraPrimary),
  auroraSecondary: new THREE.Color(A.auroraSecondary),
  jellyDeep: new THREE.Color(A.jellyDeep),
  jellyShallow: new THREE.Color(A.jellyShallow),
  jellySss: new THREE.Color(A.jellySss),
  warmAccent: new THREE.Color(A.warmAccent),
  foam: new THREE.Color(A.foam),
};
const COLOR_B = {
  skyTop: new THREE.Color(B.skyTop),
  skyHorizon: new THREE.Color(B.skyHorizon),
  auroraPrimary: new THREE.Color(B.auroraPrimary),
  auroraSecondary: new THREE.Color(B.auroraSecondary),
  jellyDeep: new THREE.Color(B.jellyDeep),
  jellyShallow: new THREE.Color(B.jellyShallow),
  jellySss: new THREE.Color(B.jellySss),
  warmAccent: new THREE.Color(B.warmAccent),
  foam: new THREE.Color(B.foam),
};

/**
 * 逐帧把 DampedPalette 推向目标模式。
 * 返回当前 mix，供 Shader 的 uAtmosphereMix 使用。
 */
export function dampPalette(
  palette: DampedPalette,
  mode: AtmosphereMode,
  delta: number,
  lambda = 1.8,
): number {
  const target = ATMOSPHERE_TARGET[mode];
  palette.mix = THREE.MathUtils.damp(palette.mix, target, lambda, delta);
  const mix = palette.mix;

  palette.skyTop.copy(COLOR_A.skyTop).lerp(COLOR_B.skyTop, mix);
  palette.skyHorizon.copy(COLOR_A.skyHorizon).lerp(COLOR_B.skyHorizon, mix);
  palette.auroraPrimary.copy(COLOR_A.auroraPrimary).lerp(COLOR_B.auroraPrimary, mix);
  palette.auroraSecondary.copy(COLOR_A.auroraSecondary).lerp(COLOR_B.auroraSecondary, mix);
  palette.jellyDeep.copy(COLOR_A.jellyDeep).lerp(COLOR_B.jellyDeep, mix);
  palette.jellyShallow.copy(COLOR_A.jellyShallow).lerp(COLOR_B.jellyShallow, mix);
  palette.jellySss.copy(COLOR_A.jellySss).lerp(COLOR_B.jellySss, mix);
  palette.warmAccent.copy(COLOR_A.warmAccent).lerp(COLOR_B.warmAccent, mix);
  palette.foam.copy(COLOR_A.foam).lerp(COLOR_B.foam, mix);

  return mix;
}
