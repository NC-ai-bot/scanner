"""training pictures for the reconstruction model, drawn at twice the working size:
input  x  : S×S photo as a phone would see it (blur, noise, jpeg, shade)
target P,H: 2S×2S coverage of clean print / clean pen, whatever lies on top of what"""
import data, v4, numpy as np, cv2, os, functools
from PIL import Image, ImageDraw, ImageFont
S = 256; R = '/usr/share/fonts/'; F = data.ROOT + '/fonts/'
def ex(l): return [p for p in l if os.path.exists(p[0])]
CJK = ex([(R + 'truetype/moe/MoeStandardKai.ttf', 0), (R + 'truetype/moe/MoeStandardKai.ttf', 0), (R + 'truetype/moe/MoeStandardSong.ttf', 0), (R + 'truetype/arphic/ukai.ttc', 0), (R + 'truetype/arphic/uming.ttc', 0), (R + 'truetype/cwtex/cwkai.ttf', 0), (R + 'truetype/cwtex/cwming.ttf', 0),
  (data.NOTO + 'NotoSerifCJK-Regular.ttc', 2), (data.NOTO + 'NotoSerifCJK-Bold.ttc', 2), (data.NOTO + 'NotoSansCJK-Regular.ttc', 3), (data.NOTO + 'NotoSansCJK-Bold.ttc', 3), (F + 'LXGWWenKaiTC-Regular.ttf', 0), (F + 'LXGWWenKaiTC-Bold.ttf', 0), (F + 'CactusClassicalSerif-Regular.ttf', 0), (F + 'ChocolateClassicalSans-Regular.ttf', 0), (F + 'Huninn-Regular.ttf', 0)])
LAT = ex([(R + 'truetype/liberation/LiberationSerif-Regular.ttf', 0), (R + 'truetype/liberation/LiberationSerif-Regular.ttf', 0), (R + 'truetype/liberation/LiberationSerif-Bold.ttf', 0), (R + 'truetype/liberation/LiberationSerif-Italic.ttf', 0), (R + 'truetype/liberation/LiberationSans-Regular.ttf', 0), (R + 'truetype/dejavu/DejaVuSerif.ttf', 0)])
HL = [F + f for f in os.listdir(F) if not any(k in f for k in ('LXGW', 'Cactus', 'Chocolate', 'Huninn', 'NotoSerif', 'Bpmf', 'ZhiMang', 'MaShan', 'LongCang', 'LiuJian'))]
HC = [F + f for f in ('ZhiMangXing-Regular.ttf', 'MaShanZheng-Regular.ttf', 'LongCang-Regular.ttf', 'LiuJianMaoCao-Regular.ttf', 'Iansui-Regular.ttf', 'Iansui-Regular.ttf', 'KleeOne-Regular.ttf', 'ZenKurenaido-Regular.ttf', 'Yomogi-Regular.ttf', 'YuseiMagic-Regular.ttf')]
font = functools.lru_cache(900)(lambda p, s, i: ImageFont.truetype(p, s, index=i))
def good(p):
    try: return ImageFont.truetype(p, 30).getlength('A3') > 5
    except Exception: return False
HL = [p for p in HL if p.endswith('.ttf') and good(p)]; HC = [p for p in HC if good(p)]
SUP = str.maketrans('⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ', '0123456789+−n'); SUB = str.maketrans('₀₁₂₃₄₅₆₇₈₉', '0123456789')
SENT = data.SENT; RAND = sorted(set(''.join(SENT)) - set('。，、？：；（）「」'))
def draw(rng, s, size, cj, la, bold=0):
    """one line of text, latin and CJK in their own fonts, sub/superscripts → float mask"""
    im = Image.new('L', (int(len(s) * size * 1.15) + size * 2, int(size * 1.9)), 0); d = ImageDraw.Draw(im); x = size * .4; base = int(size * 1.35)
    run = []
    for ch in s:
        o = ord(ch); k = 'p' if ch in '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ' else 'b' if ch in '₀₁₂₃₄₅₆₇₈₉' else 'l' if o < 0x250 or ch in '→≡ΔπΩαβ−–—' else 'c'
        if run and run[-1][0] == k: run[-1][1] += ch
        else: run.append([k, ch])
    for k, t in run:
        f = font(cj[0], size, cj[1]) if k == 'c' else font(la[0], size if k == 'l' else int(size * .62), la[1]); dy = -int(size * .34) if k == 'p' else int(size * .14) if k == 'b' else 0; t = t.translate(SUP).translate(SUB)
        try: d.text((x, base + dy), t, font=f, fill=255, anchor='ls', stroke_width=bold); x += d.textlength(t, font=f)
        except Exception: x += size
    a = np.asarray(im)[:, :min(im.width, int(x + size * .5))].astype(np.float32) / 255; return a, base
def put(L, a, x, y, t=1.0):
    H, W = L.shape; h, w = a.shape; x, y = int(x), int(y); x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + w), min(H, y + h)
    if x1 > x0 and y1 > y0: L[y0:y1, x0:x1] = np.maximum(L[y0:y1, x0:x1], a[y0 - y:y1 - y, x0 - x:x1 - x] * t)
def piece(rng):
    r = rng.random()
    if r < .5: s = str(rng.choice(SENT)); i = int(rng.integers(0, max(1, len(s) - 6))); return s[i:i + int(rng.integers(4, 22))]
    if r < .6: return ''.join(rng.choice(RAND, int(rng.integers(2, 12))))
    if r < .75: return str(rng.choice(data.FORMULA))
    if r < .9: return str(rng.choice(data.OPTS)) + (str(rng.choice(data.FORMULA)) if rng.random() < .5 else str(rng.choice(SENT))[:7])
    return ''.join(rng.choice(list('ABCDEFGHKLMNOPRSTXYZabcdefghiklmnoprstuvxyz0123456789.,=+-<>()/%'), int(rng.integers(2, 10))))
def layers(rng):
    N = 2 * S + 128; P = np.zeros((N, N), np.float32); Hn = np.zeros((N, N), np.float32); fill = np.zeros((N, N), np.float32); m8 = lambda: np.zeros((N, N), np.uint8)
    cj = CJK[int(rng.integers(len(CJK)))]; la = LAT[int(rng.integers(len(LAT)))] if rng.random() < .8 or 'cwtex' in cj[0] else cj; size = int(rng.uniform(26, 52) if rng.random() < .9 else rng.uniform(52, 90)) // 2 * 2; lh = int(size * rng.uniform(1.2, 2.0)); y = int(rng.uniform(-40, 40)); xl = int(rng.uniform(-90, 90)); slots = []; add = lambda m: np.maximum(P, m.astype(np.float32) / 255, out=P); col = lambda m, *a: cv2.line(m, *a, cv2.LINE_AA)
    while y < N:
        r = rng.random()
        if r < .07 and y < N - 240: # graph
            m = m8(); gx, gy, gw, gh = int(rng.uniform(20, N - 380)), y + 20, int(rng.uniform(200, 380)), int(rng.uniform(150, 260)); t = int(rng.integers(2, 6)); col(m, (gx, gy), (gx, gy + gh), 255, t); col(m, (gx, gy + gh), (gx + gw, gy + gh), 255, t)
            for _ in range(int(rng.integers(1, 4))):
                u = np.linspace(0, 1, 80); v = [np.exp(-3 * u) * rng.uniform(.5, 1), u ** rng.uniform(.5, 2.5) * rng.uniform(.4, 1), .5 + .4 * np.sin(u * rng.uniform(2, 7)), 1 / (1 + 12 * (u - rng.uniform(.2, .6)) ** 2) * rng.uniform(.5, 1)][int(rng.integers(4))]; p = np.stack([gx + 10 + u * (gw - 20), gy + gh - 8 - v * (gh - 20)], 1).astype(np.int32)
                if rng.random() < .3: [col(m, tuple(int(q) for q in p[i]), tuple(int(q) for q in p[i + 1]), 255, t) for i in range(0, 78, 3)]
                else: cv2.polylines(m, [p], False, 255, t, cv2.LINE_AA)
            if rng.random() < .35:
                for i in range(1, 6): col(m, (gx + gw * i // 6, gy), (gx + gw * i // 6, gy + gh), 255, 1); col(m, (gx, gy + gh * i // 6), (gx + gw, gy + gh * i // 6), 255, 1)
            add(m)
            for _ in range(5): a, _b = draw(rng, str(rng.choice(['0', '20', '0.2 m', 'T (℃)', 'P', 'A', 'B', 'C', '80', '位能', '距離', '時間 (s)', '500'])), int(size * .7) + 8, cj, la); put(P, a, gx + rng.uniform(-40, gw), gy + rng.uniform(-10, gh))
            y += gh + 60; continue
        if r < .15 and y < N - 230: # structural formula
            m = m8(); pts = [(rng.uniform(80, N - 220), y + rng.uniform(80, 140))]; bl = rng.uniform(38, 70); t = int(rng.integers(2, 6)); labs = []
            for _ in range(int(rng.integers(4, 10))):
                x0, y0 = pts[int(rng.integers(len(pts)))] if rng.random() < .35 else pts[-1]; an = np.deg2rad(rng.choice([30, -30, 90, -90, 150, -150, 0, 180])); x1, y1 = x0 + bl * np.cos(an), y0 - bl * np.sin(an)
                if not (16 < x1 < N - 16 and y < y1 < y + 240): continue
                g = .28 if rng.random() < .5 else 0; nx, ny = -(y1 - y0) / bl, (x1 - x0) / bl
                for k in ([0], [0], [-3.5, 3.5], [-5.5, 0, 5.5])[int(rng.integers(4))]: col(m, (int(x0 + (x1 - x0) * .12 + nx * k), int(y0 + (y1 - y0) * .12 + ny * k)), (int(x0 + (x1 - x0) * (1 - g) + nx * k), int(y0 + (y1 - y0) * (1 - g) + ny * k)), 255, t)
                if g: labs.append((x1, y1))
                pts.append((x1, y1))
            add(m)
            for lx, ly in labs: a, _b = draw(rng, str(rng.choice(['N', 'O', 'CH₃', 'H₂C', 'OH', 'H', 'Cl', 'C', 'NH₂', 'S', 'F'])), int(rng.uniform(24, 36)), cj, la); put(P, a, lx - a.shape[1] / 2, ly - a.shape[0] / 2)
            y += 240; continue
        if r < .27 and y < N - 160: # table
            m = m8(); c, q = int(rng.integers(2, 9)), int(rng.integers(1, 6)); cw, rh = int(rng.uniform(60, 170)), int(size * rng.uniform(1.4, 2)); tx = int(rng.uniform(-40, 140)); t = int(rng.integers(1, 5))
            if rng.random() < .25: fill[max(0, y):y + rh, max(0, tx):tx + c * cw] = rng.uniform(.06, .3)
            for i in range(c + 1): col(m, (tx + i * cw, y), (tx + i * cw, y + q * rh), 255, t)
            for i in range(q + 1): col(m, (tx, y + i * rh), (tx + c * cw, y + i * rh), 255, t)
            add(m)
            for i in range(c):
                for j in range(q):
                    if rng.random() < .7: a, _b = draw(rng, str(rng.choice(['419', '3052', '1.5', '2.0', '甲', '乙', '元素', '電負度', 'X', 'E₁(X)', '40', '17.5', 'NH₄⁺', 'C₂H₆', '(a)', '1s²2s²', '游離能'])), int(size * .85), cj, la); put(P, a[:, :max(10, cw - 6)], tx + i * cw + 6, y + j * rh + (rh - a.shape[0]) // 2)
                    elif rng.random() < .5: slots.append((tx + (i + .5) * cw, y + (j + .5) * rh, 'cell'))
            y += q * rh + 24; continue
        x = xl + (rng.uniform(20, 90) if rng.random() < .3 else 0)
        if rng.random() < .4:
            a, b = draw(rng, f"{int(rng.integers(1, 40))}." + str(rng.choice(['(    )', '(  )', ' ', ' ', '［　］'])), size, cj, la); put(P, a, x, y); slots += [(x + a.shape[1] * rng.uniform(.4, .75), y + b - size * .35, 'ans'), (x + size * .6, y + b - size * .35, 'num'), (x - size * rng.uniform(.3, 1.2), y + b + rng.uniform(-.6, .8) * size, 'ans')]; x += a.shape[1]
        while x < N:
            if rng.random() < .07: # blank to fill in
                w = int(rng.uniform(70, 200)); yb = int(y + size * 1.45); 
                if 0 < yb < N - 4: m = m8(); col(m, (int(x), yb), (int(x + w), yb), 255, int(rng.integers(2, 4))); add(m)
                slots.append((x + w / 2, y + size, 'cell')); x += w + 10; continue
            s = piece(rng); 
            try: a, b = draw(rng, s, size, cj, la, int(rng.random() < .03))
            except Exception: break
            if rng.random() < .06: a[min(a.shape[0] - 3, b + 6):min(a.shape[0], b + 9), int(size * .4):-int(size * .4)] = 1
            put(P, a, x, y)
            if s[0] == '(' and len(s) > 2: slots.append((x + size * .95, y + b - size * .35, 'opt'))
            slots.append((x + a.shape[1] / 2, y + b + size * .3, 'under')) if rng.random() < .25 else None; slots.append((x + a.shape[1] / 2, y + size * .2, 'note')) if rng.random() < .3 else None
            x += a.shape[1] + rng.uniform(-size * .4, size)
            if rng.random() < .12: break
        if rng.random() < .05: m = m8(); cv2.rectangle(m, (int(xl) - 8, y), (int(min(N + 9, x)), y + int(size * 1.8)), 255, 2); add(m)
        y += lh + (int(rng.uniform(20, 90)) if rng.random() < .2 else 0)
    # --- pen ---
    inks = []; thick = rng.uniform(2.2, 6.5)
    def pen(a, x, y, big=2.0):
        a = cv2.resize(a.astype(np.float32), None, fx=big, fy=big, interpolation=cv2.INTER_CUBIC); a = np.clip((a - .5) * 1.7 + .5, 0, 1); inks.append((a, x - a.shape[1] / 2, y - a.shape[0] / 2))
    def write(x, y, sz, s=None, cjk=None):
        cjk = rng.random() < .3 if cjk is None else cjk; s = s or str(rng.choice(data.HW_CJK if cjk else data.HW_LATIN)); p = str(rng.choice(HC if cjk else HL)); f = font(p, max(12, int(sz) // 3 * 3), 0); im = Image.new('L', (int(len(s) * sz * 1.3 + sz), int(sz * 2)), 0); ImageDraw.Draw(im).text((sz * .4, sz * 1.4), s, font=f, fill=255, anchor='ls', stroke_width=int(rng.choice([0, 0, 1, 1, 2]))); a = np.asarray(im).astype(np.float32) / 255
        if not a.any(): return
        ys, xs = np.nonzero(a > .2); a = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]; a = np.pad(a, 6); M = np.float32([[1, rng.uniform(-.25, .25), 0], [rng.uniform(-.08, .08), rng.uniform(.8, 1.25), 0]]); a = cv2.warpAffine(a, M, (int(a.shape[1] * 1.3) + 8, int(a.shape[0] * 1.35) + 8)); inks.append((a, x - a.shape[1] / 2, y - a.shape[0] / 2))
    def curve(pts, t=None): # hand-drawn line through the points
        pts = np.array(pts, float); k = np.linspace(0, len(pts) - 1, 60); q = np.stack([np.interp(k, range(len(pts)), pts[:, i]) for i in (0, 1)], 1); q += cv2.GaussianBlur(rng.normal(0, 14, (60, 2)), (1, 21), 6)[:, :] * rng.uniform(.2, 1.4); m = m8(); w = t or thick
        for i in range(59): cv2.line(m, tuple(int(v * 8) for v in q[i]), tuple(int(v * 8) for v in q[i + 1]), 255, max(1, int(round(w * (.75 + .5 * np.sin(i / 9 + w))))), cv2.LINE_AA, 3)
        inks.append((m.astype(np.float32) / 255, 0, 0))
    def ring(x, y, a, b): th = np.linspace(rng.uniform(0, 6), rng.uniform(0, 6) + 6.3 * rng.uniform(.9, 1.15), 14); curve([(x + a * np.cos(t), y + b * np.sin(t)) for t in th])
    dens = rng.choice([0, .25, .5, .8], p=[.08, .22, .4, .3])
    for sx, sy, k in slots:
        if rng.random() > dens: continue
        if k == 'ans': write(sx, sy, size * rng.uniform(.9, 2.3), str(rng.choice(['A', 'B', 'C', 'D', 'E', 'AB', 'BD', 'ACD', 'BE', 'O', 'X', '3', 'ABC', 'DE'])), False)
        elif k == 'cell': write(sx, sy, size * rng.uniform(.6, 1.3))
        elif k == 'note': write(sx, sy, size * rng.uniform(.45, 1))
        elif k == 'under': w = rng.uniform(1, 5) * size; curve([(sx - w / 2, sy + rng.uniform(-6, 6)), (sx, sy + rng.uniform(-3, 10)), (sx + w / 2, sy + rng.uniform(-8, 6))])
        elif k == 'num': ring(sx, sy, size * rng.uniform(.6, 1.1), size * rng.uniform(.5, .9))
        else:
            u = rng.random()
            if u < .55: e = size * rng.uniform(.5, 1.7); an = rng.uniform(.25, 1.1) * (1 if rng.random() < .8 else -1); curve([(sx - e * np.cos(an), sy - e * np.sin(an)), (sx + e * np.cos(an), sy + e * np.sin(an))])
            elif u < .85: ring(sx, sy, size * rng.uniform(.7, 1.2), size * rng.uniform(.6, 1))
            else: pen(data.mark(rng, 'check'), sx, sy)
    for _ in range(int(rng.integers(0, 9) * (dens > 0))):
        u = rng.random(); x, y = rng.uniform(0, N, 2)
        if u < .35: write(x, y, rng.uniform(22, 80))
        elif u < .55: pen(data.mark(rng, str(rng.choice(v4.KIND))), x, y, rng.uniform(1.6, 2.4))
        elif u < .65: curve(rng.uniform(0, N, (int(rng.integers(2, 5)), 2)))
        elif u < .72: x2, y2 = x + rng.uniform(100, 420), y + rng.uniform(40, 140); curve([(x, y), (x2, y), (x2, y2), (x, y2), (x, y)])
        else: st = data.stamps(); a = st[int(rng.integers(len(st)))]; pen(a, x, y, 2 * rng.uniform(.6, 1.5))
    penlay = []
    for c in range(3): penlay.append((np.zeros((N, N), np.float32), data.pen(rng)[0] if c else None))
    pick = rng.integers(0, 3, len(inks)) if rng.random() < .5 else np.full(len(inks), int(rng.integers(3)))
    for (a, x, y), c in zip(inks, pick): put(penlay[c][0], a, x, y); put(Hn, a, x, y)
    return P, Hn, fill, penlay
def photo(rng, P, fill, penlay):
    N = P.shape[0]; base = np.clip(np.array([1, 1, 1]) * rng.uniform(170, 250) + rng.uniform(-12, 12, 3), 90, 255); im = np.ones((N, N, 3), np.float32) * base; im *= 1 - fill[:, :, None]
    c = rng.uniform(5, 85); k = rng.uniform(.75, 1); im = im * (1 - P[:, :, None] * k) + c * P[:, :, None] * k
    for a, col in penlay:
        if not a.any(): continue
        if col is None: col = np.array([1, 1, 1]) * rng.uniform(15, 95) # the same black as the print: only the shape tells
        k = rng.uniform(.55, 1); g = np.clip(a * k, 0, 1)[:, :, None]; im = im * (1 - g) + np.minimum(np.asarray(col, np.float32), im) * g
    if rng.random() < .25: b = cv2.GaussianBlur(np.roll(P[:, ::-1], int(rng.integers(-60, 60)), 0), (0, 0), rng.uniform(2, 5)); im *= 1 - b[:, :, None] * rng.uniform(.03, .15) # the other side shines through
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N - .5; im *= (1 + rng.uniform(-.35, .35) * xx + rng.uniform(-.35, .35) * yy)[:, :, None]
    if rng.random() < .35: t = rng.uniform(0, 6.3); d = (xx - rng.uniform(-.3, .3)) * np.cos(t) + (yy - rng.uniform(-.3, .3)) * np.sin(t); im *= (1 - rng.uniform(.1, .5) / (1 + np.exp(-d / rng.uniform(.004, .08))))[:, :, None]
    if rng.random() < .2: t = rng.uniform(0, 6.3); d = np.abs((xx - rng.uniform(-.3, .3)) * np.cos(t) + (yy - rng.uniform(-.3, .3)) * np.sin(t)); im *= (1 - rng.uniform(.05, .3) * np.exp(-(d / rng.uniform(.003, .012)) ** 2))[:, :, None] # fold
    return im
def degrade(rng, im): # 2S → S the way lens, sensor and messenger apps do it
    s = rng.uniform(.6, 2.0) if rng.random() < .8 else rng.uniform(2.0, 2.8); im = cv2.GaussianBlur(im, (0, 0), s)
    if rng.random() < .15: k = int(rng.integers(3, 8)); K = np.zeros((k, k), np.float32); cv2.line(K, (0, int(rng.integers(k))), (k - 1, int(rng.integers(k))), 1, 1); im = cv2.filter2D(im, -1, K / K.sum())
    f = rng.uniform(.55, 1) if rng.random() < .65 else 1; im = cv2.resize(im, None, fx=.5 * f, fy=.5 * f, interpolation=cv2.INTER_AREA); im = im + rng.normal(0, rng.uniform(0, 6), im.shape)
    if rng.random() < .5: b = cv2.GaussianBlur(im, (0, 0), rng.uniform(.8, 1.6)); im = im + (im - b) * rng.uniform(.3, 2.0)
    im = np.clip(im, 0, 255).astype(np.uint8)
    for _ in range(int(rng.integers(0, 3))): im = cv2.imdecode(cv2.imencode('.jpg', im, [1, int(rng.uniform(35, 94))])[1], 1)
    return cv2.resize(im, (S, S), interpolation=cv2.INTER_CUBIC) if im.shape[0] != S else im
def synth(rng):
    P, Hn, fill, pl = layers(rng); im = photo(rng, P, fill, pl); N = P.shape[0]; M = cv2.getRotationMatrix2D((N / 2, N / 2), rng.uniform(-1.6, 1.6), rng.uniform(.92, 1.15)); o = 64; c = slice(o, o + 2 * S)
    w = lambda a: cv2.warpAffine(a, M, (N, N), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)[c, c]
    q = lambda a: (np.clip(w(a), 0, 1) * 255).astype(np.uint8); return degrade(rng, w(im)), q(P), q(Hn)
if __name__ == '__main__':
    import time, sys; rng = np.random.default_rng(int(sys.argv[1]) if len(sys.argv) > 1 else 3); t = time.time(); o = []
    for i in range(10):
        x, p, h = synth(rng); o.append(np.hstack([cv2.resize(x, (512, 512), interpolation=0), 255 - cv2.cvtColor(p, 8), np.dstack([255 - h, 255 - h, np.full_like(h, 255)])]))
    print((time.time() - t) / 10); cv2.imwrite('/home/claude/test/g10.jpg', np.vstack([np.hstack(o[i:i + 2]) for i in range(0, 6, 2)]))
