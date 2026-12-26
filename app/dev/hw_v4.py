"""second generation handwriting model: two answers per pixel (is there pen? is there print?) so a pen line can be lifted off the print it crosses.
labels: 0 bare paper, 1 pen, 2 ignore, 3 print, 4 pen on top of print"""
import data, numpy as np, cv2, torch, torch.nn as nn, torch.nn.functional as F, os, sys, time, json, base64, multiprocessing as mp
S = data.S
def _pages():
    if data._pages is None:
        data._pages = []
        for n in data.TRAIN:
            im = cv2.imread(f'pages/{n}.png'); lab = cv2.imread(f'lab4/{n}.png', 0); ink = cv2.imread(f'lab/{n}_ink.png', 0) > 0; data._pages.append((im, lab, (ink & ((lab == 0) | (lab == 3))).astype(np.uint8)))
    return data._pages
data.pages = _pages
def cb(i, o, k=3): return nn.Sequential(nn.Conv2d(i, o, k, padding=k // 2, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True))
def dbl(i, o): return nn.Sequential(cb(i, o), cb(o, o))
class Net(nn.Module):
    def __init__(s, c=(32, 56, 88, 128, 160)):
        super().__init__(); s.e = nn.ModuleList([dbl(12, c[0])] + [dbl(c[i], c[i + 1]) for i in range(4)])
        s.d = nn.ModuleList([dbl(c[i + 1] + c[i], c[i]) for i in range(4)]); s.up = nn.Conv2d(c[0], 32, 3, padding=1); s.fin = nn.Sequential(cb(3 + 8, 12), nn.Conv2d(12, 2, 3, padding=1))
    def forward(s, x):
        f = []; y = F.pixel_unshuffle(x, 2)
        for i, e in enumerate(s.e): y = e(F.max_pool2d(y, 2) if i else y); f.append(y)
        for i in (3, 2, 1, 0): y = s.d[i](torch.cat([F.interpolate(y, scale_factor=2.0, mode='nearest'), f[i]], 1))
        return s.fin(torch.cat([x, F.pixel_shuffle(s.up(y), 2)], 1))
# --- labels: pen pixels are recorded even where they cross print ---
def _paste(rng, canvas, lab, pink, a, x, y):
    col, k = data.pen(rng); a = np.clip(a * k * rng.uniform(0.9, 1.25), 0, 1)
    r = data.blend(canvas, a, col, x, y)
    if r is None: return
    sl, ac = r; sub = lab[sl]; pk = pink[sl] > 0; ok = (sub != 2) & (sub != 5)
    sub[(ac > 0.22) & ~pk & ok] = 1; sub[(ac > 0.22) & pk & ok] = 4; sub[(ac > 0.07) & (ac <= 0.22) & (sub == 0)] = 2
data.place = lambda rng, canvas, lab, pink, a, x, y, col=None, k=None: _paste(rng, canvas, lab, pink, a, x, y)
KIND = ['circle', 'circle', 'slash', 'slash', 'slash', 'underline', 'strike', 'check', 'bracket', 'scribble', 'scribble']
def add_hw(rng, canvas, lab, pink, lo=1, hi=7, on_print=0.5):
    H, W = lab.shape; ys, xs = np.nonzero(pink)
    for _ in range(int(rng.integers(lo, hi + 1))):
        r = rng.random()
        if r < 0.46: kind = str(rng.choice(KIND)); a = data.mark(rng, kind); target = kind in ('circle', 'slash', 'underline', 'strike', 'bracket') or rng.random() < on_print
        elif r < 0.7: a = data.hand_text(rng); target = rng.random() < 0.3
        else:
            st = data.stamps(); a = st[int(rng.integers(len(st)))]; sc = rng.uniform(0.6, 1.5); a = cv2.resize(a, None, fx=sc, fy=sc * rng.uniform(0.9, 1.1)); target = rng.random() < 0.3
            if rng.random() < 0.15: a = a[:, ::-1]
        if target and len(ys): i = int(rng.integers(len(ys))); x, y = int(xs[i]) - a.shape[1] // 2 + int(rng.integers(-3, 4)), int(ys[i]) - a.shape[0] // 2 + int(rng.integers(-3, 4))
        else: x, y = int(rng.integers(-a.shape[1] // 3, W - a.shape[1] // 2)), int(rng.integers(-a.shape[0] // 3, H - a.shape[0] // 2))
        _paste(rng, canvas, lab, pink, a, x, y)
def hook(rng, canvas, lab, pink, lo=1, hi=7, on_print=0.5):
    lab[(pink > 0) & (lab == 0)] = 3; add_hw(rng, canvas, lab, pink, lo, hi, on_print)
data.add_handwriting = hook
def sample(rng):
    r = rng.random()
    if r < 0.5:
        im, lab = data.real_page(rng)
        # pages that got no extra pen: mark their print from darkness
        if not (lab == 3).any() and (lab == 0).any():
            g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32); bg = cv2.GaussianBlur(cv2.morphologyEx(g, cv2.MORPH_CLOSE, np.ones((21, 21), np.uint8)), (0, 0), 6); q = g / np.maximum(bg, 1); lab[(lab == 0) & (q < 0.72)] = 3; lab[(lab == 0) & (q < 0.85)] = 2
    else: im, lab = data.synth_page(rng)
    if rng.random() < 0.25: # local shadow, as when a hand or phone is above the paper
        h, w = lab.shape; yy, xx = np.mgrid[0:h, 0:w].astype(np.float32); t = np.deg2rad(rng.uniform(0, 360)); d = (xx - w * rng.uniform(.2, .8)) * np.cos(t) + (yy - h * rng.uniform(.2, .8)) * np.sin(t); im = np.clip(im * (1 - rng.uniform(.1, .45) / (1 + np.exp(-d / rng.uniform(3, 30))))[:, :, None], 0, 255).astype(np.uint8)
    return im, lab
def gen(a):

    if not getattr(gen, 'x', 0): gen.x = 1; os.nice(5)
    seed, n = a; cv2.setNumThreads(1); rng = np.random.default_rng(seed); X = np.zeros((n, S, S, 3), np.uint8); Y = np.zeros((n, S, S), np.uint8)
    for i in range(n): X[i], Y[i] = sample(rng)
    return X, Y
def decide(lg, pen=0.0, pr=0.0): return (lg[0] > pen) & (lg[1] < pr)
@torch.no_grad()
def evaluate(net, ths=((-0.5, 0.0), (0, 0), (0, 1.0))):
    net.eval(); import train; r = {}
    for n, im, lab, ink in train.val_pages():
        h, w = im.shape[:2]; h, w = h // 32 * 32, w // 32 * 32; lg = net(train.to_t(im[:h, :w]))[0].numpy(); lab, ink = lab[:h, :w], ink[:h, :w]; hw, pr = ink & (lab == 1), ink & (lab == 0)
        r[n] = [(round(float((decide(lg, *t) & hw).sum() / hw.sum()), 3), round(float((decide(lg, *t) & pr).sum() / pr.sum()), 4)) for t in ths]
    return r
if __name__ == '__main__':
    if sys.argv[1] == 'time':
        net = Net().to(memory_format=torch.channels_last); print('params', sum(p.numel() for p in net.parameters())); x = torch.rand(8, 3, S, S).to(memory_format=torch.channels_last)
        for ac in (0, 1):
            for i in range(4):
                t = time.time()
                with torch.autocast('cpu', torch.bfloat16, enabled=bool(ac)): l = net(x).float().mean()
                l.backward(); print(ac, round(time.time() - t, 2))
        t = time.time(); X, Y = gen((1, 40)); print('gen/sample', (time.time() - t) / 40); print(np.bincount(Y.ravel(), minlength=5) / Y.size)
        C = np.array([[255, 255, 255], [0, 0, 255], [0, 220, 255], [60, 60, 60], [255, 0, 200]], np.uint8); cv2.imwrite('view/v4.jpg', np.vstack([np.hstack([np.vstack([X[i], C[Y[i]]]) for i in range(j, j + 8)]) for j in (0, 8)])); sys.exit()
    steps, lr, tag = int(sys.argv[1]), float(sys.argv[2]), sys.argv[3]; bs = 10; torch.set_num_threads(2); torch.manual_seed(0); np.random.seed(0)
    net = Net().to(memory_format=torch.channels_last); 
    if '--from' in sys.argv: net.load_state_dict(torch.load(sys.argv[sys.argv.index('--from') + 1]))
    ema = Net(); ema.load_state_dict(net.state_dict()); opt = torch.optim.AdamW(net.parameters(), lr=lr, weight_decay=1e-3); sched = torch.optim.lr_scheduler.OneCycleLR(opt, lr, total_steps=steps, pct_start=0.08)
    P = 480; pool = mp.Pool(1); sd = int(time.time()) % 100000 * 1000; q = []; t0 = time.time()
    with mp.Pool(2) as p0: parts = p0.map(gen, [(sd + i, 160) for i in range(6)])
    keep = parts; gi = 10; pend = pool.apply_async(gen, ((sd + gi, 160),)); it = 0; run = 0; print('first pool', round(time.time() - t0), flush=True); t0 = time.time(); order = []
    for step in range(steps):
        if pend.ready() and step * 7 > (gi - 10) * 160:
            keep.append(pend.get()); keep = keep[-40:]; gi += 1; pend = pool.apply_async(gen, ((sd + gi, 160),))
        ii = [(np.random.randint(len(keep)), np.random.randint(160)) for _ in range(bs)]
        x = np.stack([keep[a][0][b] for a, b in ii]); y = np.stack([keep[a][1][b] for a, b in ii])
        xb = torch.from_numpy(np.ascontiguousarray(x[..., ::-1].transpose(0, 3, 1, 2))).float().div(255); yb = torch.from_numpy(y).long()
        g = torch.rand(bs, 1, 1, 1) * 0.5 + 0.75; xb = (xb.clamp(min=1e-3) ** g * (0.85 + 0.3 * torch.rand(bs, 3, 1, 1) * 0.4 + 0.15 * torch.rand(bs, 1, 1, 1))).clamp(0, 1).to(memory_format=torch.channels_last)
        net.train()
        with torch.autocast('cpu', torch.bfloat16): lg = net(xb)
        lg = lg.float(); pen = ((yb == 1) | (yb == 4) | (yb == 5)).float(); pr = ((yb == 3) | (yb == 4)).float(); ok = (yb != 2).float(); ink = (yb >= 1).float() * ok
        near = F.max_pool2d(pen[:, None], 13, 1, 6)[:, 0]; w = ok * (0.3 + 2.2 * ink); w1 = w * (1 + 1.5 * (yb == 5) + 0.6 * (yb == 1)) * torch.where(pen == 1, 1.0, 1.0 + 0.5 * pr)
        l1 = (F.binary_cross_entropy_with_logits(lg[:, 0], pen, reduction='none') * w1).sum() / w1.sum(); l2 = (F.binary_cross_entropy_with_logits(lg[:, 1], pr, reduction='none') * w * (yb != 5) * (1 + 1.5 * (yb == 4) + 0.4 * pr * near)).sum() / w.sum()
        pp = torch.sigmoid(lg[:, 0]) * ok; dice = 1 - (2 * (pp * pen * ok).sum() + 50) / (pp.sum() + (pen * ok).sum() + 50); loss = l1 + 0.7 * l2 + 0.3 * dice
        opt.zero_grad(); loss.backward(); torch.nn.utils.clip_grad_norm_(net.parameters(), 2.0); opt.step(); sched.step(); run = 0.98 * run + 0.02 * loss.item() if step else loss.item()
        with torch.no_grad():
            m = min(0.998, (step + 1) / (step + 20))
            for a, b in zip(ema.state_dict().values(), net.state_dict().values()): a.copy_(b) if not a.dtype.is_floating_point else a.lerp_(b, 1 - m)
        if step % 250 == 249 or step == steps - 1:
            print(step + 1, f'loss {run:.4f} {(time.time() - t0) / (step + 1):.2f}s/step gen {gi}', evaluate(ema) if step % 500 == 499 or step == steps - 1 else '', flush=True); torch.save(ema.state_dict(), f'{tag}.pt')
    pool.terminate()
