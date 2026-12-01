#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
萌宠精灵自动抠透明底 & 三锚点对齐工具（严格遵循《皮肤系统美术契约 v1.1》）
功能：
1. 从四角采样背景色，泛洪去除纯色/绿幕背景（不误伤角色内部眼睛高光与浅色肚皮）
2. 自动绿幕溢色抑制（Chroma Despill）+ 边缘柔化去毛边
3. 严格缩放排版至 512×512 px 标准画布：
   - 脚底绝对切齐 Anchor_Contact y = 432 px
   - 水平居中 x = 256 px
   - 顶部留足 >= 32 px 安全出血边，适配 1.26x 狂热放大不裁边
4. 叠加统一 4px 深冷柔边 rgba(14, 19, 32, 0.55)，保证任意背景轮廓闭合率 100%
"""

import argparse
from collections import deque
from pathlib import Path
from PIL import Image, ImageFilter


def remove_background_flood(img: Image.Image) -> Image.Image:
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    # 采样四个角落计算平均背景色
    corners = [px[4, 4], px[w - 5, 4], px[4, h - 5], px[w - 5, h - 5]]
    bg_r = sum(c[0] for c in corners) / 4.0
    bg_g = sum(c[1] for c in corners) / 4.0
    bg_b = sum(c[2] for c in corners) / 4.0
    is_green_screen = bg_g > bg_r + 35 and bg_g > bg_b + 35

    def is_bg_pixel(r: int, g: int, b: int) -> bool:
        if is_green_screen:
            # 绿幕宽松判定：绿色显著高于红蓝通道
            return (g - max(r, b) > 36 and g > 85) or (
                abs(r - bg_r) + abs(g - bg_g) + abs(b - bg_b) < 120
            )
        return abs(r - bg_r) + abs(g - bg_g) + abs(b - bg_b) < 72

    visited = bytearray(w * h)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            idx = y * w + x
            if not visited[idx]:
                visited[idx] = 1
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            idx = y * w + x
            if not visited[idx]:
                visited[idx] = 1
                q.append((x, y))

    while q:
        x, y = q.popleft()
        r, g, b, a = px[x, y]
        if is_bg_pixel(r, g, b):
            px[x, y] = (r, g, b, 0)
            for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if 0 <= nx < w and 0 <= ny < h:
                    nidx = ny * w + nx
                    if not visited[nidx]:
                        visited[nidx] = 1
                        q.append((nx, ny))

    # 绿幕去溢色（Despill）与边缘羽化清理
    if is_green_screen:
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a == 0:
                    continue
                if g > max(r, b):
                    # 抑制边缘绿反光
                    excess = g - max(r, b)
                    if excess > 24:
                        new_a = max(0, int(a * max(0.0, 1.0 - (excess - 24) / 45.0)))
                        px[x, y] = (r, max(r, b), b, new_a)
                    else:
                        px[x, y] = (r, max(r, b), b, a)

    return rgba


def align_to_contract_canvas(cutout: Image.Image) -> Image.Image:
    # 轻微收缩 alpha 去除残留 1px 杂边
    alpha = cutout.getchannel("A")
    clean_alpha = alpha.point(lambda v: 0 if v < 40 else v)
    cutout.putalpha(clean_alpha)

    bbox = cutout.getbbox()
    if not bbox:
        raise RuntimeError("抠图后未检测到有效主体像素")

    cropped = cutout.crop(bbox)
    cw, ch = cropped.size

    # 按契约 v1.1 排版至 512x512：
    # - 脚底切齐 y = 432 px (Anchor_Contact)
    # - 顶部留足出血边（确保 1.26x 放大仍不越界）：静态高度控制在 336 px（y = 96 ~ 432），宽度 <= 320 px
    max_h = 336
    max_w = 320
    scale = min(max_w / cw, max_h / ch)
    new_w = max(1, int(round(cw * scale)))
    new_h = max(1, int(round(ch * scale)))

    resized = cropped.resize((new_w, new_h), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    paste_x = (512 - new_w) // 2
    paste_y = 432 - new_h
    canvas.paste(resized, (paste_x, paste_y), resized)

    # 叠加统一 4px 深冷柔边 rgba(14, 19, 32, 0.55)（满足浅色角色轮廓闭合率 100%）
    a_chan = canvas.getchannel("A")
    dilated = a_chan.filter(ImageFilter.MaxFilter(9))  # 约 4px 外扩
    soft_ring = dilated.filter(ImageFilter.GaussianBlur(1.5))
    outline_alpha = soft_ring.point(lambda v: int(v * 0.55))
    outline = Image.new("RGBA", (512, 512), (14, 19, 32, 0))
    outline.putalpha(outline_alpha)

    final_img = Image.alpha_composite(outline, canvas)
    return final_img


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()

    src = Image.open(args.input)
    cutout = remove_background_flood(src)
    aligned = align_to_contract_canvas(cutout)
    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    aligned.save(out_path, "PNG", optimize=True)
    print(f"✅ 已输出标准 512x512 透明锚点精灵：{out_path} ({out_path.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
