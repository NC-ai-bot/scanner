"""Training samples for the handwriting model: real labelled pages + synthetic pages, with pasted/drawn pen marks.
label: 0 print or paper, 1 handwriting, 2 ignore.   make_sample(rng) -> (img BGR uint8 SxS, lab uint8 SxS)"""
import cv2, glob, json, os, numpy as np
from PIL import Image, ImageDraw, ImageFont

S = 256
ROOT = os.path.dirname(os.path.abspath(__file__))
TRAIN = __import__('os').environ.get('PAGES', 'n01 n02 n03 n05 n06 n07 n08 n10').split()
VAL = ['n04', 'n11']
NOTO = '/usr/share/fonts/opentype/noto/'
PRINT_FONTS = [(NOTO + 'NotoSerifCJK-Regular.ttc', 2), (NOTO + 'NotoSerifCJK-Bold.ttc', 2), (NOTO + 'NotoSansCJK-Regular.ttc', 3),
               (ROOT + '/fonts/LXGWWenKaiTC-Regular.ttf', 0), (ROOT + '/fonts/LXGWWenKaiTC-Bold.ttf', 0), (NOTO + 'NotoSansCJK-Bold.ttc', 3)]
HAND_LATIN = [ROOT + '/fonts/' + f for f in ['IndieFlower-Regular.ttf', 'GloriaHallelujah.ttf', 'PatrickHand-Regular.ttf', 'ShadowsIntoLight.ttf', 'Kalam-Regular.ttf',
              'Kalam-Light.ttf', 'ReenieBeanie.ttf', 'GochiHand-Regular.ttf', 'CoveredByYourGrace.ttf', 'NanumPenScript-Regular.ttf', 'JustMeAgainDownHere.ttf',
              'Handlee-Regular.ttf', 'NothingYouCouldDo.ttf', 'ComingSoon-Regular.ttf', 'Schoolbell-Regular.ttf']]
HAND_CJK = [ROOT + '/fonts/' + f for f in ['ZhiMangXing-Regular.ttf', 'MaShanZheng-Regular.ttf', 'LongCang-Regular.ttf', 'LiuJianMaoCao-Regular.ttf']]
_fc = {}
def font(path, size, index=0):
    k = (path, size, index)
    if k not in _fc: _fc[k] = ImageFont.truetype(path, size, index=index)
    return _fc[k]

CORPUS = """下列有關電子殼層的敘述，哪些正確？能階高低：K>L>M>N，共四層。金屬鍵是指甚麼粒子之間的引力？質子與電子、中子與電子、陽離子與陰離子。
一個氯氣分子中有幾對孤對電子？依滿足惰性氣體電子組態的鍵結理論，判斷下列哪個分子較不可能穩定存在？典型元素A與B的原子最外層電子殼上分別有四個及七個電子。
附表列出週期表1～20號部分元素，以A～E代號表示，試根據各指定元素及其化合物性質之敘述，選出正確者？下列哪些元素的最外層電子數為2？
原子序為8、11、18、17之四種元素所組成之物質，哪些熔點高，熔融時能導電，但固體不會導電？下列何種晶體中的鍵結形式有離子鍵及共價鍵？
第三週期某元素M之第一游離能至第五游離能，如附表所示（單位皆為kJ/mole）。關於此元素的敘述，何者正確？價電子數為4，其原子半徑為同週期中最小的。
已知數個元素的電子組態分別如下：下列敘述何者正確？己具有最大第二游離能，原子半徑：己＜甲＜戊＜乙＜丙＜丁，熔點：戊＜甲＜己。
下表為週期表中第二週期與第三週期部分元素，依照表格中已知的數據，判斷關於甲～癸元素形成的物質，下列敘述何者正確？
數碼寶貝「巨龍獸」常年在火山地帶活動，而巨龍獸的腿部關節原先採用金屬鋰作為輕量化結構，可惜耐熱度不足。已知所有鹼金屬的晶體結構皆為體心立方堆積。
裝有活塞的密閉容器體積2升，在某特定溫度下，容器內裝有氮氣和相對溼度60%的水蒸氣，總壓為824 mmHg。若將活塞下壓，使容器體積變為1升。
鍋爐中的純水，加熱至100℃時沸騰，下列各項操作對鍋中水的沸點影響，何者正確？在水中加入乙醇可提高鍋中水的沸點。
有三杯分別為0.2 m、1 m、5 m的蔗糖水溶液，若以溫度（T）為橫軸、蒸氣壓（P）為縱軸來作圖，下列哪一個圖形正確？
右附圖為1 atm下，萘的苯溶液之重量莫耳濃度與沸點的關係圖。下列敘述何者錯誤？純苯之正常沸點為80℃，苯的莫耳沸點上升常數Kb=2.5℃/m。
逆滲透法可用來淡化海水，細胞滲透作用具有選擇性，而且其唯一決定因素為溶質粒子大小，濃度愈稀薄的糖水其滲透壓愈大。
取8.7克硫酸鉀溶於500克的水中，若硫酸鉀的解離度為80%，回答下列問題：凡特何夫因數i為多少？該溶液的凝固點為多少℃？
重量百分率濃度85%的磷酸溶液之比重為1.7，計算該酸的下列各種濃度：重量莫耳濃度。欲製備0.4 M的磷酸溶液250毫升，需此磷酸多少毫升？
在大氣科學中，露點（又稱露點溫度）是指大氣中所含水蒸氣在氣體逐漸冷卻時開始結露之溫度。在這溫度下，凝結的水飄浮在空中稱為霧。
一質量為2公斤的物體在光滑水平面上受到水平力作用，由靜止開始運動，經過5秒後速度為10公尺每秒，求此力的大小與所作的功。
設函數f(x)=ax²+bx+c的圖形通過點(1,2)、(2,3)、(3,6)，試求a、b、c的值，並求f(x)的最小值。已知三角形ABC中，角A為60度，邊長b=4，c=6。
試問CO2與SiO2的敘述，哪些正確？晶體結構相似，化學式表示法：CO2為分子式，SiO2為簡式，兩者均具有高熔點的特性。
某A族元素原子的最外層電子有七個，下列敘述何者正確？此原子為非金屬元素，在同一週期中，常是半徑最大的，在週期表的1-18族中，是屬於第7族。
國立臺南一中115學年度上學期高二化學科二段考試題目卷，命題教師：單選題（每題2.5分，共50分），多選題（每題4分，共24分，答錯倒扣至該題0分）。
第壹部分、選擇題（占75分），第貳部分、混合題或非選擇題（占25分），請在混合題答案卷上作答（需計算過程才給分）。請寫出下列三個的化學式。"""
SENT = [s for s in CORPUS.replace('\n', '').replace('。', '。|').replace('？', '？|').split('|') if len(s) > 4]
FORMULA = ['H₂O', 'CO₂', 'NH₃', 'CH₄', 'SO₄²⁻', 'CO₃²⁻', 'NaCl', 'MgO', 'CaF₂', 'KBr', 'LiF', 'BF₃', 'BeF₂', 'PCl₅', 'SF₆', 'C₂H₄', 'N₂H₂', 'H₂O₂', 'NO₂⁻', 'Na₂SO₄', 'MgCl₂', 'NH₄Cl', 'KOH',
           '1s² 2s² 2p⁶ 3s² 3p⁴', 'K(s) → K(g)', 'ΔH₁ = 20 kcal/mol', 'Cl₂(g) → 2 Cl(g)', 'E₁(X) > E₂(X)', 'SO₃ > SO₂ > SO₄²⁻', '(甲)>(乙)>(丙)', 'C₆H₁₂O₆', '0.01 mol', '300 mmHg', '2.28 Å',
           'H₂C=C', 'O—O 距離', 'T (°C)', 'kJ/mol', '(aq)', 'CH₃Cl', 'HCN', 'Kb=2.5 ℃/m', '1.86 ℃/m', '(g / kg 水)', 'x mL', '100 mL']
OPTS = ['(A)', '(B)', '(C)', '(D)', '(E)', '(甲)', '(乙)', '(丙)', '(1)', '(2)', '(3)', '1.', '2.', '13.', '24.']
HW_LATIN = ['A', 'B', 'C', 'D', 'E', 'AB', 'BD', 'ACD', 'BE', 'ABE', 'DE', 'ABC', 'BDE', 'AE', 'sp²', 'sp³', 'sp', '12', '14', '16', '18', '288', '2.6', '1.86', '373', 'H-O-H', 'H-C≡C-H', 'F-Be-F',
            'O=C=O', 'Na>Cl>F', '1s²2s²2p⁶', 'Ca(OH)₂', 'KCl', 'x=40', '3+21', '14+6+4=24', '-110-(20+100+60)', '2.27-1.14=1.13', 'Mg₃N₂', 'Fe(OH)₃', 'Ag Cl', 'H₂O', 'CO₂', 'N', 'O', '8', '5', '2', '4',
            '1/5', 'π=iCMRT', '10=', 'ΔTf', '7/5', 'X<Z<Y', 'IA', '13246578', 'H-N=N-H', ':O-S=O:', 'NH₃', 'SiC', 'O₂', 'Cl₂', 'KLMN', '✓', '×', '?', '→', '=', '+', '100=60+x', 'y=13', '3/7']
HW_CJK = ['對', '錯', '解', '答', '注意', '大', '小', '同', '不對', '莫耳', '半徑', '游離能', '共價', '離子', '金屬', '熔點高', '氫鍵', '週期', '重要', '背', '會考', '加油', '訂正', '第二', '看', '因為', '所以', '是', '否']

def paper(rng, h, w):
    base = rng.uniform(150, 250); tint = np.array([rng.uniform(-14, 10), rng.uniform(-6, 6), rng.uniform(-10, 14)])
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    g = 1 + rng.uniform(-0.25, 0.25) * (xx / w - 0.5) + rng.uniform(-0.25, 0.25) * (yy / h - 0.5)
    im = (base + tint)[None, None, :] * g[:, :, None]
    im += rng.normal(0, rng.uniform(0.5, 3), (h, w, 1))
    return np.clip(im, 0, 255).astype(np.float32)

_PLAIN = str.maketrans('₀₁₂₃₄₅₆₇₈₉⁰¹⁴⁵⁶⁷⁸⁹⁺⁻—✓', '01234567890145678 9+--v'.replace(' ', ''))
def text_mask(rng, text, path, size, index=0, bold=0):
    text = text.translate(_PLAIN)   # these fonts have no sub/superscript digits
    f = font(path, size, index)
    try: x0, y0, x1, y1 = f.getbbox(text)
    except Exception: return None
    w, h = max(1, x1 - x0 + 6), max(1, y1 - y0 + 6)
    if w > 4000 or h > 400: return None
    im = Image.new('L', (w, h), 0); ImageDraw.Draw(im).text((3 - x0, 3 - y0), text, font=f, fill=255, stroke_width=bold)
    return np.asarray(im, np.float32) / 255

def blend(canvas, alpha, colour, x, y):
    """multiply-ish ink blend of alpha patch at (x,y); returns region slices + clipped alpha or None"""
    H, W = canvas.shape[:2]; h, w = alpha.shape
    x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + w), min(H, y + h)
    if x1 <= x0 or y1 <= y0: return None
    a = alpha[y0 - y:y1 - y, x0 - x:x1 - x]
    reg = canvas[y0:y1, x0:x1]
    reg[:] = reg * (1 - a[:, :, None]) + np.asarray(colour, np.float32)[None, None, :] * a[:, :, None]
    return (slice(y0, y1), slice(x0, x1)), a

def pen(rng):
    r = rng.random()
    if r < 0.55: c = rng.uniform(15, 75); col = (c + rng.uniform(0, 12), c, c - rng.uniform(0, 8)); k = rng.uniform(0.7, 1.0)      # black / gel pen
    elif r < 0.78: c = rng.uniform(70, 120); col = (c, c, c); k = rng.uniform(0.3, 0.65)                                           # pencil
    elif r < 0.9: col = (rng.uniform(120, 190), rng.uniform(40, 90), rng.uniform(20, 60)); k = rng.uniform(0.6, 0.95)               # blue (BGR)
    else: col = (rng.uniform(30, 70), rng.uniform(30, 70), rng.uniform(150, 220)); k = rng.uniform(0.6, 0.95)                       # red
    return col, k

def stroke_alpha(rng, pts, thick, size):
    """polyline(s) -> soft alpha patch at 3x supersampling. pts: list of Nx2 float arrays in a size×size box"""
    ss = 3; m = np.zeros((size * ss, size * ss), np.uint8)
    for p in pts: cv2.polylines(m, [np.round(p * ss).astype(np.int32)], False, 255, max(1, int(round(thick * ss))), cv2.LINE_AA)
    m = cv2.GaussianBlur(m, (0, 0), ss * rng.uniform(0.35, 0.8))
    return cv2.resize(m, (size, size), interpolation=cv2.INTER_AREA).astype(np.float32) / 255

def wobble(rng, p, amp):
    n = len(p); t = np.linspace(0, 1, n)
    off = sum(rng.normal(0, amp / (k + 1)) * np.sin(2 * np.pi * (k + 1) * t * rng.uniform(0.3, 1.2) + rng.uniform(0, 6.28)) for k in range(3))
    off2 = sum(rng.normal(0, amp / (k + 1)) * np.sin(2 * np.pi * (k + 1) * t * rng.uniform(0.3, 1.2) + rng.uniform(0, 6.28)) for k in range(3))
    return p + np.stack([off, off2], 1)

def mark(rng, kind):
    """a drawn pen mark, returns alpha patch (square) centred on the thing it marks"""
    size = 160 if kind in ('underline', 'strike', 'scribble', 'bracket') else 96; c = size / 2
    th = rng.uniform(1.1, 3.0); pts = []
    if kind == 'circle':
        rx, ry = rng.uniform(11, 30), rng.uniform(9, 17); a0 = rng.uniform(0, 6.28); t = np.linspace(a0, a0 + rng.uniform(5.6, 7.4), 40)
        rot = rng.uniform(-0.35, 0.35); grow = np.linspace(1, rng.uniform(0.9, 1.15), 40)
        x, y = rx * grow * np.cos(t), ry * grow * np.sin(t)
        pts.append(wobble(rng, np.stack([c + x * np.cos(rot) - y * np.sin(rot), c + x * np.sin(rot) + y * np.cos(rot)], 1), 1.0))
    elif kind == 'slash':
        L = rng.uniform(14, 34); a = rng.choice([-1, 1]) * rng.uniform(0.5, 1.2); t = np.linspace(-1, 1, 12)
        pts.append(wobble(rng, np.stack([c + L * t * np.cos(a), c + L * t * np.sin(a)], 1), 0.7))
        if rng.random() < 0.25: pts.append(wobble(rng, np.stack([c + L * t * np.cos(-a), c + L * t * np.sin(-a)], 1), 0.7))     # a cross
    elif kind in ('underline', 'strike'):
        L = rng.uniform(18, 75); dy = rng.uniform(9, 14) if kind == 'underline' else rng.uniform(-3, 3); t = np.linspace(-1, 1, 24)
        pts.append(wobble(rng, np.stack([c + L * t, c + dy + rng.uniform(-0.06, 0.06) * L * t], 1), rng.uniform(0.4, 1.6)))
        if rng.random() < 0.2: pts.append(wobble(rng, np.stack([c + L * t, c + dy + 3.5 + rng.uniform(-0.04, 0.04) * L * t], 1), 1.0))
    elif kind == 'check':
        s = rng.uniform(8, 20); pts.append(wobble(rng, np.array([[c - s, c], [c - s * 0.3, c + s * 0.7], [c + s * 1.2, c - s]]), 0.5))
    elif kind == 'bracket':
        L = rng.uniform(20, 60); t = np.linspace(-1, 1, 20); bow = rng.uniform(4, 14) * rng.choice([-1, 1])
        pts.append(wobble(rng, np.stack([c + bow * (1 - t * t), c + L * t], 1), 0.8))
    else:  # scribble: a few connected curvy segments (digits, arrows, doodles)
        n = rng.integers(3, 8); ctrl = c + np.cumsum(rng.normal(0, rng.uniform(6, 16), (n, 2)), 0); ctrl -= ctrl.mean(0) - c
        t = np.linspace(0, 1, 8)[:, None]; seg = [ctrl[i] * (1 - t) + ctrl[i + 1] * t for i in range(n - 1)]
        pts.append(wobble(rng, np.concatenate(seg), 1.2))
    return stroke_alpha(rng, pts, th, size)

def hand_text(rng):
    if rng.random() < 0.8:
        txt = str(rng.choice(HW_LATIN)); path = str(rng.choice(HAND_LATIN))
        if any(ch in txt for ch in '²³⁶₂₃≡ΔπÅ✓×→'): path = str(rng.choice([ROOT + '/fonts/PatrickHand-Regular.ttf', ROOT + '/fonts/Kalam-Regular.ttf', ROOT + '/fonts/LXGWWenKaiTC-Regular.ttf']))
    else: txt = str(rng.choice(HW_CJK)); path = str(rng.choice(HAND_CJK))
    a = text_mask(rng, txt, path, int(rng.uniform(16, 58)))
    if a is None or a.max() < 0.5: a = text_mask(rng, 'B', HAND_LATIN[0], 40)
    ang = rng.uniform(-14, 14); h, w = a.shape; M = cv2.getRotationMatrix2D((w / 2, h / 2), ang, 1)
    cs, sn = abs(M[0, 0]), abs(M[0, 1]); W2, H2 = int(w * cs + h * sn) + 2, int(h * cs + w * sn) + 2; M[0, 2] += W2 / 2 - w / 2; M[1, 2] += H2 / 2 - h / 2
    a = cv2.warpAffine(a, M, (W2, H2), flags=cv2.INTER_LINEAR)
    if rng.random() < 0.5: a = cv2.erode(a, np.ones((2, 2), np.uint8))       # font strokes are fatter than a ball pen
    return cv2.GaussianBlur(a, (0, 0), rng.uniform(0.4, 1.0))

_stamps = None
def stamps():
    global _stamps
    if _stamps is None:
        _stamps = []
        for n in TRAIN:
            im = cv2.imread(f'{ROOT}/pages/{n}.png').astype(np.float32); lab = cv2.imread(f'{ROOT}/lab/{n}.png', 0); L = json.load(open(f'{ROOT}/labels/{n}.json'))
            g = cv2.cvtColor(im.astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
            bg = cv2.GaussianBlur(cv2.morphologyEx(g, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8)), (0, 0), 6)
            alpha = np.clip(1 - g / np.maximum(bg, 1), 0, 1) * 1.6; soft = cv2.dilate((lab == 1).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(np.float32)
            alpha = np.clip(alpha * cv2.GaussianBlur(soft, (0, 0), 1.0), 0, 1)
            for x0, y0, x1, y1 in L['H']:
                x0, y0 = max(0, x0 - 3), max(0, y0 - 3); a = alpha[y0:y1 + 3, x0:x1 + 3]
                if a.shape[0] < 6 or a.shape[1] < 6 or (a > 0.3).sum() < 25 or (lab[y0:y1 + 3, x0:x1 + 3] == 2).mean() > 0.1: continue
                a = a.copy(); a[[0, -1], :] = 0; a[:, [0, -1]] = 0
                _stamps.append(a)
    return _stamps

def place(rng, canvas, lab, printink, a, x, y, col=None, k=None):
    """stamp alpha patch a (top-left x,y) as pen ink; label 1 where it is clearly ink and not on print, 2 on its soft rim"""
    if col is None: col, k = pen(rng)
    a = np.clip(a * k * rng.uniform(0.9, 1.25), 0, 1)
    r2 = blend(canvas, a, col, x, y)
    if r2 is None: return
    sl, ac = r2; sub = lab[sl]; on = (ac > 0.22) & (printink[sl] == 0) & (sub != 2); sub[on] = 1
    edge = (ac > 0.08) & (ac <= 0.22) & (sub == 0) & (printink[sl] == 0); sub[edge] = 2

def answer_letter(rng, size):
    txt = str(rng.choice(['A', 'B', 'C', 'D', 'E', 'A', 'B', 'C', 'D', 'AB', 'BD', 'ACE', 'DE', 'BC']))
    a = text_mask(rng, txt, str(rng.choice(HAND_LATIN)), max(12, int(size)))
    if a is None: return None
    if rng.random() < 0.5: a = cv2.erode(a, np.ones((2, 2), np.uint8))
    return cv2.GaussianBlur(a, (0, 0), rng.uniform(0.4, 0.9))

def add_handwriting(rng, canvas, lab, printink, n_lo=1, n_hi=7, on_print=0.5):
    """draw pen marks on canvas (float32 BGR). lab gets 1 where the pen is, except where it runs over print ink."""
    H, W = lab.shape; ys, xs = np.nonzero(printink)
    for _ in range(int(rng.integers(n_lo, n_hi + 1))):
        col, k = pen(rng); r = rng.random()
        if r < 0.42:
            kind = str(rng.choice(['circle', 'circle', 'slash', 'slash', 'underline', 'strike', 'check', 'bracket', 'scribble', 'scribble'])); a = mark(rng, kind)
            target = kind in ('circle', 'slash', 'underline', 'strike', 'bracket') or rng.random() < on_print
        elif r < 0.72: a = hand_text(rng); target = rng.random() < 0.25
        else:
            st = stamps(); a = st[int(rng.integers(len(st)))].copy(); sc = rng.uniform(0.6, 1.5)
            a = cv2.resize(a, None, fx=sc, fy=sc * rng.uniform(0.9, 1.1), interpolation=cv2.INTER_LINEAR)
            if rng.random() < 0.5: a = a[:, ::-1] if rng.random() < 0.3 else a
            target = rng.random() < 0.25
        a = np.clip(a * k * rng.uniform(0.9, 1.25), 0, 1)
        if target and len(ys): i = int(rng.integers(len(ys))); x, y = int(xs[i]) - a.shape[1] // 2 + int(rng.integers(-3, 4)), int(ys[i]) - a.shape[0] // 2 + int(rng.integers(-3, 4))
        else: x, y = int(rng.integers(-a.shape[1] // 3, W - a.shape[1] // 2)), int(rng.integers(-a.shape[0] // 3, H - a.shape[0] // 2))
        r2 = blend(canvas, a, col, x, y)
        if r2 is None: continue
        sl, ac = r2; sub = lab[sl]; on = (ac > 0.22) & (printink[sl] == 0) & (sub != 2); sub[on] = 1
        edge = (ac > 0.08) & (ac <= 0.22) & (sub == 0) & (printink[sl] == 0); sub[edge] = 2    # the soft rim of a stroke: either answer is fine

def degrade(rng, im, lo=0.45):
    """photo-like loss: resolution, blur, jpeg, noise"""
    h, w = im.shape[:2]
    if rng.random() < 0.8:
        f = rng.uniform(lo, 1.0); small = cv2.resize(im, (max(8, int(w * f)), max(8, int(h * f))), interpolation=cv2.INTER_AREA)
        if rng.random() < 0.5: small = cv2.GaussianBlur(small, (0, 0), rng.uniform(0.3, 0.9))
        im = cv2.resize(small, (w, h), interpolation=cv2.INTER_CUBIC)
    elif rng.random() < 0.5: im = cv2.GaussianBlur(im, (0, 0), rng.uniform(0.3, 1.0))
    im = im + rng.normal(0, rng.uniform(0, 3.5), im.shape)
    im = np.clip(im, 0, 255).astype(np.uint8)
    if rng.random() < 0.7:
        ok, enc = cv2.imencode('.jpg', im, [cv2.IMWRITE_JPEG_QUALITY, int(rng.uniform(35, 92))]); im = cv2.imdecode(enc, 1)
    return im

def synth_page(rng):
    """a rendered exam-like crop: text lines, options, formulas, a table, a graph with printed curves, a boxed note"""
    H = W = S + 64; canvas = paper(rng, H, W); ink = np.zeros((H, W), np.float32)
    path, idx = PRINT_FONTS[int(rng.integers(len(PRINT_FONTS)))]; size = int(rng.uniform(14, 25)); lh = int(size * rng.uniform(1.25, 1.9))
    def put(a, x, y):
        h, w = a.shape; x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + w), min(H, y + h)
        if x1 > x0 and y1 > y0: ink[y0:y1, x0:x1] = np.maximum(ink[y0:y1, x0:x1], a[y0 - y:y1 - y, x0 - x:x1 - x])
    y = int(rng.uniform(-10, 20)); x_left = int(rng.uniform(-40, 50)); slots = []
    while y < H:
        r = rng.random()
        if r < 0.12 and y < H - 130:   # a graph: axes + smooth printed curves + labels
            gx, gy, gw, gh = int(rng.uniform(10, W - 220)), y + 8, int(rng.uniform(110, 200)), int(rng.uniform(80, 130)); m = np.zeros((H * 2, W * 2), np.uint8)
            t = 2 if rng.random() < 0.7 else 3
            cv2.line(m, (gx * 2, gy * 2), (gx * 2, (gy + gh) * 2), 255, t, cv2.LINE_AA); cv2.line(m, (gx * 2, (gy + gh) * 2), ((gx + gw) * 2, (gy + gh) * 2), 255, t, cv2.LINE_AA)
            for _ in range(int(rng.integers(1, 4))):
                tt = np.linspace(0, 1, 60); kind = rng.integers(4)
                yy = [np.exp(-3 * tt) * rng.uniform(0.5, 1), tt ** rng.uniform(0.5, 2.5) * rng.uniform(0.4, 1), 0.5 + 0.4 * np.sin(tt * rng.uniform(2, 7)), 1 / (1 + 12 * (tt - rng.uniform(0.2, 0.6)) ** 2) * rng.uniform(0.5, 1)][kind]
                p = np.stack([(gx + 6 + tt * (gw - 12)) * 2, (gy + gh - 4 - yy * (gh - 12)) * 2], 1).astype(np.int32)
                cv2.polylines(m, [p], False, 255, int(rng.integers(2, 5)), cv2.LINE_AA)
            if rng.random() < 0.4:
                for i in range(1, 5): cv2.line(m, ((gx + gw * i // 5) * 2, gy * 2), ((gx + gw * i // 5) * 2, (gy + gh) * 2), 255, 1, cv2.LINE_AA); cv2.line(m, (gx * 2, (gy + gh * i // 5) * 2), ((gx + gw) * 2, (gy + gh * i // 5) * 2), 255, 1, cv2.LINE_AA)
            if rng.random() < 0.3:      # bars
                for i in range(int(rng.integers(8, 30))): bx = gx + 4 + int(rng.uniform(0, gw - 10)); bh = int(rng.uniform(5, gh - 8)); cv2.rectangle(m, (bx * 2, (gy + gh - bh) * 2), (bx * 2 + 5, (gy + gh) * 2), 255, -1)
            ink[:] = np.maximum(ink, cv2.resize(m, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255)
            for _ in range(4):
                a = text_mask(rng, str(rng.choice(['0', '20', '0.2 m', 'T (°C)', 'P', 'atm', '1 m', 'D', 'A', '80', '位能', '5 m', '500'])), NOTO + 'NotoSansCJK-Regular.ttc', int(size * 0.7), 3)
                if a is not None: put(a, gx + int(rng.uniform(-20, gw)), gy + int(rng.uniform(-5, gh + 8)))
            y += gh + 30; continue
        if r < 0.30 and r >= 0.22 and y < H - 110:   # a printed structural formula: bonds at 30° steps, double bonds, atom labels
            m = np.zeros((H * 3, W * 3), np.uint8); px, py = rng.uniform(40, W - 120), y + rng.uniform(40, 70); bl = rng.uniform(20, 34); th = int(rng.integers(3, 6)); pts = [(px, py)]; labels = []
            for _ in range(int(rng.integers(4, 10))):
                x0, y0 = pts[int(rng.integers(len(pts)))] if rng.random() < 0.35 else pts[-1]
                ang = np.deg2rad(rng.choice([30, -30, 90, -90, 150, -150, 0, 180])); x1, y1 = x0 + bl * np.cos(ang), y0 - bl * np.sin(ang)
                if not (8 < x1 < W - 8 and y - 5 < y1 < y + 120): continue
                gap = 0.28 if rng.random() < 0.5 else 0.0    # leave room for an atom label at the far end
                xa, ya, xb, yb = x0 + (x1 - x0) * 0.12, y0 + (y1 - y0) * 0.12, x0 + (x1 - x0) * (1 - gap), y0 + (y1 - y0) * (1 - gap)
                order = rng.choice([1, 1, 1, 2, 2, 3]); nx, ny = -(y1 - y0) / bl, (x1 - x0) / bl
                for k in ([0] if order == 1 else [-1.6, 1.6] if order == 2 else [-2.6, 0, 2.6]):
                    cv2.line(m, (int((xa + nx * k) * 3), int((ya + ny * k) * 3)), (int((xb + nx * k) * 3), int((yb + ny * k) * 3)), 255, th, cv2.LINE_AA)
                if gap: labels.append((x1, y1))
                pts.append((x1, y1))
            ink[:] = np.maximum(ink, cv2.resize(m, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255)
            for lx, ly in labels:
                fp, fi = (NOTO + 'NotoSansCJK-Regular.ttc', 3) if rng.random() < 0.6 else (path, idx)
                a = text_mask(rng, str(rng.choice(['N', 'O', 'CH3', 'H2C', 'OH', 'H', 'Cl', 'C', 'NH2', 'O', 'S', 'F'])), fp, int(rng.uniform(12, 18)), fi)
                if a is not None: put(a, int(lx - a.shape[1] / 2), int(ly - a.shape[0] / 2))
            y += 125; continue
        if r < 0.22 and y < H - 90:    # a table
            cols, rows = int(rng.integers(3, 8)), int(rng.integers(2, 5)); cw, rh = int(rng.uniform(38, 80)), int(size * 1.6); tx = int(rng.uniform(0, 60)); m = np.zeros((H * 2, W * 2), np.uint8)
            for c in range(cols + 1): cv2.line(m, ((tx + c * cw) * 2, y * 2), ((tx + c * cw) * 2, (y + rows * rh) * 2), 255, 2, cv2.LINE_AA)
            for rr in range(rows + 1): cv2.line(m, (tx * 2, (y + rr * rh) * 2), ((tx + cols * cw) * 2, (y + rr * rh) * 2), 255, 2, cv2.LINE_AA)
            ink[:] = np.maximum(ink, cv2.resize(m, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255)
            for c in range(cols):
                for rr in range(rows):
                    a = text_mask(rng, str(rng.choice(['419', '3052', '1.5', '2.0', 'IE₁', '甲', '乙', '元素', '電負度', 'X', 'E₁(X)', '40', '12', '17.5', 'NH₄⁺', 'C₂H₆', '(a)'])), path, int(size * 0.85), idx)
                    if a is not None and rng.random() < 0.85: put(a, tx + c * cw + 6, y + rr * rh + 4)
            y += rows * rh + 12; continue
        # a text line made of sentence pieces, options and formulas
        x = x_left + (int(rng.uniform(10, 40)) if rng.random() < 0.3 else 0)
        if rng.random() < 0.3:          # "12.(   )" : a question number with an answer bracket, the way these exams are laid out
            head = f"{int(rng.integers(1, 30))}." + ('(    )' if rng.random() < 0.6 else ' ')
            a = text_mask(rng, head, path, size, idx)
            if a is not None: put(a, x, y); slots.append((x + a.shape[1] * rng.uniform(0.35, 0.75), y + a.shape[0] * 0.5, 'ans')); slots.append((x + a.shape[1] * 0.22, y + a.shape[0] * 0.5, 'num')) if rng.random() < 0.75 else None; x += a.shape[1] + 4
        while x < W:
            rr = rng.random()
            if rr < 0.55: s = str(rng.choice(SENT)); st = int(rng.integers(0, max(1, len(s) - 6))); piece = s[st:st + int(rng.integers(4, 22))]
            elif rr < 0.8: piece = str(rng.choice(FORMULA))
            else: piece = str(rng.choice(OPTS)) + str(rng.choice(FORMULA + SENT))[:8]; slots.append((x + size * 0.8, y + size * 0.6, 'opt'))
            bold = 1 if rng.random() < 0.06 else 0
            a = text_mask(rng, piece, path, size, idx, bold)
            if a is None: break
            if rng.random() < 0.04: a[-3:-1, :] = 1.0          # printed underline
            put(a, x, y); x += a.shape[1] + int(rng.uniform(4, 26))
            if rng.random() < 0.1: break
        if rng.random() < 0.05:        # a printed frame around the line
            m = np.zeros((H, W), np.uint8); cv2.rectangle(m, (max(0, x_left - 4), y - 2), (min(W - 1, x), y + lh - 4), 255, 1); ink[:] = np.maximum(ink, m.astype(np.float32) / 255)
        y += lh + (int(rng.uniform(6, 30)) if rng.random() < 0.15 else 0)
    c = rng.uniform(10, 70); canvas = canvas * (1 - ink[:, :, None] * rng.uniform(0.8, 1.0)) + c * ink[:, :, None] * rng.uniform(0.8, 1.0)
    lab = np.zeros((H, W), np.uint8)
    pink = (ink > 0.3).astype(np.uint8)
    for sx, sy, kind in slots:         # answers written into the brackets / over the question number, options circled or struck
        if rng.random() > 0.55: continue
        if kind == 'ans': a = answer_letter(rng, size * rng.uniform(1.0, 2.2)); sx += rng.uniform(-size, size * 0.3)
        else: a = mark(rng, str(rng.choice(['circle', 'circle', 'slash', 'slash', 'check'])))
        if a is not None: place(rng, canvas, lab, pink, a, int(sx - a.shape[1] / 2 + rng.uniform(-3, 3)), int(sy - a.shape[0] / 2 + rng.uniform(-3, 3)))
    add_handwriting(rng, canvas, lab, pink, 2, 10)
    # small rotation / scale like an imperfect scan, then crop
    ang, sc = rng.uniform(-1.5, 1.5), rng.uniform(0.85, 1.3); M = cv2.getRotationMatrix2D((W / 2, H / 2), ang, sc)
    canvas = cv2.warpAffine(canvas, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT); lab = cv2.warpAffine(lab, M, (W, H), flags=cv2.INTER_NEAREST, borderMode=cv2.BORDER_REFLECT)
    o = 32
    return degrade(rng, canvas[o:o + S, o:o + S]), lab[o:o + S, o:o + S]

_pages = None
def pages():
    global _pages
    if _pages is None:
        _pages = []
        for n in TRAIN:
            im = cv2.imread(f'{ROOT}/pages/{n}.png'); lab = cv2.imread(f'{ROOT}/lab/{n}.png', 0); ink = cv2.imread(f'{ROOT}/lab/{n}_ink.png', 0) > 0
            _pages.append((im, lab, (ink & (lab == 0)).astype(np.uint8)))
    return _pages

def real_page(rng):
    P = pages(); im, lab, pink = P[int(rng.integers(len(P)))]; H, W = lab.shape
    sc = rng.uniform(0.8, 1.25); cs = int(S / sc); x, y = int(rng.integers(0, W - cs)), int(rng.integers(0, H - cs))
    c = im[y:y + cs, x:x + cs].astype(np.float32); l = lab[y:y + cs, x:x + cs].copy(); pk = pink[y:y + cs, x:x + cs]
    interp = cv2.INTER_AREA if sc < 1 else cv2.INTER_CUBIC
    c = cv2.resize(c, (S, S), interpolation=interp); l = cv2.resize(l, (S, S), interpolation=cv2.INTER_NEAREST); pk = cv2.resize(pk, (S, S), interpolation=cv2.INTER_NEAREST)
    c = c * rng.uniform(0.8, 1.2) + rng.uniform(-15, 15)                                  # exposure
    if rng.random() < 0.3: c = c + rng.uniform(-10, 10, 3)[None, None, :]                # white balance
    c = np.clip(c, 0, 255)
    if rng.random() < 0.6: add_handwriting(rng, c, l, pk, 1, 5)
    c = np.clip(c, 0, 255)
    if rng.random() < 0.35: c = degrade(rng, c, 0.7).astype(np.float32)
    return c.astype(np.uint8), l

def make_sample(rng):
    return real_page(rng) if rng.random() < 0.6 else synth_page(rng)

if __name__ == '__main__':
    import sys
    rng = np.random.default_rng(1); tiles = []
    for i in range(12):
        im, lab = (synth_page(rng) if i % 2 else real_page(rng)); v = im.copy(); v[lab == 1] = (0, 0, 255); v[lab == 2] = (0, 200, 255)
        tiles.append(np.hstack([im, v]))
    cv2.imwrite(ROOT + '/view/samples.jpg', np.vstack([np.hstack(tiles[i:i + 2]) for i in range(0, 6, 2)]), [cv2.IMWRITE_JPEG_QUALITY, 85])
    print('stamps', len(stamps()))
