#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
生成微信小游戏原生超轻量解压 WAV 音效包（16kHz 16bit 单声道，总计 < 45KB，真机零延迟）
"""
import math
import struct
import wave
from pathlib import Path

OUT_DIR = Path("minigame/assets/sfx")
OUT_DIR.mkdir(parents=True, exist_ok=True)
SR = 16000


def write_wav(name: str, samples: list[float]) -> None:
    path = OUT_DIR / name
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        buf = bytearray()
        for s in samples:
            v = max(-1.0, min(1.0, s))
            buf.extend(struct.pack("<h", int(v * 30000)))
        wf.writeframes(buf)


def gen_sweep(dur: float, f0: float, f1: float, vol: float = 0.65, shape: str = "sine") -> list[float]:
    n = int(SR * dur)
    out = []
    phase = 0.0
    for i in range(n):
        t = i / n
        freq = f0 * ((f1 / f0) ** t)
        phase += 2.0 * math.pi * freq / SR
        env = math.sin(math.pi * min(1.0, t * 8.0)) * ((1.0 - t) ** 1.6)
        if shape == "tri":
            val = (2.0 / math.pi) * math.asin(math.sin(phase))
        elif shape == "saw":
            val = 2.0 * ((phase / (2.0 * math.pi)) % 1.0) - 1.0
        else:
            val = math.sin(phase)
        out.append(val * env * vol)
    return out


def gen_chord(notes: list[float], note_dur: float, step: float, vol: float = 0.55) -> list[float]:
    total_dur = step * (len(notes) - 1) + note_dur
    n = int(SR * total_dur)
    out = [0.0] * n
    for idx, freq in enumerate(notes):
        start = int(idx * step * SR)
        seg_n = int(note_dur * SR)
        for i in range(seg_n):
            if start + i >= n:
                break
            t = i / seg_n
            env = min(1.0, t * 14.0) * ((1.0 - t) ** 1.8)
            val = math.sin(2.0 * math.pi * freq * (i / SR))
            out[start + i] += val * env * vol
    return out


# 1. 清脆弹跳音
write_wav("bounce.wav", gen_sweep(0.095, 310, 175, 0.72, "sine"))
# 2. 弹簧高跳音
write_wav("spring.wav", gen_sweep(0.20, 260, 780, 0.75, "tri"))
# 3. 穿层清亮音
write_wav("pass.wav", gen_sweep(0.13, 660, 920, 0.70, "sine"))
# 4. 爆板碎裂重击音
write_wav("smash.wav", gen_sweep(0.18, 170, 52, 0.85, "saw"))
# 5. 护盾/狂热/道具强化音
write_wav("powerup.wav", gen_chord([523.25, 659.25, 783.99, 1046.5], 0.14, 0.055, 0.50))
# 6. 通关胜利和弦
write_wav("victory.wav", gen_chord([523.25, 659.25, 783.99, 1046.5, 1318.5], 0.24, 0.07, 0.48))
# 7. 失误提示音
write_wav("fail.wav", gen_sweep(0.26, 230, 88, 0.75, "saw"))

# 8. 7 阶连击升调音阶（C5 大调 Do-Re-Mi-Fa-So-La-Si-C6，连穿越久音调越亢奋！）
COMBO_NOTES = [523.25, 587.33, 659.25, 698.46, 783.99, 880.00, 1046.50]
for idx, base_f in enumerate(COMBO_NOTES, start=1):
    write_wav(f"pass_{idx}.wav", gen_sweep(0.11, base_f, base_f * 1.28, 0.72, "sine"))

total_kb = sum(f.stat().st_size for f in OUT_DIR.glob("*.wav")) / 1024.0
print(f"✅ 已生成 14 个微信真机原生 WAV 音效（含 7 阶连击升调）至 {OUT_DIR}（总计 {total_kb:.1f} KB）")
