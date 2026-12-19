# -*- coding: utf-8 -*-
"""通过 GitHub REST API 推送仓库（本机 git https 直连被阻断）。

只推送 git ls-files 列出的文件；原始 415 MB 单文件已在 .gitignore 中排除。
"""
import base64
import json
import subprocess
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent
OWNER, REPO = "haierzld", "mindufushengji"
API = "https://api.github.com/repos/%s/%s" % (OWNER, REPO)
MSG = "闽都胜迹：拆分后的按需加载静态站点"

tok = subprocess.run(["gh", "auth", "token"], capture_output=True, text=True).stdout.strip()
if not tok:
    raise SystemExit("未登录 gh，请先 gh auth login")
S = requests.Session()
S.headers.update({"Authorization": "Bearer " + tok,
                  "Accept": "application/vnd.github+json",
                  "X-GitHub-Api-Version": "2022-11-28"})

names = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True).stdout
files = [n.decode("utf-8") for n in names.split(b"\0") if n]
print("[push] files:", len(files))

info = S.get(API, timeout=60).json()
print("[push] repo:", info.get("full_name"), "default:", info.get("default_branch"))

# 空仓库禁用 Git Database API：先用 Contents API 写入 README 建立首个提交
if S.get(API + "/git/ref/heads/main", timeout=60).status_code != 200:
    readme = (ROOT / "README.md").read_bytes()
    r0 = S.put(API + "/contents/README.md",
               json={"message": "init",
                     "content": base64.b64encode(readme).decode("ascii"),
                     "branch": "main"}, timeout=60)
    if r0.status_code not in (200, 201):
        raise SystemExit("初始提交失败: %s %s" % (r0.status_code, r0.text[:300]))
    print("[push] 初始提交完成")

def make_blob(path, data):
    r = S.post(API + "/git/blobs",
               json={"content": base64.b64encode(data).decode("ascii"),
                     "encoding": "base64"}, timeout=(30, 300))
    if r.status_code not in (200, 201):
        raise SystemExit("blob 失败 %s: %s %s" % (path, r.status_code, r.text[:300]))
    return r.json()["sha"]


tree = []
for i, rel in enumerate(files, 1):
    if rel == "mindufushengji/models/yantai.glb":
        # 61 MB 超过 API 上限：跳过原文件，只上传已生成的两个分块
        continue
    data = (ROOT / rel).read_bytes()
    tree.append({"path": rel, "mode": "100644", "type": "blob",
                 "sha": make_blob(rel, data)})
    if i % 20 == 0 or i == len(files):
        print("[push] blobs %d/%d  %.1f MB" %
              (i, len(files), sum((ROOT / f).stat().st_size for f in files[:i]) / 1048576),
              flush=True)

r = S.post(API + "/git/trees", json={"tree": tree}, timeout=120)
if r.status_code not in (200, 201):
    raise SystemExit("tree 失败: %s %s" % (r.status_code, r.text[:500]))
tree_sha = r.json()["sha"]

head = S.get(API + "/git/ref/heads/main", timeout=60).json()["object"]["sha"]
r = S.post(API + "/git/commits",
           json={"message": MSG, "tree": tree_sha, "parents": [head]}, timeout=120)
if r.status_code not in (200, 201):
    raise SystemExit("commit 失败: %s %s" % (r.status_code, r.text[:500]))
commit = r.json()
print("[push] commit:", commit["sha"][:12])

r = S.patch(API + "/git/refs/heads/main", json={"sha": commit["sha"]}, timeout=60)
if r.status_code not in (200, 201):
    raise SystemExit("ref 失败: %s %s" % (r.status_code, r.text[:500]))

print("[push] OK  https://github.com/%s/%s" % (OWNER, REPO))
