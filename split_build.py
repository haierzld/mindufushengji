# -*- coding: utf-8 -*-
"""把「闽都胜迹完成版.html」拆成可部署的静态站点 mindufushengji/。

原则：首页 index.html 保持单页 SPA，但所有重资源（8 个三维沙盘、
日记/小游戏/地图、图片、音频、字体、three.js）全部外置并按需加载。
"""
import base64
import hashlib
import html as html_mod
import json
import re
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "闽都胜迹完成版.html"
OUT = HERE / "mindufushengji"

if OUT.exists():
    shutil.rmtree(OUT)
for d in ("css", "js", "images", "audio", "fonts", "models", "scenes", "apps"):
    (OUT / d).mkdir(parents=True, exist_ok=True)

lines = SRC.read_text(encoding="utf-8", errors="replace").splitlines(keepends=True)
print("[split] source lines:", len(lines))


def find(pred, start=0, end=None):
    end = len(lines) if end is None else end
    for i in range(start, end):
        if pred(lines[i]):
            return i
    raise RuntimeError("marker not found")


# ---------- 定位各区块（0-based） ----------
sdk_i = find(lambda s: "aps-sdk.v1.js" in s)
guard_i = find(lambda s: "data-aps-aigen-guard" in s)
style_i = find(lambda s: s.strip() == "<style>")
style_e = find(lambda s: s.strip() == "</style>", style_i)
map_i = find(lambda s: 'id="fzMap"' in s and "srcdoc=" in s)
map_e = find(lambda s: 'allow="fullscreen" loading="lazy"></iframe>' in s, map_i)
diary_i = find(lambda s: "__diaryEmbeddedB64" in s)
tang_i = find(lambda s: "__gameTanghuaB64" in s)
umb_i = find(lambda s: "__gameUmbrellaB64" in s)
model_i = find(lambda s: "var MODEL_HTML = {" in s)
model_e = find(lambda s: "function modelHtmlFor(id)" in s, model_i)
app_i = max(i for i in range(model_i) if lines[i].strip() == "<script>")
app_e = find(lambda s: s.strip() == "</script>", model_i)
patch_i = app_e + 1
patch_e = find(lambda s: s.strip().startswith("</script></body>"), patch_i)
ai_i = patch_e + 1
ai_e = find(lambda s: s.strip() == "</script>", ai_i)
diary_loader_i = diary_i + 1
diary_loader_e = find(lambda s: s.strip() == "</script>", diary_loader_i)
game_loader_i = find(lambda s: s.strip() == "<script>", umb_i + 1)
game_loader_e = find(lambda s: s.strip() == "</script>", game_loader_i)

print("[split] markers:", dict(sdk=sdk_i, style=(style_i, style_e), map=(map_i, map_e),
                               diary=diary_i, model=model_i, app=(app_i, app_e),
                               patch=(patch_i, patch_e), ai=(ai_i, ai_e)))

# ---------- 工具 ----------
MIME_EXT = {
    "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png",
    "image/webp": "webp", "image/gif": "gif", "image/svg+xml": "svg",
    "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav",
    "audio/ogg": "ogg", "font/woff2": "woff2", "font/woff": "woff",
    "application/font-woff2": "woff2",
}
DATA_URI_RE = re.compile(r"data:([a-zA-Z0-9+./-]+);base64,([A-Za-z0-9+/=]+)")
saved_assets = {}


def extract_uris(text, prefix):
    """把 data URI 换成外置文件路径；prefix 为从当前文件到站点根的相对前缀。"""
    def repl(m):
        mime, b64 = m.group(1), m.group(2)
        try:
            raw = base64.b64decode(b64)
        except Exception:
            return m.group(0)
        if not raw:
            return m.group(0)
        ext = MIME_EXT.get(mime.lower(), "bin")
        folder = ("images" if mime.startswith("image/") else
                  "audio" if mime.startswith("audio/") else
                  "fonts" if "font" in mime else "assets")
        name = hashlib.md5(raw).hexdigest()[:16] + "." + ext
        fp = OUT / folder / name
        if not fp.exists():
            fp.write_bytes(raw)
        saved_assets[folder] = saved_assets.get(folder, 0) + 1
        return prefix + folder + "/" + name
    return DATA_URI_RE.sub(repl, text)


def b64_script_to_file(line, out_name):
    m = re.search(r">([A-Za-z0-9+/=]+)</script>", line)
    if not m:
        raise RuntimeError("base64 script not recognized: " + line[:80])
    data = base64.b64decode(m.group(1))
    (OUT / "apps" / out_name).write_bytes(data)
    return len(data)


# ---------- 1. 导出内嵌应用 ----------
diary_size = b64_script_to_file(lines[diary_i], "diary.html")
tang_size = b64_script_to_file(lines[tang_i], "tanghua.html")
umb_size = b64_script_to_file(lines[umb_i], "umbrella.html")
print("[split] apps exported: diary %.1fMB, tanghua %.1fMB, umbrella %.1fMB"
      % (diary_size / 1048576, tang_size / 1048576, umb_size / 1048576))

# 地图 iframe srcdoc（跨多行）-> 独立文件
map_src = "".join(lines[map_i:map_e + 1])
m = re.search(r'srcdoc="(.*?)"\s+allow="fullscreen"', map_src, re.S)
if not m:
    raise RuntimeError("map srcdoc not found")
map_html = html_mod.unescape(m.group(1))
(OUT / "apps" / "map.html").write_text(map_html, encoding="utf-8")
map_line_new = ('        <iframe id="fzMap" title="福州交互地图" src="apps/map.html" '
                'allow="fullscreen" loading="lazy"></iframe>\n')

# 日记页读取入口参数（原为 srcdoc 注入 window.__DIARY_ENTRY__）
diary_path = OUT / "apps" / "diary.html"
d = diary_path.read_text(encoding="utf-8")
entry_script = ("<script>window.__DIARY_ENTRY__="
                "(new URLSearchParams(location.search).get('entry')||'');</script>\n")
pos = d.lower().find("</head>")
if pos < 0:
    raise RuntimeError("diary has no </head>")
d = d[:pos] + entry_script + d[pos:]
diary_path.write_text(extract_uris(d, "../"), encoding="utf-8")
for name in ("tanghua.html", "umbrella.html", "map.html"):
    p = OUT / "apps" / name
    p.write_text(extract_uris(p.read_text(encoding="utf-8"), "../"), encoding="utf-8")

# ---------- 2. 导出 8 个三维沙盘 ----------
scene_starts = []
for i in range(model_i, app_e):
    mm = re.match(r"\s*(\w+):\s*`<!DOCTYPE html>", lines[i])
    if mm:
        scene_starts.append((i, mm.group(1)))
scene_ends = [i for i in range(model_i, app_e)
              if lines[i].startswith("</body></html>`")]
assert len(scene_starts) == len(scene_ends) == 8, (len(scene_starts), len(scene_ends))


def unescape_template(s):
    return (s.replace("\\`", "`").replace("\\${", "${")
             .replace("\\/", "/").replace("\\\\", "\\"))


scene_map = {}
for k, (si, key) in enumerate(scene_starts):
    ei = scene_ends[k]
    body = (lines[si].split("`", 1)[1]
            + "".join(lines[si + 1:ei])
            + lines[ei].split("`", 1)[0])
    (OUT / "scenes" / (key + ".html")).write_text(
        unescape_template(body), encoding="utf-8")
    scene_map[key] = "scenes/" + key + ".html"
print("[split] scenes:", ", ".join(scene_map))

LIBS = {
    "three.min.js": None,
    "OrbitControls.js": None,
    "GLTFLoader.js": None,
}

# 与站点一致的宣纸米黄 / 朱砂配色下载进度条
PROGRESS_CSS = """<style id="loadProgressStyle">
#loading .load-card{width:min(420px,calc(100vw - 48px));padding:26px 28px;background:#FFF9F3;
  border:1px solid rgba(84,68,63,.14);border-radius:18px;box-shadow:0 8px 30px rgba(84,68,63,.10);
  text-align:center;}
#loading .load-title{font-size:16px;font-weight:800;color:#54443F;letter-spacing:2px;}
#loading .load-sub{margin-top:8px;font-size:12px;color:#8A756D;letter-spacing:1px;}
#loading .load-track{margin-top:18px;height:8px;border-radius:999px;
  background:rgba(84,68,63,.14);overflow:hidden;}
#loading .load-bar{height:100%;width:0;border-radius:999px;
  background:linear-gradient(90deg,#D9897E,#C4675A);transition:width .18s ease;}
#loading .load-meta{display:flex;justify-content:space-between;margin-top:10px;
  font-size:12px;color:#8A756D;letter-spacing:.5px;}
#loading.done{opacity:0;transition:opacity .4s ease;pointer-events:none;}
body.night #loading .load-card{background:#2a2721;border-color:rgba(198,164,116,.42);}
body.night #loading .load-title{color:#ecdfc6;}
body.night #loading .load-sub,body.night #loading .load-meta{color:#bda98c;}
</style>
"""
PROGRESS_HTML = """<div id="loading">
  <div class="load-card">
    <div class="load-title">闽都胜迹 · 三维沙盘</div>
    <div class="load-sub" id="loadSub">正在连接模型…</div>
    <div class="load-track"><div class="load-bar" id="loadBar"></div></div>
    <div class="load-meta"><span id="loadPct">0%</span><span id="loadSize">—</span></div>
  </div>
</div>
"""
PROGRESS_JS = """function __fmtMB(b){ return (b/1048576).toFixed(1); }
function __updateLoadProgress(p){
  var bar=document.getElementById('loadBar'), pct=document.getElementById('loadPct'),
      size=document.getElementById('loadSize'), sub=document.getElementById('loadSub');
  if(!bar) return;
  var loaded=(p&&p.loaded)||0, total=(p&&p.total)||0;
  if(total>0){
    var v=Math.min(100, loaded/total*100);
    bar.style.width=v.toFixed(1)+'%';
    pct.textContent=Math.round(v)+'%';
    size.textContent=__fmtMB(loaded)+' / '+__fmtMB(total)+' MB';
  }else{
    bar.style.width='12%';
    pct.textContent='…';
    size.textContent=__fmtMB(loaded)+' MB';
  }
  if(sub) sub.textContent='正在下载三维模型…';
}
function __finishLoad(el){
  var bar=document.getElementById('loadBar'), pct=document.getElementById('loadPct');
  if(bar) bar.style.width='100%';
  if(pct) pct.textContent='100%';
  var sub=document.getElementById('loadSub'); if(sub) sub.textContent='场景就绪';
  el.classList.add('done');
  setTimeout(function(){ el.remove(); }, 420);
}
function __failLoad(el){
  if(!el) return;
  el.classList.add('failed');
  var bar=document.getElementById('loadBar'); if(bar) bar.style.background='#C4675A';
}
"""

for key, rel in scene_map.items():
    p = OUT / "scenes" / (key + ".html")
    t = p.read_text(encoding="utf-8").replace("<\\/script>", "</script>")

    # 模型 base64 -> .glb
    mm = re.search(r'<script>window\.__MODEL_B64="([A-Za-z0-9+/=]+)";</script>', t)
    if not mm:
        raise RuntimeError("model b64 not found in " + key)
    raw = base64.b64decode(mm.group(1))
    (OUT / "models" / (key + ".glb")).write_bytes(raw)
    t = t[:mm.start()] + t[mm.end():]

    # 三份公共库只保留一份
    for name in LIBS:
        base = name[:-3] if name.endswith(".js") else name
        pat = re.compile(r"<script>/\*\s*" + re.escape(base) + r"[^*]*\*/.*?</script>", re.S)
        def repl_lib(m, name=name):
            content = m.group(0)[len("<script>"):-len("</script>")]
            if LIBS[name] is None:
                LIBS[name] = content
            return '<script src="../js/%s"></script>' % name
        t, n = pat.subn(repl_lib, t)
        if n == 0:
            raise RuntimeError("lib %s not found in %s" % (name, key))

    # 模型改为按需 fetch，回调体原样保留
    t = t.replace('const MODEL_B64 = window.__MODEL_B64 || "";', "const MODEL_B64 = true;")
    old = "parse(b64ToBuf(MODEL_B64), '', "
    if old not in t:
        raise RuntimeError("GLTF parse call not found in " + key)
    t = t.replace(old, "load('../models/%s.glb', " % key)

    # 下载进度条：配色沿用站点宣纸米黄 + 朱砂（#D9897E / #C4675A）
    t = t.replace("</head>", PROGRESS_CSS + "</head>", 1)
    t = re.sub(r"<body[^>]*>", lambda m: m.group(0) + PROGRESS_HTML, t, count=1)
    load_call = "new THREE.GLTFLoader().load('../models/%s.glb', " % key
    if load_call not in t:
        raise RuntimeError("load call not found in " + key)
    t = t.replace(load_call, PROGRESS_JS + load_call, 1)
    marker = "}, err => {\n  const el = document.getElementById('loading');"
    if marker not in t:
        raise RuntimeError("load callback tail not found in " + key)
    t = t.replace(marker,
                  "}, p => { __updateLoadProgress(p); }, err => {\n"
                  "  __failLoad(document.getElementById('loading'));\n"
                  "  const el = document.getElementById('loading');", 1)
    if "if (loadingEl) loadingEl.remove();" in t:
        t = t.replace("if (loadingEl) loadingEl.remove();",
                      "if (loadingEl) __finishLoad(loadingEl);", 1)
    elif "document.getElementById('loading').remove();" in t:
        t = t.replace("document.getElementById('loading').remove();",
                      "__finishLoad(document.getElementById('loading'));", 1)
    else:
        raise RuntimeError("loading remove call not found in " + key)

    p.write_text(extract_uris(t, "../"), encoding="utf-8")

for name, content in LIBS.items():
    if content is None:
        raise RuntimeError("lib missing: " + name)
    (OUT / "js" / name).write_text(content, encoding="utf-8")
print("[split] models: %.1f MB total"
      % (sum(p.stat().st_size for p in (OUT / "models").glob("*.glb")) / 1048576))

# ---------- 3. 主样式 ----------
css = "".join(lines[style_i + 1:style_e])
(OUT / "css" / "main.css").write_text(extract_uris(css, "../"), encoding="utf-8")

# ---------- 4. 主程序 js/app.js ----------
map_js = ("var MODEL_HTML = {\n"
          + ",\n".join("  %s: '%s'" % (k, v) for k, v in scene_map.items())
          + "\n};\n"
          + "function modelHtmlFor(id){ return MODEL_HTML[id] || null; }\n")
app_parts = []
for i in range(app_i + 1, app_e):
    if i == model_i:
        app_parts.append(map_js)
    if model_i <= i <= model_e:
        continue
    app_parts.append(lines[i])
app_js = "".join(app_parts)

# 3D 入口：srcdoc -> src（按需加载场景页）
old_open = """  var src = MODEL_SRC[site.id];
  /* 内嵌优先：直接把模型 HTML 放进 iframe srcdoc，自包含不依赖外部文件 */
  var modelHtml = modelHtmlFor(site.id);
  if(modelHtml){
    if(fr.dataset.site !== site.id){ fr.removeAttribute('src'); fr.srcdoc = modelHtml; fr.dataset.site = site.id; }"""
new_open = """  var sceneUrl = modelHtmlFor(site.id);
  if(sceneUrl){
    if(fr.dataset.site !== site.id){ fr.removeAttribute('srcdoc'); fr.src = sceneUrl; fr.dataset.site = site.id; }"""
if old_open not in app_js:
    raise RuntimeError("open3D block not found")
app_js = app_js.replace(old_open, new_open)
app_js = app_js.replace(
    "if(src){ $('s3dNew').href = src; $('s3dNew').style.display = 'inline-flex'; }",
    "if(sceneUrl){ $('s3dNew').href = sceneUrl; $('s3dNew').style.display = 'inline-flex'; }")
new_src_map = "var MODEL_SRC = {" + ",".join(
    "%s:'%s'" % (k, v) for k, v in scene_map.items()) + "};"
app_js, n = re.subn(r"var\s+MODEL_SRC\s*=\s*\{.*?\};", new_src_map,
                    app_js, count=1, flags=re.S)
if n != 1:
    raise RuntimeError("MODEL_SRC map not found")
app_js_out = extract_uris(app_js, "")
(OUT / "js" / "app.js").write_text(app_js_out, encoding="utf-8")

# ---------- 4b. 加载背景：用本景点图片轮播，缺图回退首页福州主图 ----------
m_sites = re.search(r"var SITES = (\[.*?\]);\n", app_js_out, re.S)
site_imgs = {}
if m_sites:
    for s in json.loads(m_sites.group(1)):
        pics = [s.get("cover", "")] + [pt.get("scene", "") for pt in s.get("points", [])]
        site_imgs[s["id"]] = [u for u in dict.fromkeys(pics) if u]
FALLBACK_BG = "../images/6a568daf713b8ffa.png"  # 首页「福州古厝日落实景」
LOAD_BG_CSS = """<style id="loadBgStyle">
#loading .load-bg{position:absolute;inset:0;overflow:hidden;z-index:0;}
#loading .load-slide{position:absolute;inset:0;background-size:cover;background-position:center;
  opacity:0;transition:opacity .9s ease;transform:scale(1.03);}
#loading .load-slide.on{opacity:1;}
#loading .load-bg::after{content:"";position:absolute;inset:0;
  background:linear-gradient(180deg,rgba(247,239,230,.28),rgba(231,220,200,.62));}
#loading .load-card{position:relative;z-index:1;}
</style>
"""
LOAD_BG_JS = """<script>
(function(){
  var s=document.querySelectorAll('#loadBg .load-slide');
  if(!s.length) return;
  var i=0; s[0].classList.add('on');
  var t=setInterval(function(){
    if(!document.getElementById('loading')){ clearInterval(t); return; }
    s[i].classList.remove('on'); i=(i+1)%s.length; s[i].classList.add('on');
  },3200);
})();
</script>
"""
for key in scene_map:
    p = OUT / "scenes" / (key + ".html")
    t = p.read_text(encoding="utf-8")
    pics = ["../" + u for u in site_imgs.get(key, [])[:4]] or [FALLBACK_BG]
    slides = "".join(
        '<div class="load-slide%s" style="background-image:url(\'%s\')"></div>'
        % (" on" if i == 0 else "", u) for i, u in enumerate(pics))
    t = t.replace('<div id="loading">',
                  '<div id="loading">\n<div class="load-bg" id="loadBg">'
                  + slides + '</div>', 1)
    t = t.replace("</style>", LOAD_BG_CSS + "</style>", 1)
    t = t.replace("</body>", LOAD_BG_JS + "</body>", 1)
    p.write_text(t, encoding="utf-8")
print("[split] loading backgrounds: %d scenes"
      % sum(1 for k in scene_map if site_imgs.get(k)))

# ---------- 5. 补丁脚本 ----------
patch_js = "".join(lines[patch_i + 1:patch_e])
(OUT / "js" / "patch.js").write_text(extract_uris(patch_js, ""), encoding="utf-8")

# ---------- 6. AI 助手：移除明文 Token 与 API 直连 ----------
ai_js = "".join(lines[ai_i + 1:ai_e])
start_marker = "/* ===== AI 对话（HTML 直连 TRAE 智能体 API） ====="
if start_marker not in ai_js:
    raise RuntimeError("AI API block not found")
si = ai_js.index(start_marker)
ei = ai_js.index("  function sendLocal(){", si)
local_ai = ("  /* 本地离线导航：已移除前端明文 Token 与 API 直连 */\n"
            "  function askAI(text){\n"
            "    pushMsg('assistant','这个问题我暂时无法联网解答。可以点上面的建议，"
            "或直接输入景点名、民俗、美食、足迹等关键词，我来帮你跳转。');\n"
            "    renderSuggest();\n"
            "  }\n\n")
ai_js = ai_js[:si] + local_ai + ai_js[ei:]
(OUT / "js" / "aibuddy.js").write_text(extract_uris(ai_js, ""), encoding="utf-8")

# ---------- 7. index.html ----------
DIARY_LOADER = """<script>
window.__loadDiaryFrame=function(entry){
  var df=document.getElementById('diaryFrame'); if(!df) return;
  df.src='apps/diary.html?entry='+encodeURIComponent(entry||'');
};
</script>
"""
GAME_LOADER = """<script>
window.__loadGameFrame=function(key){
  var f=document.getElementById('gameFrame'); if(!f) return;
  f.src=(key==='tanghua')?'apps/tanghua.html':'apps/umbrella.html';
};
</script>
"""
out_lines = []
for i, line in enumerate(lines):
    if i in (sdk_i, guard_i):
        continue
    if i == style_i:
        out_lines.append('<link rel="stylesheet" href="css/main.css">\n')
        continue
    if style_i < i <= style_e:
        continue
    if i == map_i:
        out_lines.append(map_line_new)
        continue
    if map_i < i <= map_e:
        continue
    if i == diary_i or (diary_loader_i <= i <= diary_loader_e):
        if i == diary_loader_i:
            out_lines.append(DIARY_LOADER)
        continue
    if i in (tang_i, umb_i):
        continue
    if game_loader_i <= i <= game_loader_e:
        if i == game_loader_i:
            out_lines.append(GAME_LOADER)
        continue
    if i == app_i:
        out_lines.append('<script src="js/app.js"></script>\n')
        continue
    if app_i < i <= app_e:
        continue
    if i == patch_i:
        out_lines.append('<script src="js/patch.js"></script>\n')
        continue
    if patch_i < i <= patch_e:
        continue
    if i == ai_i:
        out_lines.append('<script src="js/aibuddy.js"></script>\n')
        continue
    if ai_i < i <= ai_e:
        continue
    if i == len(lines) - 1 and line.strip() == "</html>":
        out_lines.append("</body>\n")
    out_lines.append(line)

index_html = extract_uris("".join(out_lines), "")
(OUT / "index.html").write_text(index_html, encoding="utf-8")

# ---------- 8. 自检 ----------
print("[split] index.html: %.1f KB" % ((OUT / "index.html").stat().st_size / 1024))
problems = []
for p in OUT.rglob("*"):
    if not p.is_file():
        continue
    t = p.read_text(encoding="utf-8", errors="replace")
    if "pat_" in t:
        problems.append("明文 Token: " + str(p.relative_to(OUT)))
    if "aps-sdk.v1.js" in t:
        problems.append("平台 SDK: " + str(p.relative_to(OUT)))
    for mm in re.finditer(r"data:(?:image|audio|font)/[a-zA-Z0-9+.-]+;base64,([A-Za-z0-9+/=]+)", t):
        if len(mm.group(1)) > 2000:
            problems.append("残留大 base64: " + str(p.relative_to(OUT)))
    if "</body></body>" in t:
        problems.append("重复 body: " + str(p.relative_to(OUT)))
    if p.suffix == ".html" and 'src="apps/map.html"' in t:
        pass
print("[split] assets:", saved_assets)
if problems:
    print("[split] WARN:", problems)
else:
    print("[split] OK: no token / SDK / inline base64 / malformed body")
print("[split] done ->", OUT)
