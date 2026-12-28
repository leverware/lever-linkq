"""Runs the helper script against a pretend REAPER. Needs: pip install lupa==2.6
Usage: python3 tests/helper_test.py [folder with the helper script]"""
import os, sys, tempfile
from lupa import lua54
here = os.path.dirname(os.path.abspath(__file__))
folder = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(here)
code = open(os.path.join(folder, "lever_linkq_helper.lua"), encoding="utf-8").read()
failed = 0
def check(what, ok):
    global failed
    failed += not ok
    print("ok    " if ok else "FAILED", what)

def start(version="7.20/macOS-arm64", answer=7, res=None):
    lua = lua54.LuaRuntime()
    lua.globals().RES = res or tempfile.mkdtemp()
    os.makedirs(lua.globals().RES + "/Scripts", exist_ok=True)
    lua.globals().VERSION, lua.globals().ANSWER = version, answer
    lua.execute("""
      mem, boxes, now, ext = {}, {}, 0, {}
      tracks = { {name='Drums', I_SOLO=0}, {name=('x'):rep(31)..'\\u{e9}', I_SOLO=0}, {name='Bass', I_SOLO=0} }
      reaper = {
        GetAppVersion=function() return VERSION end, gmem_attach=function(n) ns=n end,
        gmem_read=function(i) return mem[i] or 0 end, gmem_write=function(i,v) mem[i]=v end,
        get_action_context=function() return true,'f',0,41000 end, ReverseNamedCommandLookup=function() return 'RSabc' end,
        GetResourcePath=function() return RES end, GetExtState=function(s,k) return ext[s..k] or '' end,
        SetExtState=function(s,k,v,p) ext[s..k]=v; persist=p end, ShowMessageBox=function(m) boxes[#boxes+1]=m; return ANSWER end,
        time_precise=function() return now end, defer=function(f) nextf=f end, atexit=function() end,
        GetTrack=function(_,i) return tracks[i+1] end, GetTrackName=function(t) return true,t.name end,
        GetMediaTrackInfo_Value=function(t,k) return t[k] end, SetMediaTrackInfo_Value=function(t,k,v) t[k]=v end }
      function tick() now=now+0.1; nextf() end
      function slot(s,trk) mem[16+s*512]=7; mem[16+s*512+4]=trk end
      function name(s) local b,r=16+s*512,'' for i=1,mem[b+7] do r=r..string.char(mem[b+255+i]) end return r end
    """)
    lua.execute(code)
    return lua

L = start(); g = L.globals()
g.slot(0, 1); g.slot(1, 2); g.slot(2, 3); g.tick(); g.tick()
check("shared memory name matches the plug-ins",
      all(("options:gmem=" + g.ns) in open(os.path.join(folder, f)).read() for f in ("lever_linkq_stem.jsfx", "lever_linkq_master.jsfx")))
check("track names are passed on", L.eval("name(0)") == "Drums" and L.eval("name(2)") == "Bass")
check("a long name is not cut inside a letter", L.eval("name(1)") == "x" * 31)
check("the alive counter runs", g.mem[2] >= 2)
g.mem[4] = 3; g.mem[3] = 1; g.tick()
check("solo reaches the right track", [g.tracks[i].I_SOLO for i in (1, 2, 3)] == [0, 0, 2] and g.mem[16 + 2 * 512 + 291] == 1)
g.mem[4] = -1; g.mem[3] = 2; g.tick()
check("show all clears the solos", all(g.tracks[i].I_SOLO == 0 for i in (1, 2, 3)))
check("answering No adds nothing", not os.path.exists(g.RES + "/Scripts/__startup.lua"))
res = tempfile.mkdtemp(); os.makedirs(res + "/Scripts"); open(res + "/Scripts/__startup.lua", "w").write("-- mine\n")
start(answer=6, res=res); L2 = start(answer=6, res=res)
t = open(res + "/Scripts/__startup.lua").read()
check("answering Yes adds the start line once and keeps the rest", t.startswith("-- mine\n") and t.count("RSabc") == 1 and len(L2.globals().boxes) == 0)
L3 = start(version="6.50/x64")
check("an old REAPER gets a plain message and nothing runs", L3.globals().nextf is None and len(L3.globals().boxes) == 1)
sys.exit(1 if failed else 0)
