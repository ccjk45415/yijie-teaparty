import type { BgThemePreset, ThinkingStrength } from './types';

export type SoundEventType = 'send' | 'replyDone' | 'toolCall' | 'click' | 'themeSwitch';

let sharedCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return null;
    if (!sharedCtx) sharedCtx = new Ctx();
    if (sharedCtx.state === 'suspended') {
      sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch (_) {
    return null;
  }
}

function playTone(
  ctx: AudioContext,
  opts: {
    freq: number;
    endFreq?: number;
    type?: OscillatorType;
    startOffset?: number;
    duration?: number;
    gain?: number;
    filterFreq?: number;
  }
) {
  const now = ctx.currentTime + (opts.startOffset || 0);
  const dur = opts.duration || 0.16;
  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();

  osc.type = opts.type || 'sine';
  osc.frequency.setValueAtTime(opts.freq, now);
  if (opts.endFreq && opts.endFreq !== opts.freq) {
    osc.frequency.exponentialRampToValueAtTime(opts.endFreq, now + dur);
  }

  const peak = opts.gain ?? 0.08;
  gainNode.gain.setValueAtTime(0.0001, now);
  gainNode.gain.linearRampToValueAtTime(peak, now + 0.012);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  if (opts.filterFreq) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(opts.filterFreq, now);
    osc.connect(filter);
    filter.connect(gainNode);
  } else {
    osc.connect(gainNode);
  }

  gainNode.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

/**
 * 按当前皮肤风格合成专属交互音效（零外部音频依赖）
 */
export function playSkinSound(
  theme: BgThemePreset | undefined,
  event: SoundEventType,
  enabled: boolean | undefined = true
) {
  if (enabled === false) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  const t: BgThemePreset = theme || 'aurora';

  // 🌌 星穹极光：清亮空灵的水晶玻璃谐波
  if (t === 'aurora') {
    if (event === 'send') {
      playTone(ctx, { freq: 587.33, endFreq: 880, type: 'sine', duration: 0.14, gain: 0.07 });
      playTone(ctx, { freq: 1174.66, type: 'triangle', startOffset: 0.04, duration: 0.16, gain: 0.035 });
    } else if (event === 'replyDone') {
      playTone(ctx, { freq: 659.25, type: 'sine', startOffset: 0, duration: 0.22, gain: 0.065 });
      playTone(ctx, { freq: 987.77, type: 'sine', startOffset: 0.08, duration: 0.26, gain: 0.055 });
      playTone(ctx, { freq: 1318.5, type: 'triangle', startOffset: 0.15, duration: 0.3, gain: 0.035 });
    } else if (event === 'toolCall') {
      playTone(ctx, { freq: 1046.5, endFreq: 1318.5, type: 'sine', duration: 0.09, gain: 0.04 });
    } else if (event === 'themeSwitch') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
        playTone(ctx, { freq: f, type: 'sine', startOffset: i * 0.065, duration: 0.28, gain: 0.055 })
      );
    } else {
      playTone(ctx, { freq: 880, endFreq: 1020, type: 'sine', duration: 0.06, gain: 0.035 });
    }
    return;
  }

  // ☀️ 晨曦白昼：苹果风清脆水滴 / 轻木琴
  if (t === 'daylight') {
    if (event === 'send') {
      playTone(ctx, { freq: 440, endFreq: 698.46, type: 'sine', duration: 0.11, gain: 0.075 });
    } else if (event === 'replyDone') {
      playTone(ctx, { freq: 523.25, type: 'sine', startOffset: 0, duration: 0.15, gain: 0.07 });
      playTone(ctx, { freq: 783.99, type: 'sine', startOffset: 0.07, duration: 0.2, gain: 0.065 });
    } else if (event === 'toolCall') {
      playTone(ctx, { freq: 740, endFreq: 880, type: 'sine', duration: 0.07, gain: 0.04 });
    } else if (event === 'themeSwitch') {
      [523.25, 659.25, 880].forEach((f, i) =>
        playTone(ctx, { freq: f, type: 'sine', startOffset: i * 0.06, duration: 0.18, gain: 0.065 })
      );
    } else {
      playTone(ctx, { freq: 660, endFreq: 760, type: 'sine', duration: 0.05, gain: 0.04 });
    }
    return;
  }

  // 🍵 暖灯茶馆：温润陶瓷轻碰 & 暖木马林巴
  if (t === 'teahouse') {
    if (event === 'send') {
      playTone(ctx, { freq: 392, endFreq: 493.88, type: 'triangle', duration: 0.16, gain: 0.075, filterFreq: 1400 });
    } else if (event === 'replyDone') {
      playTone(ctx, { freq: 392, type: 'triangle', startOffset: 0, duration: 0.24, gain: 0.07, filterFreq: 1600 });
      playTone(ctx, { freq: 493.88, type: 'triangle', startOffset: 0.09, duration: 0.28, gain: 0.06, filterFreq: 1600 });
      playTone(ctx, { freq: 587.33, type: 'sine', startOffset: 0.17, duration: 0.32, gain: 0.045 });
    } else if (event === 'toolCall') {
      playTone(ctx, { freq: 523.25, type: 'triangle', duration: 0.1, gain: 0.045, filterFreq: 1200 });
    } else if (event === 'themeSwitch') {
      [329.63, 392, 493.88, 659.25].forEach((f, i) =>
        playTone(ctx, { freq: f, type: 'triangle', startOffset: i * 0.08, duration: 0.3, gain: 0.06, filterFreq: 1500 })
      );
    } else {
      playTone(ctx, { freq: 440, type: 'triangle', duration: 0.06, gain: 0.04, filterFreq: 1200 });
    }
    return;
  }

  // 🌸 樱花幻境：日式五声音阶八音盒铃音
  if (t === 'sakura') {
    if (event === 'send') {
      playTone(ctx, { freq: 783.99, type: 'sine', startOffset: 0, duration: 0.18, gain: 0.06 });
      playTone(ctx, { freq: 1174.66, type: 'sine', startOffset: 0.05, duration: 0.22, gain: 0.045 });
    } else if (event === 'replyDone') {
      [783.99, 987.77, 1174.66, 1567.98].forEach((f, i) =>
        playTone(ctx, { freq: f, type: 'sine', startOffset: i * 0.06, duration: 0.28, gain: 0.048 })
      );
    } else if (event === 'toolCall') {
      playTone(ctx, { freq: 1318.5, type: 'sine', duration: 0.12, gain: 0.038 });
    } else if (event === 'themeSwitch') {
      [587.33, 659.25, 783.99, 987.77, 1174.66].forEach((f, i) =>
        playTone(ctx, { freq: f, type: 'sine', startOffset: i * 0.06, duration: 0.32, gain: 0.05 })
      );
    } else {
      playTone(ctx, { freq: 987.77, type: 'sine', duration: 0.08, gain: 0.035 });
    }
    return;
  }

  // ⚡ 深渊赛博：电子合成器科技脉冲
  if (t === 'cyber') {
    if (event === 'send') {
      playTone(ctx, { freq: 320, endFreq: 760, type: 'sawtooth', duration: 0.11, gain: 0.04, filterFreq: 1800 });
    } else if (event === 'replyDone') {
      playTone(ctx, { freq: 440, type: 'sawtooth', startOffset: 0, duration: 0.12, gain: 0.035, filterFreq: 1600 });
      playTone(ctx, { freq: 880, type: 'triangle', startOffset: 0.08, duration: 0.18, gain: 0.05 });
    } else if (event === 'toolCall') {
      playTone(ctx, { freq: 620, endFreq: 940, type: 'square', duration: 0.07, gain: 0.025, filterFreq: 1500 });
    } else if (event === 'themeSwitch') {
      [293.66, 440, 587.33, 880].forEach((f, i) =>
        playTone(ctx, { freq: f, type: 'sawtooth', startOffset: i * 0.055, duration: 0.18, gain: 0.035, filterFreq: 1900 })
      );
    } else {
      playTone(ctx, { freq: 520, endFreq: 680, type: 'triangle', duration: 0.05, gain: 0.035 });
    }
    return;
  }

  // 🖤 极简曜石：克制静音机械微触感
  if (event === 'send') {
    playTone(ctx, { freq: 240, endFreq: 310, type: 'triangle', duration: 0.07, gain: 0.06, filterFreq: 900 });
  } else if (event === 'replyDone') {
    playTone(ctx, { freq: 310, type: 'sine', startOffset: 0, duration: 0.1, gain: 0.055, filterFreq: 1000 });
    playTone(ctx, { freq: 420, type: 'sine', startOffset: 0.06, duration: 0.12, gain: 0.05, filterFreq: 1100 });
  } else if (event === 'toolCall') {
    playTone(ctx, { freq: 280, type: 'triangle', duration: 0.05, gain: 0.04, filterFreq: 800 });
  } else if (event === 'themeSwitch') {
    [220, 330, 440].forEach((f, i) =>
      playTone(ctx, { freq: f, type: 'sine', startOffset: i * 0.06, duration: 0.16, gain: 0.05, filterFreq: 1000 })
    );
  } else {
    playTone(ctx, { freq: 260, type: 'triangle', duration: 0.04, gain: 0.035, filterFreq: 800 });
  }
}

/**
 * 切换思考强度（关闭 / 低 / 中 / 高 / 超高）时的阶梯感皮肤专属音效
 * - minimal (关闭)：柔和下行熄火单音
 * - low     (低)：轻快一阶启动音
 * - medium  (中)：平衡二阶上扬双音
 * - high    (高)：饱满三阶充能和弦
 * - max     (超高)：满载四阶共鸣超频和弦
 */
export function playThinkingSound(
  theme: BgThemePreset | undefined,
  strength: ThinkingStrength,
  enabled: boolean | undefined = true
) {
  if (enabled === false) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  const t: BgThemePreset = theme || 'aurora';

  // 各皮肤的乐器音色与五级音阶定义
  const profiles: Record<
    BgThemePreset,
    {
      type: OscillatorType;
      overtone?: OscillatorType;
      filterFreq?: number;
      gain: number;
      // [关闭起点, 关闭终点, 低, 中1, 中2, 高1, 高2, 高3, 超高1, 超高2, 超高3, 超高4]
      off: [number, number];
      low: number[];
      medium: number[];
      high: number[];
      max: number[];
      stepDelay: number;
      dur: number;
    }
  > = {
    // 🌌 星穹极光：水晶玻璃风铃（空灵明亮）
    aurora: {
      type: 'sine',
      overtone: 'triangle',
      gain: 0.06,
      off: [523.25, 349.23],
      low: [523.25],
      medium: [587.33, 783.99],
      high: [659.25, 880, 1174.66],
      max: [523.25, 659.25, 987.77, 1318.5],
      stepDelay: 0.048,
      dur: 0.18,
    },
    // ☀️ 晨曦白昼：苹果风清脆水滴（短促干净）
    daylight: {
      type: 'sine',
      gain: 0.068,
      off: [587.33, 392],
      low: [523.25],
      medium: [587.33, 783.99],
      high: [659.25, 783.99, 1046.5],
      max: [523.25, 659.25, 783.99, 1046.5],
      stepDelay: 0.042,
      dur: 0.13,
    },
    // 🍵 暖灯茶馆：温润陶瓷 / 暖木马林巴
    teahouse: {
      type: 'triangle',
      filterFreq: 1500,
      gain: 0.072,
      off: [392, 293.66],
      low: [329.63],
      medium: [392, 493.88],
      high: [392, 493.88, 587.33],
      max: [329.63, 392, 493.88, 659.25],
      stepDelay: 0.055,
      dur: 0.2,
    },
    // 🌸 樱花幻境：日式五声音阶八音盒铃音
    sakura: {
      type: 'sine',
      overtone: 'sine',
      gain: 0.055,
      off: [783.99, 587.33],
      low: [659.25],
      medium: [783.99, 987.77],
      high: [783.99, 987.77, 1174.66],
      max: [659.25, 783.99, 987.77, 1567.98],
      stepDelay: 0.05,
      dur: 0.22,
    },
    // ⚡ 深渊赛博：电子合成器升压充能
    cyber: {
      type: 'sawtooth',
      overtone: 'triangle',
      filterFreq: 1900,
      gain: 0.036,
      off: [440, 220],
      low: [330],
      medium: [330, 495],
      high: [392, 587.33, 783.99],
      max: [293.66, 440, 659.25, 880],
      stepDelay: 0.04,
      dur: 0.14,
    },
    // 🖤 极简曜石：克制静音机械微触感
    obsidian: {
      type: 'triangle',
      filterFreq: 950,
      gain: 0.058,
      off: [280, 190],
      low: [240],
      medium: [260, 340],
      high: [280, 360, 440],
      max: [260, 330, 440, 520],
      stepDelay: 0.038,
      dur: 0.1,
    },
  };

  const p = profiles[t] || profiles.aurora;

  if (strength === 'minimal') {
    playTone(ctx, {
      freq: p.off[0],
      endFreq: p.off[1],
      type: p.type,
      duration: p.dur * 0.85,
      gain: p.gain * 0.85,
      filterFreq: p.filterFreq,
    });
    return;
  }

  const notes =
    strength === 'low' ? p.low : strength === 'medium' ? p.medium : strength === 'high' ? p.high : p.max;

  notes.forEach((f, idx) => {
    const isLastMax = strength === 'max' && idx === notes.length - 1;
    playTone(ctx, {
      freq: f,
      type: p.type,
      startOffset: idx * p.stepDelay,
      duration: isLastMax ? p.dur * 1.45 : p.dur,
      gain: isLastMax ? p.gain * 1.1 : p.gain,
      filterFreq: p.filterFreq,
    });
    if (p.overtone && (strength === 'high' || strength === 'max') && idx === notes.length - 1) {
      playTone(ctx, {
        freq: f * 2,
        type: p.overtone,
        startOffset: idx * p.stepDelay + 0.015,
        duration: p.dur * 1.3,
        gain: p.gain * 0.42,
        filterFreq: p.filterFreq,
      });
    }
  });
}
