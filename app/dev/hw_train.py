import torch, torch.nn as nn, torch.nn.functional as F, numpy as np, cv2, onnx, sys, os, time, json, base64, multiprocessing as mp
import data
torch.set_num_threads(2); torch.manual_seed(0)
def block(i, o): return nn.Sequential(nn.Conv2d(i, o, 3, padding=1), nn.BatchNorm2d(o), nn.ReLU(inplace=True), nn.Conv2d(o, o, 3, padding=1), nn.BatchNorm2d(o), nn.ReLU(inplace=True))
class UNet(nn.Module):
    def __init__(s, c=(12, 24, 48, 72)):
        super().__init__(); s.e1 = block(3, c[0]); s.e2 = block(c[0], c[1]); s.e3 = block(c[1], c[2]); s.e4 = block(c[2], c[3])
        s.d3 = block(c[3] + c[2], c[2]); s.d2 = block(c[2] + c[1], c[1]); s.d1 = block(c[1] + c[0], c[0]); s.out = nn.Conv2d(c[0], 1, 1)
    def forward(s, x):
        a = s.e1(x); b = s.e2(F.max_pool2d(a, 2)); c = s.e3(F.max_pool2d(b, 2)); d = s.e4(F.max_pool2d(c, 2))
        u = s.d3(torch.cat([F.interpolate(d, scale_factor=2.0, mode='nearest'), c], 1)); u = s.d2(torch.cat([F.interpolate(u, scale_factor=2.0, mode='nearest'), b], 1))
        u = s.d1(torch.cat([F.interpolate(u, scale_factor=2.0, mode='nearest'), a], 1)); return s.out(u)
def load_old(net, path='hw_old.onnx'):
    """the shipped model has batch-norm folded into the convs: put those weights in the convs and reset BN to identity"""
    m = onnx.load(path); W = {t.name: onnx.numpy_helper.to_array(t) for t in m.graph.initializer}
    convs = [n for n in m.graph.node if n.op_type == 'Conv']; mods = [mm for mm in net.modules() if isinstance(mm, nn.Conv2d)]
    assert len(convs) == len(mods)
    for n, mm in zip(convs, mods):
        mm.weight.data = torch.tensor(W[n.input[1]].copy()); mm.bias.data = torch.tensor(W[n.input[2]].copy())
    for bn in [mm for mm in net.modules() if isinstance(mm, nn.BatchNorm2d)]:
        bn.weight.data.fill_(1); bn.bias.data.zero_(); bn.running_mean.zero_(); bn.running_var.fill_(1 - bn.eps)
def gen(seed_n):
    seed, n = seed_n; rng = np.random.default_rng(seed); X = np.zeros((n, data.S, data.S, 3), np.uint8); Y = np.zeros((n, data.S, data.S), np.uint8)
    for i in range(n): X[i], Y[i] = data.make_sample(rng)
    return X, Y
def pool(seed, n):
    with mp.Pool(2) as p: parts = p.map(gen, [(seed * 2 + 1, n // 2), (seed * 2 + 2, n - n // 2)])
    return np.concatenate([p[0] for p in parts]), np.concatenate([p[1] for p in parts])
def val_pages():
    out = []
    for n in data.VAL:
        im = cv2.imread(f'pages/{n}.png'); lab = cv2.imread(f'lab/{n}.png', 0); ink = cv2.imread(f'lab/{n}_ink.png', 0) > 0; out.append((n, im, lab, ink))
    return out
def to_t(im): return torch.from_numpy(np.ascontiguousarray(im[:, :, ::-1].transpose(2, 0, 1))).float().div(255)[None]   # the app feeds RGB
@torch.no_grad()
def evaluate(net, th=-0.85):
    net.eval(); res = {}
    for n, im, lab, ink in val_pages():
        lg = net(to_t(im))[0, 0].numpy(); pred = lg > th
        hw = ink & (lab == 1); pr = ink & (lab == 0)
        res[n] = (float((pred & hw).sum() / max(1, hw.sum())), float((pred & pr).sum() / max(1, pr.sum())))
    return res
if __name__ == '__main__':
    steps, bs, lr = int(sys.argv[1]), 8, float(sys.argv[2]) if len(sys.argv) > 2 else 1e-3; tag = sys.argv[3] if len(sys.argv) > 3 else 'new'
    net = UNet(); load_old(net)
    if os.path.exists(f'{tag}.pt') and '--resume' in sys.argv: net.load_state_dict(torch.load(f'{tag}.pt'))
    print('old model on val pages (recall of handwriting ink, print ink wrongly marked):', evaluate(net), flush=True)
    opt = torch.optim.AdamW(net.parameters(), lr=lr, weight_decay=1e-4); sched = torch.optim.lr_scheduler.OneCycleLR(opt, lr, total_steps=steps, pct_start=0.1)
    POOL = 1200; X, Y = pool(0, POOL); pi = 0; gen_id = 1; t0 = time.time(); run = 0
    asyncp = mp.Pool(1); nxt = asyncp.apply_async(gen, ((100 + gen_id, POOL),))
    for step in range(steps):
        if pi + bs > len(X):
            if nxt.ready(): X, Y = nxt.get(); gen_id += 1; nxt = asyncp.apply_async(gen, ((100 + gen_id, POOL),))
            perm = np.random.permutation(len(X)); X, Y = X[perm], Y[perm]; pi = 0
        xb = torch.from_numpy(np.ascontiguousarray(X[pi:pi + bs][:, :, :, ::-1].transpose(0, 3, 1, 2))).float().div(255); yb = torch.from_numpy(Y[pi:pi + bs]); pi += bs
        net.train(); lg = net(xb)[:, 0]
        gray = xb.mean(1); dark = (gray < F.avg_pool2d(gray[:, None], 31, 1, 15)[:, 0] * 0.85).float()          # ink-ish pixels matter most
        w = (yb != 2).float() * (0.25 + 2.5 * dark) * torch.where(yb == 1, 1.0, 1.6)                               # print protection: errors on print ink cost more
        loss = (F.binary_cross_entropy_with_logits(lg, (yb == 1).float(), reduction='none') * w).sum() / w.sum()
        opt.zero_grad(); loss.backward(); opt.step(); sched.step(); run = 0.98 * run + 0.02 * loss.item() if step else loss.item()
        if step % 100 == 99 or step == steps - 1:
            print(step + 1, f'loss {run:.4f}', f'{(time.time() - t0) / (step + 1):.2f}s/step', 'pool', gen_id, evaluate(net) if step % 500 == 499 or step == steps - 1 else '', flush=True)
            torch.save(net.state_dict(), f'{tag}.pt')
    asyncp.terminate()
