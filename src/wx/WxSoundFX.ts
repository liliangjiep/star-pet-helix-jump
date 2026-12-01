/**
 * 微信小游戏原生音效播放器（基于 wx.createInnerAudioContext）
 * 真机零延迟、兼容 iOS/安卓，配合 minigame/assets/sfx/*.wav 使用
 */
declare const wx:
  | {
      createInnerAudioContext?(): {
        src: string;
        volume: number;
        play(): void;
        stop(): void;
        seek?(position: number): void;
        destroy(): void;
      };
    }
  | undefined;

export type WxSfxKey =
  | 'bounce'
  | 'spring'
  | 'pass'
  | 'pass_1'
  | 'pass_2'
  | 'pass_3'
  | 'pass_4'
  | 'pass_5'
  | 'pass_6'
  | 'pass_7'
  | 'smash'
  | 'powerup'
  | 'victory'
  | 'fail';

export class WxSoundFX {
  public enabled = true;
  private pool = new Map<WxSfxKey, { play(): void; stop(): void; seek?(p: number): void }>();

  constructor() {
    if (typeof wx === 'undefined' || !wx.createInnerAudioContext) return;
    const keys: WxSfxKey[] = [
      'bounce',
      'spring',
      'pass',
      'pass_1',
      'pass_2',
      'pass_3',
      'pass_4',
      'pass_5',
      'pass_6',
      'pass_7',
      'smash',
      'powerup',
      'victory',
      'fail'
    ];
    for (const k of keys) {
      try {
        const audio = wx.createInnerAudioContext();
        audio.src = `assets/sfx/${k}.wav`;
        audio.volume = k === 'bounce' ? 0.75 : 0.9;
        this.pool.set(k, audio);
      } catch {
        // ignore
      }
    }
  }

  /** 按当前连击数播放 7 阶递增音阶（Do -> Re -> Mi -> Fa -> So -> La -> HighDo） */
  public playPassCombo(combo: number): void {
    const step = Math.max(1, Math.min(7, combo));
    this.play(`pass_${step}` as WxSfxKey);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      for (const audio of this.pool.values()) {
        try {
          audio.stop();
        } catch {
          // ignore
        }
      }
    }
  }

  public play(key: WxSfxKey): void {
    if (!this.enabled) return;
    const audio = this.pool.get(key);
    if (!audio) return;
    try {
      audio.stop();
      audio.seek?.(0);
      audio.play();
    } catch {
      // ignore
    }
  }
}
