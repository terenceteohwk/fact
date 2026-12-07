# Renders public/assets/og-image.png (1200x630 share image) using the self-hosted brand fonts.
# Usage: python3 scripts/make-og.py <path to the full-size logo-white.png>
import sys, base64, pathlib
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent / "public"
b64 = lambda p: base64.b64encode(pathlib.Path(p).read_bytes()).decode()
logo = b64(sys.argv[1])
mont = b64(root / "fonts/montserrat-latin-wght-normal.woff2"); rob = b64(root / "fonts/roboto-latin-wght-normal.woff2")
pts = "300,20 580,225 473,555 127,555 20,225"   # pentagon echoing the F.A.C.T. shapes
html = f"""<html><head><style>
@font-face{{font-family:M;font-weight:100 900;src:url(data:font/woff2;base64,{mont})}}
@font-face{{font-family:R;font-weight:100 900;src:url(data:font/woff2;base64,{rob})}}
body{{margin:0;width:1200px;height:630px;background:#244884;position:relative;overflow:hidden;font-family:R}}
.bg{{position:absolute;right:-140px;top:20px;opacity:.5}}
.logo{{position:absolute;left:64px;top:52px;height:62px}}
.eyebrow{{position:absolute;left:64px;top:190px;font:700 22px M;letter-spacing:.14em;color:#CFE6F6}}
h1{{position:absolute;left:64px;top:236px;width:660px;margin:0;font:800 62px/1.12 M;color:#fff;text-transform:uppercase}}
p{{position:absolute;left:64px;top:490px;width:640px;margin:0;font:400 26px/1.4 R;color:#E3EEF8}}
.bar{{position:absolute;left:64px;top:160px;width:84px;height:6px;background:#C6006F}}
.foot{{position:absolute;left:64px;bottom:34px;font:500 18px R;color:#CFE6F6}}
</style></head><body>
<svg class="bg" width="600" height="575" viewBox="0 0 600 575"><polygon points="{pts}" fill="none" stroke="#0079C1" stroke-width="3"/><polygon points="{pts}" transform="translate(300 285) scale(.66) translate(-300 -285)" fill="none" stroke="#0079C1" stroke-width="3"/><polygon points="{pts}" transform="translate(300 285) scale(.33) translate(-300 -285)" fill="none" stroke="#0079C1" stroke-width="3"/><polygon points="300,120 470,260 420,470 190,470 120,270" fill="#0079C1" fill-opacity=".45" stroke="#fff" stroke-width="3"/></svg>
<img class="logo" src="data:image/png;base64,{logo}">
<div class="bar"></div><div class="eyebrow">FINANCIAL ASSET COMPARISON TOOLKIT</div>
<h1>Which asset class is suitable for you?</h1>
<p>Compare stocks, government bonds, currencies, virtual assets and commodities with real historical data.</p>
<div class="foot">Free learning tool from Beyond Insights. Education only, not financial advice.</div>
</body></html>"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1200, "height": 630})
    pg.set_content(html); pg.wait_for_timeout(400)
    pg.screenshot(path=str(root / "assets/og-image.png")); b.close()
print("og-image.png written")
