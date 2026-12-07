# Builds a single-file design preview from the BUILT site with static SAMPLE data.
# Usage: python3 scripts/build-preview.py   (needs node, and test/dev-series.json from scripts/make-dev-data.mjs)
import re, base64, subprocess, os, tempfile, pathlib
tmp = tempfile.mkdtemp()
subprocess.run(["node", "scripts/build-site.mjs", "--out", tmp, "--quiet"], check=True, env={**os.environ, "SITE_URL": "https://example.com/preview/"})
T = pathlib.Path(tmp)
b64 = lambda p: base64.b64encode(pathlib.Path(p).read_bytes()).decode()
html = (T / "index.html").read_text(encoding="utf8")
css_name = re.search(r'href="(styles\.[0-9a-f]+\.css)"', html).group(1)
js_name = re.search(r'src="(app\.[0-9a-f]+\.js)"', html).group(1)
css = (T / css_name).read_text(encoding="utf8")
css = re.sub(r'url\((?:"|\')?(fonts/[^)"\']+)(?:"|\')?\)', lambda m: "url(data:font/woff2;base64," + b64(T / m.group(1)) + ")", css)
app = (T / js_name).read_text(encoding="utf8")
cfg = (T / "config.js").read_text(encoding="utf8").replace('webinarUrl:""', 'webinarUrl:"#webinar-link-placeholder"').replace('webinarUrl: ""', 'webinarUrl: "#webinar-link-placeholder"')
data = open("test/dev-series.json", encoding="utf8").read()
html = re.sub(r'<link rel="(?:preload|modulepreload|icon|apple-touch-icon|manifest)"[^>]*>', "", html)
html = html.replace("assets/logo-white.png", "data:image/png;base64," + b64(T / "assets/logo-white.png"))
html = html.replace(f'<link rel="stylesheet" href="{css_name}">', "<style>" + css + "</style>")
mock = "window.__FACT_PREVIEW__=true;const __DATA=" + data + ''';
const __rf=window.fetch;window.fetch=function(u,o){
 if(String(u).includes('series.json'))return Promise.resolve(new Response(JSON.stringify(__DATA),{status:200}));
 if(String(u).includes('/api/lead'))return Promise.resolve(new Response('{"ok":true}',{status:200}));
 return __rf.apply(this,arguments);};'''
html = html.replace('<script src="config.js"></script>', "<script>" + cfg + "\n" + mock + "</script>")
html = html.replace(f'<script type="module" src="{js_name}"></script>', '<script type="module">' + app.replace("</script", "<\\/script") + "</script>")
btn = ('DESIGN PREVIEW: SAMPLE DATA, NOT REAL MARKET DATA. The unlock form sends nothing here. '
 '<button type="button" id="pv-u" style="margin-left:8px;padding:3px 10px;border-radius:12px;border:1px solid #fff;background:#fff;color:#7a1d1d;font-weight:700;cursor:pointer">Preview unlocked view</button> '
 '<button type="button" id="pv-l" style="padding:3px 10px;border-radius:12px;border:1px solid #fff;background:transparent;color:#fff;cursor:pointer">Preview locked view</button>')
html = html.replace("SAMPLE DATA FOR LAYOUT TESTING ONLY. NOT REAL MARKET DATA.", btn)
html = html.replace("</body>", '<script>document.getElementById("pv-u").onclick=function(){window.__setLock(true)};document.getElementById("pv-l").onclick=function(){window.__setLock(false)};</script></body>')
pathlib.Path("/mnt/user-data/outputs/fact-explorer-design-preview.html").write_text(html, encoding="utf8")
print("preview written,", len(html) // 1024, "KB")
