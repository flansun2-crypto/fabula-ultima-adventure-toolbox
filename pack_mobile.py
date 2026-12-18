#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把「最终物语 · 冒险工具箱」打包成一个可离线打开的单文件手机版 HTML。

它把 index.html 引用的 styles.css / room-gm.css / tavern.css / data.js / core.js / app.js /
room-gm.js 全部内联进一个 .html 里，所以只有一个文件：

  - 发到手机（微信 / QQ / 文件）后，用系统浏览器打开即可，不需要解压、不需要服务器；
  - 存档仍保存在打开它的那个浏览器本地（localStorage，键名不变）；
  - 只有单机功能；网团模式仍然需要 GM 用桌面端 room-server.js / 开团.cmd 开团。

用法（在本目录执行）：

    python pack_mobile.py                 # 输出到本目录 最终物语冒险工具箱-手机版.html
    python pack_mobile.py --out <路径>    # 输出到指定文件

本脚本只读取源文件、只写输出文件；不会改动 index.html / app.js 等源文件。
数据或代码更新后，重新运行本脚本即可得到新的手机版。
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
DEFAULT_OUT = APP_DIR / "最终物语冒险工具箱-手机版.html"

# 原版 index.html 的资源加载顺序；如果将来 index.html 改了，脚本会提示但仍按实际清单内联。
EXPECTED_CSS = ["styles.css", "room-gm.css", "tavern.css"]
EXPECTED_SCRIPTS = ["data.js", "core.js", "app.js", "room-gm.js"]

EXTRA_META = (
    '  <meta name="theme-color" content="#1f3a31">\n'
    '  <meta name="apple-mobile-web-app-capable" content="yes">\n'
    '  <meta name="apple-mobile-web-app-status-bar-style" content="default">\n'
    '  <meta name="apple-mobile-web-app-title" content="最终物语工具箱">\n'
    '  <meta name="mobile-web-app-capable" content="yes">\n'
)

BANNER = (
    "<!DOCTYPE html>\n"
    "<!-- 最终物语 · 冒险工具箱（手机单文件版）\n"
    "     由 pack_mobile.py 从 index.html + 样式表 + data.js + core.js + app.js + room-gm.* 内联生成。\n"
    "     请勿手改此文件；改源文件后重新运行 python pack_mobile.py。\n"
    "     存档保存在当前浏览器的本地存储中；换浏览器或清理数据前请在「数据与存档」导出备份。 -->"
)


def build_html() -> str:
    index_path = APP_DIR / "index.html"
    if not index_path.is_file():
        raise SystemExit(f"找不到 {index_path}，请在 冒险工具箱 目录里运行本脚本。")
    index = index_path.read_text(encoding="utf-8")

    css_files = re.findall(r'<link\s+rel="stylesheet"\s+href="([^"]+)"\s*/?>', index)
    script_files = re.findall(r'<script\s+src="([^"]+)"\s*></script>', index)
    if not css_files or not script_files:
        raise SystemExit("index.html 里没有找到样式表或脚本引用，无法打包。")
    if css_files != EXPECTED_CSS or script_files != EXPECTED_SCRIPTS:
        print(
            "提示：index.html 的资源清单与预期不同，仍按实际清单内联：\n"
            f"  CSS: {css_files}\n  脚本: {script_files}",
            file=sys.stderr,
        )

    for name in css_files + script_files:
        if not (APP_DIR / name).is_file():
            raise SystemExit(f"index.html 引用了不存在的文件：{name}")

    # 1) 去掉外链样式表 / 脚本标签
    html = re.sub(r'[ \t]*<link\s+rel="stylesheet"\s+href="[^"]+"\s*/?>\n?', "", index)
    html = re.sub(r'[ \t]*<script\s+src="[^"]+"\s*></script>\n?', "", html)

    # 2) 样式内联到 </head> 前
    css_parts = []
    for name in css_files:
        text = (APP_DIR / name).read_text(encoding="utf-8").strip()
        if "</style" in text.lower():
            raise SystemExit(f"{name} 里出现 </style，无法安全内联到 <style> 中。")
        css_parts.append(f"/* ===== {name} ===== */\n{text}")
    style = "  <style>\n" + "\n".join(css_parts) + "\n  </style>\n"
    if "</head>" not in html:
        raise SystemExit("index.html 里没有 </head>。")
    html = html.replace("</head>", style + "</head>", 1)

    # 3) 手机安装/主屏相关的 meta（不影响原功能）
    viewport = '  <meta name="viewport" content="width=device-width, initial-scale=1">\n'
    if viewport in html:
        html = html.replace(viewport, viewport + EXTRA_META, 1)
    else:
        html = html.replace("</head>", EXTRA_META + "</head>", 1)

    # 4) 脚本按原顺序内联到 </body> 前
    script_blocks = []
    for name in script_files:
        text = (APP_DIR / name).read_text(encoding="utf-8").strip()
        if "</script" in text.lower():
            # 保证脚本内容不会提前闭合 <script>；在 JS 字符串/正则里 <\/script 与原义一致。
            text = text.replace("</script", "<\\/script")
        script_blocks.append(f"<script>\n/* ===== {name} ===== */\n{text}\n</script>")
    if "</body>" not in html:
        raise SystemExit("index.html 里没有 </body>。")
    html = html.replace("</body>", "\n".join(script_blocks) + "\n</body>", 1)

    # 5) 文件头说明
    html = html.replace("<!DOCTYPE html>", BANNER, 1)

    # 6) 自检：不允许残留任何本地/远程外部资源引用（图标是 data: URI，允许）
    leftovers = re.findall(
        r'<(?:script|link|img|iframe|source|video|audio)\b[^>]*?(?:src|href)="(?!data:|#)[^"]*"',
        html,
        flags=re.IGNORECASE,
    )
    if leftovers:
        raise SystemExit("打包后仍有外部资源引用，无法离线使用：\n  " + "\n  ".join(leftovers))
    return html


def main() -> int:
    parser = argparse.ArgumentParser(description="生成单文件手机版 HTML（最终物语 · 冒险工具箱）")
    parser.add_argument("--out", default=str(DEFAULT_OUT), help="输出文件路径（默认：本目录 最终物语冒险工具箱-手机版.html）")
    args = parser.parse_args()
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    html = build_html()
    # newline="\n" 保证 Windows / macOS 上生成的内容一致，方便 diff 与校验。
    out_path.write_text(html, encoding="utf-8", newline="\n")
    size_kb = out_path.stat().st_size / 1024
    print(f"已生成手机单文件版：{out_path}")
    print(f"  大小约 {size_kb:.0f} KB；脚本 {len(re.findall(r'<script>', html))} 段，样式表已内联。")
    print("  打开方式：发到手机后用系统浏览器打开；存档保存在该浏览器本地。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
