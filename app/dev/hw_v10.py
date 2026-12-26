"""reconstruction model: photo → clean print and clean pen, each redrawn at twice the working resolution"""
import data, v4, g10, train as T0, numpy as np, cv2, torch, torch.nn as nn, torch.nn.functional as F, os, sys, time, multiprocessing as mp
S = 256
class Net(v4.Net):
    def __init__(s, c=(32, 56, 88, 128, 160)):
        super().__init__(c); s.fin = nn.Sequential(v4.cb(3 + 8, 24), nn.Conv2d(24, 8, 3, padding=1), nn.PixelShuffle(2)) # out: 0 pen, 1 print
def warm(n, p):
    sd = {k: v for k, v in torch.load(p).items() if not k.startswith('fin')}; print(n.load_state_dict(sd, strict=False).missing_keys); return n
def gen(a):
    seed, n, real = a; cv2.setNumThreads(1); rng = np.random.default_rng(seed); X = np.zeros((n, S, S, 3), np.uint8)
    if real:
        Y = np.zeros((n, S, S), np.uint8); Z = np.zeros((n, 2 * S, 2 * S), np.uint8)
        for i in range(n):
            im, lab = data.real_page(rng); im = im.copy()
            X[i], Y[i], Z[i] = im, lab, strength(im)
        return X, Y, Z, 0
    P = np.zeros((n, 2 * S, 2 * S), np.uint8); H = P.copy()
    for i in range(n): X[i], P[i], H[i] = g10.synth(rng)
    return X, P, H
def tens(x, rng_on=True):
    b = torch.from_numpy(np.ascontiguousarray(x[..., ::-1].transpose(0, 3, 1, 2))).float().div(255); n = len(b)
    if rng_on: g = torch.rand(n, 1, 1, 1) * .5 + .75; b = (b.clamp(min=1e-3) ** g * (.8 + .25 * torch.rand(n, 1, 1, 1) + .1 * torch.rand(n, 3, 1, 1))).clamp(0, 1)
    return b.to(memory_format=torch.channels_last)
NUM = [(46, 88, 64, 112), (48, 158, 66, 178), (48, 206, 66, 226), (48, 264, 66, 286), (46, 330, 66, 352)]
@torch.no_grad()
def evaluate(net):
    net.eval(); r = {}
    for n in ('n04', 'n11', 'n10'):
        im = cv2.imread(f'pages/{n}.png'); lab = cv2.imread(f'lab/{n}.png', 0); ink = cv2.imread(f'lab/{n}_ink.png', 0) > 0; h, w = im.shape[0] // 32 * 32, im.shape[1] // 32 * 32
        m = h // 64 * 32; t = T0.to_t(im[:h, :w]); p = np.concatenate([F.max_pool2d(net(t[:, :, :m + 64]), 2)[0, 1, :m].numpy(), F.max_pool2d(net(t[:, :, m - 64:]), 2)[0, 1, 64:].numpy()]) > 0; lab, ink = lab[:h, :w], ink[:h, :w]
        if n == 'n10': r['num'] = round(float(np.mean([p[b:y, a:x][ink[b:y, a:x]].mean() for a, b, x, y in NUM])), 2)
        else: r[n] = (round(float((~p)[ink & (lab == 1)].mean()), 3), round(float((~p)[ink & (lab == 0)].mean()), 4))
    return r
def loss_s(lg, P, H): # the weight depends on the place, never on the answer: otherwise strokes come out too fat
    t = torch.stack([H, P], 1); b = F.binary_cross_entropy_with_logits(lg, t, reduction='none'); z = F.max_pool2d(torch.maximum(P, H)[:, None], 9, 1, 4); hz = F.max_pool2d(H[:, None], 7, 1, 3); w = torch.cat([.25 + z + .6 * hz, .25 + z + 1.6 * hz * (P > .3)[:, None] + .8 * hz], 1); q = torch.sigmoid(lg); return (b * w).sum() / w.sum() + .7 * ((q - t).abs() * w).sum() / w.sum()
def loss_r(lg, y, s2): # real pages: which ink is whose comes from the labels, how thick it is comes from the photo itself
    y2 = F.interpolate(y[:, None].float(), scale_factor=2.0, mode='nearest')[:, 0].long(); core = (s2 > .9).float(); pen = core * ((y2 == 1) | (y2 == 4) | (y2 == 5)).float(); pr = core * ((y2 == 0) | (y2 == 3) | (y2 == 4)).float(); bare = s2 < .1
    o1 = ((core > 0) & (y2 != 2) | bare).float(); o2 = ((core > 0) & (y2 != 2) & (y2 != 5) | bare).float(); t = torch.stack([pen, pr], 1); w = torch.stack([o1 * (.3 + 1.2 * core), o2 * (.3 + 1.2 * core + .8 * pen)], 1); b = F.binary_cross_entropy_with_logits(lg, t, reduction='none'); q = torch.sigmoid(lg); return (b * w).sum() / w.sum() + .3 * ((q - t).abs() * w).sum() / w.sum()
def strength(im): # how much ink at every half pixel, 0..1
    g = cv2.GaussianBlur(cv2.cvtColor(cv2.resize(im, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC), cv2.COLOR_BGR2GRAY), (0, 0), .9); bg = cv2.GaussianBlur(cv2.medianBlur(cv2.morphologyEx(cv2.GaussianBlur(g, (0, 0), 2), cv2.MORPH_CLOSE, np.ones((33, 33), np.uint8)), 31), (0, 0), 7).astype(np.float32)
    d = 1 - g / np.maximum(bg, 1); m = d > .16; lo = float(np.percentile(d[m], 80)) if m.sum() > 300 else .5; loc = np.maximum(cv2.GaussianBlur(cv2.dilate(d, np.ones((7, 7), np.uint8)), (0, 0), 3), lo * .72); s = np.clip((d / loc - .40) / .34, 0, 1); z = np.full(g.shape, 128, np.uint8); z[(d / loc > .86) & (d > .12)] = 255; z[cv2.dilate((d > .035).astype(np.uint8), np.ones((3, 3), np.uint8)) == 0] = 0; return z
mp.set_start_method('forkserver', force=True) if __name__ == '__main__' else None
if __name__ == '__main__':
    steps, lr, tag, src = int(sys.argv[1]), float(sys.argv[2]), sys.argv[3], sys.argv[4]; torch.set_num_threads(2); torch.manual_seed(0); np.random.seed(int(time.time()) % 9999); bs, br = 6, 3; N = 80
    net = Net(); warm(net, src) if '--resume' not in sys.argv else net.load_state_dict(torch.load(src)); net = net.to(memory_format=torch.channels_last); ema = Net(); ema.load_state_dict(net.state_dict())
    opt = torch.optim.AdamW(net.parameters(), lr=lr, weight_decay=1e-3); sched = torch.optim.lr_scheduler.OneCycleLR(opt, lr, total_steps=steps, pct_start=.06); sd = int(time.time()) % 1000000 * 100; t0 = time.time()
    with mp.Pool(2, maxtasksperchild=8) as p: sy = p.map(gen, [(sd + i, N, 0) for i in range(12)]); re = p.map(gen, [(sd + 5000 + i, 160, 1) for i in range(4)])
    print('pool', round(time.time() - t0), flush=True); pool = mp.Pool(1, maxtasksperchild=12, initializer=os.nice, initargs=(5,)); gi = 100; pend = None; run = None; t0 = time.time(); made = 0
    for step in range(steps):
        if pend is not None and pend.ready():
            r = pend.get(); made += 1; (sy if len(r) == 3 else re).append(r); sy, re = sy[-18:], re[-6:]; pend = None
        if pend is None and made * N < step * bs * .55: gi += 1; pend = pool.apply_async(gen, ((sd + gi, 160 if gi % 4 == 0 else N, int(gi % 4 == 0)),))
        A = [(np.random.randint(len(sy)), np.random.randint(N)) for _ in range(bs)]; B = [(np.random.randint(len(re)), np.random.randint(160)) for _ in range(br)]
        x = tens(np.stack([sy[a][0][b] for a, b in A] + [re[a][0][b] for a, b in B])); f = lambda k: torch.from_numpy(np.stack([sy[a][k][b] for a, b in A])).float().div(255); yr = torch.from_numpy(np.stack([re[a][1][b] for a, b in B])).long()
        net.train()
        with torch.autocast('cpu', torch.bfloat16): lg = net(x)
        lg = lg.float(); l1 = loss_s(lg[:bs], f(1), f(2)); l2 = loss_r(lg[bs:], yr, torch.from_numpy(np.stack([re[a][2][b] for a, b in B])).float().div(255)); loss = l1 + .7 * l2; opt.zero_grad(); loss.backward(); torch.nn.utils.clip_grad_norm_(net.parameters(), 2.); opt.step(); sched.step(); z = np.array([l1.item(), l2.item()]); run = z if run is None else .98 * run + .02 * z
        with torch.no_grad():
            m = min(.998, (step + 1) / (step + 20))
            for a, b in zip(ema.state_dict().values(), net.state_dict().values()): a.copy_(b) if not a.dtype.is_floating_point else a.lerp_(b, 1 - m)
        if step % 250 == 249 or step == steps - 1: print(step + 1, 'loss %.4f %.4f' % tuple(run), f'{(time.time() - t0) / (step + 1):.2f}s/step made {made}', evaluate(ema) if step % 500 == 499 or step == steps - 1 else '', flush=True); torch.save(ema.state_dict(), f'{tag}.pt')
    pool.terminate()
