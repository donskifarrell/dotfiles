#!/usr/bin/env python3
"""Drive a reims-ctl VM over QMP (unattended install helper).
  qmpctl.py shot OUT.png [scale]    screendump -> png (stdlib only), downscaled by scale (default 2)
  qmpctl.py click X Y [btn]         absolute click, X/Y in screen pixels of the last shot
  qmpctl.py dbl X Y
  qmpctl.py move X Y
  qmpctl.py key KEY [KEY..]         chord, qcodes (meta_l, ret, tab, a, ...)
  qmpctl.py type TEXT               types ASCII text
  qmpctl.py raw CMD [JSON]
"""
import json, os, socket, struct, sys, time, zlib

SOCK = os.environ.get("QMP", os.path.expanduser("~/.local/share/reims-ctl/vms/rexmac/qmp.sock"))
STATE = os.path.expanduser("~/.local/share/rex-mac/.lastsize")


class Q:
    def __init__(self):
        self.s = socket.socket(socket.AF_UNIX)
        self.s.connect(SOCK)
        self.f = self.s.makefile("rw")
        self.f.readline()
        self.cmd("qmp_capabilities")

    def cmd(self, name, args=None):
        m = {"execute": name}
        if args is not None:
            m["arguments"] = args
        self.f.write(json.dumps(m) + "\n")
        self.f.flush()
        while True:
            r = json.loads(self.f.readline())
            if "return" in r or "error" in r:
                if "error" in r:
                    raise SystemExit(f"{name}: {r['error']}")
                return r["return"]


def ppm_to_png(src, dst, scale=2):
    with open(src, "rb") as f:
        data = f.read()
    # P6\nW H\n255\n
    parts = data.split(b"\n", 3)
    w, h = map(int, parts[1].split())
    px = parts[3]
    rows = []
    sw, sh = w // scale, h // scale
    for y in range(sh):
        row = px[(y * scale) * w * 3:(y * scale) * w * 3 + w * 3]
        if scale > 1:
            row = b"".join(row[x * 3 * scale:x * 3 * scale + 3] for x in range(sw))
        rows.append(b"\x00" + row)
    raw = b"".join(rows)

    def chunk(t, d):
        c = struct.pack(">I", len(d)) + t + d
        return c + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", sw, sh, 8, 2, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")
    with open(dst, "wb") as f:
        f.write(png)
    with open(STATE, "w") as f:
        json.dump({"w": w, "h": h, "scale": scale}, f)
    return w, h


def size():
    with open(STATE) as f:
        return json.load(f)


def abs_ev(x, y):
    st = size()
    # coords are in the downscaled png's pixels
    X = int(x * st["scale"] * 32767 / (st["w"] - 1))
    Y = int(y * st["scale"] * 32767 / (st["h"] - 1))
    return [{"type": "abs", "data": {"axis": "x", "value": X}}, {"type": "abs", "data": {"axis": "y", "value": Y}}]


def btn(b, down):
    return {"type": "btn", "data": {"button": b, "down": down}}


def key(k, down):
    return {"type": "key", "data": {"down": down, "key": {"type": "qcode", "data": k}}}


CH = {" ": "spc", "-": "minus", "=": "equal", ".": "dot", ",": "comma", "/": "slash", ";": "semicolon",
      "'": "apostrophe", "[": "bracket_left", "]": "bracket_right", "\\": "backslash", "`": "grave_accent", "\n": "ret"}
SH = {"_": "minus", "+": "equal", ">": "dot", "<": "comma", "?": "slash", ":": "semicolon", '"': "apostrophe",
      "{": "bracket_left", "}": "bracket_right", "|": "backslash", "~": "grave_accent",
      "!": "1", "@": "2", "#": "3", "$": "4", "%": "5", "^": "6", "&": "7", "*": "8", "(": "9", ")": "0"}


def main():
    a = sys.argv[1:]
    q = Q()
    op = a[0]
    if op == "shot":
        # private dir: the dump is the VM's screen
        tmp = os.path.join(os.environ.get("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}"), f"rexmac-shot-{os.getpid()}.ppm")
        q.cmd("screendump", {"filename": tmp, "format": "ppm"})
        time.sleep(0.3)
        scale = int(a[2]) if len(a) > 2 else 2
        try:
            w, h = ppm_to_png(tmp, a[1], scale)
        finally:
            os.unlink(tmp)
        print(f"{w}x{h} -> {a[1]} (/{scale})")
    elif op in ("click", "dbl", "move", "rclick"):
        x, y = float(a[1]), float(a[2])
        # a click at the pointer's current spot is dropped unless the pointer moved first
        q.cmd("input-send-event", {"events": abs_ev(x + 5, y + 5)})
        time.sleep(0.1)
        q.cmd("input-send-event", {"events": abs_ev(x, y)})
        time.sleep(0.4)
        b = "right" if op == "rclick" else "left"
        for _ in range({"click": 1, "rclick": 1, "dbl": 2, "move": 0}[op]):
            q.cmd("input-send-event", {"events": [btn(b, True)]})
            time.sleep(0.2)
            q.cmd("input-send-event", {"events": [btn(b, False)]})
            time.sleep(0.08)
    elif op == "key":
        ks = a[1:]
        q.cmd("input-send-event", {"events": [key(k, True) for k in ks]})
        time.sleep(0.08)
        q.cmd("input-send-event", {"events": [key(k, False) for k in reversed(ks)]})
    elif op == "type":
        for c in " ".join(a[1:]).replace("\\n", "\n"):
            mods = []
            if c.isalpha():
                k = c.lower()
                if c.isupper():
                    mods = ["shift"]
            elif c.isdigit():
                k = c
            elif c in CH:
                k = CH[c]
            elif c in SH:
                k, mods = SH[c], ["shift"]
            else:
                raise SystemExit(f"cannot type {c!r}")
            q.cmd("input-send-event", {"events": [key(m, True) for m in mods] + [key(k, True)]})
            time.sleep(0.03)
            q.cmd("input-send-event", {"events": [key(k, False)] + [key(m, False) for m in mods]})
            time.sleep(0.03)
    elif op == "raw":
        print(json.dumps(q.cmd(a[1], json.loads(a[2]) if len(a) > 2 else None), indent=1))


main()
