#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把「最终物语 · 冒险工具箱」的分享版 zip 重新打包。

用法（在本目录执行）：
    python _qa/pack-share.py

zip 结构：顶层目录「冒险工具箱/」，里面是 23 个运行 / 说明文件 + screenshots/ 下全部 png。
默认输出到上级目录：..\最终物语冒险工具箱-分享版.zip
"""
from __future__ import annotations

import sys
import zipfile
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent.parent
PARENT_DIR = APP_DIR.parent
OUT = PARENT_DIR / "最终物语冒险工具箱-分享版.zip"

FILES = [
    "开团-公网.cmd", "开团-局域网.cmd", "开团-樱花内网.cmd", "开团.cmd",
    "手机版使用说明.txt", "樱花内网开团说明.md",
    "最终物语冒险工具箱-手机版.html",
    "app.js", "core.js", "data.js", "index.html", "launcher.js",
    "LICENSE", "pack_mobile.py", "README.md",
    "room-gm.css", "room-gm.js", "room-server.js", "room.css",
    "styles.css", "table.html", "table.js", "tavern.css",
]


def main() -> int:
    shots = sorted((APP_DIR / "screenshots").glob("*.png"))
    if len(FILES) != 23:
        print("FILES 列表应为 23 个", file=sys.stderr)
        return 1
    missing = [f for f in FILES if not (APP_DIR / f).is_file()]
    if missing:
        print("缺少文件: " + ", ".join(missing), file=sys.stderr)
        return 1
    tmp = OUT.with_suffix(".zip.tmp")
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name in FILES:
            z.write(APP_DIR / name, "冒险工具箱/" + name)
        for p in shots:
            z.write(p, "冒险工具箱/screenshots/" + p.name)
    tmp.replace(OUT)
    print("out=%s items=%d (%d files + %d screenshots)" % (OUT, len(FILES) + len(shots), len(FILES), len(shots)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
