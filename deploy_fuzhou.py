# -*- coding: utf-8 -*-
"""递归部署 mindufushengji/ 到 https://aidertech.cn/fuzhou/。

复用 myCompany/deploy_bricks.py 里的服务器地址与凭据，不重复写密码。
用法（Git Bash 需先设 MSYS_NO_PATHCONV=1）：
  python deploy_fuzhou.py [--force]
"""
import pathlib
import sys

sys.path.insert(0, r"D:\Users\Work\Trae\myCompany")
from deploy_bricks import HOST, USER, PASS, q, sh, md5_local  # noqa: E402

import paramiko  # noqa: E402

SRC = pathlib.Path(__file__).resolve().parent / "mindufushengji"
REMOTE = "/www/wwwroot/aidertech.cn/fuzhou"
URL = "https://aidertech.cn/fuzhou/"
SKIP_SUFFIX = (".bak", ".gz", ".tmp", ".orig", "~")


def log(m):
    print("[fuzhou] " + str(m), flush=True)


def main():
    force = "--force" in sys.argv
    if not SRC.is_dir():
        log("源目录不存在: %s" % SRC)
        raise SystemExit(1)

    files = sorted(p for p in SRC.rglob("*")
                   if p.is_file() and not p.name.endswith(SKIP_SUFFIX)
                   and not p.name.startswith("._"))
    total = sum(p.stat().st_size for p in files)
    log("待检查 %d 个文件, 共 %.1f MB -> %s" % (len(files), total / 1048576, REMOTE))

    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh.connect(HOST, username=USER, password=PASS, timeout=30)
    sftp = ssh.open_sftp()
    try:
        sh(ssh, "mkdir -p %s" % q(REMOTE))
        uploaded = 0
        skipped = 0
        for p in files:
            rel = p.relative_to(SRC).as_posix()
            rp = REMOTE + "/" + rel
            parent = rp.rsplit("/", 1)[0]
            if parent != REMOTE:
                sh(ssh, "mkdir -p %s" % q(parent))
                sh(ssh, "chmod 755 %s" % q(parent))
            if not force:
                o, _ = sh(ssh, "md5sum %s 2>/dev/null" % q(rp))
                remote_md5 = o.split()[0] if o else ""
                if remote_md5 == md5_local(p):
                    skipped += 1
                    continue
            sftp.put(str(p), rp)
            sh(ssh, "chmod 644 %s" % q(rp))
            if md5_local(p) != (sh(ssh, "md5sum %s" % q(rp))[0].split() or [""])[0]:
                log("✗ md5 校验失败: %s" % rel)
                raise SystemExit(1)
            uploaded += 1
            log("上传 %s (%.1f MB)" % (rel, p.stat().st_size / 1048576))

        sh(ssh, "chown -R www:www %s" % q(REMOTE))
        log("属主 www:www; 本次上传 %d, 跳过 %d" % (uploaded, skipped))
        o, _ = sh(ssh, "curl -sk -o /dev/null -w '%%{http_code} %%{size_download}bytes' %s" % q(URL))
        log("首页验证 %s -> %s" % (URL, o or "无响应"))
        for probe in ("js/app.js", "scenes/sanfang.html", "models/sanfang.glb",
                      "apps/diary.html", "images/ffa97673338527a4.jpg"):
            o, _ = sh(ssh, "curl -sk -o /dev/null -w '%%{http_code} %%{size_download}bytes' %s"
                      % q(URL + probe))
            log("资源验证 %s -> %s" % (probe, o or "无响应"))
    finally:
        sftp.close()
        ssh.close()
    log("完成")


if __name__ == "__main__":
    main()
