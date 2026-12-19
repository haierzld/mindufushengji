# -*- coding: utf-8 -*-
"""把仓库中分块存放的 yantai.glb 还原为完整模型文件。"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CHUNKS = [ROOT / "mindufushengji" / "models" / "_chunks" / ("yantai.part%d" % i)
          for i in (1, 2)]
OUT = ROOT / "mindufushengji" / "models" / "yantai.glb"

data = b"".join(p.read_bytes() for p in CHUNKS)
OUT.write_bytes(data)
print("已还原 %s (%.1f MB)" % (OUT, len(data) / 1048576))
