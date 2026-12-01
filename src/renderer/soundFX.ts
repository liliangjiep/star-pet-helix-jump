declare const wx:
  | {
      createWebAudioContext?(): AudioContext;
    }
  | undefined;

/**
 * 纯 Web Audio API 合成的高解压反馈音效系统
 * 零外部音频资源，极小首包体积，支持连击升调音阶（Do-Re-Mi-Fa-Sol-La-Si-Do）
 * 兼容浏览器与微信小游戏 wx.createWebAudioContext()（禁止链式 connect）
 */
export class SoundFX {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    try {
      if (!this.ctx) {
        if (typeof wx !== 'undefined' && typeof wx.createWebAudioContext === 'function') {
          this.ctx = wx.createWebAudioContext();
        } else if (typeof window !== 'undefined') {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            this.ctx = new AudioCtx();
          }
        }
      }
      if (this.ctx && this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
        this.ctx.resume().catch(() => undefined);
      }
    } catch {
      return null;
    }
    return this.ctx;
  }

  private playTone(
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    durationSec: number,
    volume: number,
    delaySec = 0,
    linearRamp = false
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const startAt = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, startAt);
      if (endFreq !== startFreq) {
        if (linearRamp) {
          osc.frequency.linearRampToValueAtTime(endFreq, startAt + durationSec);
        } else {
          osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), startAt + durationSec);
        }
      }
      gain.gain.setValueAtTime(volume, startAt);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + durationSec);
      // 微信小游戏 WebAudioNode.connect() 部分基础库返回 undefined，严禁链式调用
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + durationSec + 0.01);
    } catch {
      // 忽略真机音频通道被抢占或未解锁异常
    }
  }

  /** 普通安全踏板弹跳：清脆 Q 弹音 */
  public playBounce(): void {
    this.playTone('sine', 290, 165, 0.09, 0.18);
  }

  /** 弹簧跳板：上扬弹性音 */
  public playSpring(): void {
    this.playTone('triangle', 240, 760, 0.2, 0.22);
  }

  /** 穿层连击：多巴胺升调音阶 */
  public playPass(combo: number): void {
    const scale = [523.25, 587.33, 659.25, 698.46, 783.99, 880.0, 987.77, 1046.5, 1174.66];
    const freq = scale[Math.min(scale.length - 1, Math.max(0, combo - 1))];
    this.playTone(combo >= 3 ? 'triangle' : 'sine', freq, freq * 1.08, 0.14, 0.2);
  }

  /** 火球 / 狂热砸碎整层：重低音 + 晶碎质感 */
  public playSmash(): void {
    this.playTone('sawtooth', 160, 48, 0.17, 0.24);
  }

  /** 护盾拾取 / 狂热触发 */
  public playPowerUp(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone('triangle', n, n, 0.14, 0.16, idx * 0.055);
    });
  }

  /** 通关胜利和弦 */
  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, idx) => {
      this.playTone('sine', n, n, 0.3, 0.18, idx * 0.07);
    });
  }

  /** 失败 / 碰危险块 */
  public playFail(): void {
    this.playTone('sawtooth', 220, 85, 0.29, 0.2, 0, true);
  }
}
