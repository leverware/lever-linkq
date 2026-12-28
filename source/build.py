#!/usr/bin/env python3
"""Generates the two LEVER_LINKQ plug-ins and the helper script.

Usage: python3 build.py <output folder>
"""
import os, re, sys

NAME = "LEVER_LINKQ"
VERSION = "1.0.0"
GMEM = "Lever_LinkQ_v1"   # shared memory name; change it when the layout changes

# The program's two colours, dark and light. Every tone is a mix of them:
# ground, panel, chosen, line, off, quiet, text, action
PAIR = ("#2C2020", "#F9DDD3")
SHARES = (0, 0.045, 0.11, 0.19, 0.50, 0.60, 0.83, 1)

NB = 6
TYPES = "Bell,Low shelf,High shelf,High-pass 12,High-pass 24,Low-pass 12,Low-pass 24,Notch"
#            on type  freq   gain  q
DEFS = [(0, 4,    30, 0, 0.707),
        (1, 1,   100, 0, 0.707),
        (1, 0,   300, 0, 1.0),
        (1, 0,  1000, 0, 1.0),
        (1, 0,  3500, 0, 1.0),
        (1, 2, 10000, 0, 0.707)]

def sliders():
    out = ["slider1:0<-24,24,0.1>-Output gain (dB)"]
    for b in range(NB):
        on, ty, f, g, q = DEFS[b]
        s = 2 + b*5
        out.append(f"slider{s}:{on}<0,1,1{{Off,On}}>-Band {b+1} on")
        out.append(f"slider{s+1}:{ty}<0,7,1{{{TYPES}}}>-Band {b+1} type")
        out.append(f"slider{s+2}:{f}<20,20000,1:log>-Band {b+1} frequency (Hz)")
        out.append(f"slider{s+3}:0<-24,24,0.1>-Band {b+1} gain (dB)")
        out.append(f"slider{s+4}:{q}<0.1,18,0.01:log>-Band {b+1} Q")
    return "\n".join(out)

def pmeta():
    mins = [-24]; maxs = [24]; defs = [0]
    for b in range(NB):
        on, ty, f, g, q = DEFS[b]
        mins += [0, 0, 20, -24, 0.1]; maxs += [1, 7, 20000, 24, 18]; defs += [on, ty, f, g, q]
    lines = []
    for i in range(31):
        lines.append(f"M_PMIN[{i}] = {mins[i]}; M_PMAX[{i}] = {maxs[i]}; M_PDEF[{i}] = {defs[i]};")
    for i, share in enumerate(SHARES):
        for k in range(3):
            d, l = (int(h[1 + 2*k:3 + 2*k], 16) for h in PAIR)
            lines.append(f"M_ROLE[{i*3 + k}] = {round(d + (l - d)*share)}/255;")
    return "\n".join(lines)

def gen_slider_fns():
    rd = " ".join(f"M_TGT[{i}] = slider{i+1};" for i in range(31))
    wr = " ".join(f"slider{i+1} = M_TGT[{i}];" for i in range(31))
    gs = " ".join(f"dst[{i}] = slider{i+1};" for i in range(31))
    cm = "\n  ".join(f"src[{i}] !== slider{i+1} ? ( slider{i+1} = src[{i}]; mask |= {1<<i}; );" for i in range(31))
    return f"""
// ---- generated slider <-> memory copies (audio thread versions start with a_, GUI versions with g_)
function a_read_sliders() ( {rd} );
function a_write_sliders() ( {wr} );
function g_get_self(dst) ( {gs} );
function g_commit_self(src) local(mask)
(
  mask = 0;
  {cm}
  mask ? slider_automate(mask);
);
"""

here = os.path.dirname(os.path.abspath(__file__))
def rd(name):
    with open(os.path.join(here, name)) as f: return f.read()

def stamp(text):
    text = text.replace("%%VERSION%%", VERSION).replace("%%GMEM%%", GMEM)
    assert not re.search(r"%%[A-Z_]+%%", text)
    return text

def build(stem):
    coefs = rd("coefs.eel")
    common = rd("common.eel")
    common = common.replace("%%PMETA%%", pmeta())
    common = common.replace("%%COEFS_A%%", coefs.replace("%%P%%", "a"))
    common = common.replace("%%COEFS_G%%", coefs.replace("%%P%%", "g"))
    common = common.replace("%%SLIDER_FNS%%", gen_slider_fns())
    body = rd("stem.eel" if stem else "master.eel")
    body = body.replace("%%SLIDERS%%", sliders())
    body = body.replace("%%COMMON_INIT%%", common)
    body = body.replace("%%SAMPLE%%", rd("sample.eel"))
    return stamp(body)

if __name__ == "__main__":
    outdir = sys.argv[1]
    if len(sys.argv) > 3:      # try another pair: build.py <folder> "#dark" "#light"
        PAIR = (sys.argv[2], sys.argv[3])
    os.makedirs(outdir, exist_ok=True)
    for name, text in (("lever_linkq_stem.jsfx", build(True)),
                       ("lever_linkq_master.jsfx", build(False)),
                       ("lever_linkq_helper.lua", stamp(rd("helper.lua")))):
        with open(os.path.join(outdir, name), "w", newline="\n") as f:
            f.write(text)
    print("built", NAME, VERSION, "to", outdir)
