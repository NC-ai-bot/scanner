import cv2, json, sys, numpy as np, glob, os
# labels/<n>.json boxes -> lab/<n>.png  (0 print/background, 1 handwriting, 2 ignore) + ink mask; overlay view
os.makedirs('lab', exist_ok=True)
def ink_mask(im):
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32)
    bg = cv2.GaussianBlur(cv2.morphologyEx(g, cv2.MORPH_CLOSE, np.ones((21, 21), np.uint8)), (0, 0), 8)
    r = g / np.maximum(bg, 1)
    return (r < 0.80).astype(np.uint8)
def build(n):
    im = cv2.imread(f'pages/{n}.png'); H, W = im.shape[:2]; L = json.load(open(f'labels/{n}.json'))
    ink = ink_mask(im); lab = np.zeros((H, W), np.uint8)
    hb = np.zeros((H, W), np.uint8); mb = np.zeros((H, W), np.uint8)
    for x0, y0, x1, y1 in L['H']: hb[max(0,y0):y1, max(0,x0):x1] = 1
    for x0, y0, x1, y1 in L['M']: mb[max(0,y0):y1, max(0,x0):x1] = 1
    k = cv2.dilate(ink, np.ones((3, 3), np.uint8))           # join broken strokes a little
    nc, cc, st, _ = cv2.connectedComponentsWithStats(k, 8)
    area = np.bincount(cc.ravel(), minlength=nc); inH = np.bincount(cc.ravel(), weights=hb.ravel(), minlength=nc)
    frac = inH / np.maximum(area, 1); isH = frac >= 0.6; isH[0] = False
    hw = isH[cc] & (k > 0)
    lab[hw] = 1
    lab[(hb > 0) & (k > 0) & ~hw] = 2      # ink inside an H box that belongs to a mostly-outside blob: unsure
    part = (frac > 0.05) & ~isH; part[0] = False
    lab[part[cc] & (k > 0) & (hb == 0)] = np.where(lab[part[cc] & (k > 0) & (hb == 0)] == 0, 0, 0)
    lab[mb > 0] = 2
    lab[(hw) & (mb > 0)] = 2
    cv2.imwrite(f'lab/{n}.png', lab); cv2.imwrite(f'lab/{n}_ink.png', ink * 255)
    v = im.copy(); v[lab == 1] = (0, 0, 255); t = v.copy(); t[lab == 2] = (0, 200, 255); v = cv2.addWeighted(v, 0.6, t, 0.4, 0)
    cv2.imwrite(f'view/{n}_lab.jpg', cv2.resize(v, None, fx=0.75, fy=0.75, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 80])
    print(n, 'hw px', int((lab == 1).sum()), 'ignore px', int((lab == 2).sum()), 'ink px', int(ink.sum()))
for f in sorted(glob.glob('labels/*.json')): build(os.path.basename(f)[:-5])
