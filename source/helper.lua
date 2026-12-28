-- @noindex
-- @description LEVER_LINKQ helper
-- @version %%VERSION%%
-- @author Leverware
-- @about
--   Does the two things the LEVER_LINKQ plug-ins cannot do by themselves:
--   it passes track names to LEVER_LINKQ Master, and it lets the solo buttons
--   there solo the real tracks. Run it once from the Actions list. It keeps
--   running in the background until you run it again and stop it.

if not reaper.gmem_attach or not reaper.ReverseNamedCommandLookup
   or (tonumber(reaper.GetAppVersion():match("^[%d%.]+")) or 0) < 6.74 then
  reaper.ShowMessageBox("LEVER_LINKQ needs REAPER 6.74 or newer. Nothing was changed.",
    "LEVER_LINKQ helper", 0)
  return
end

local NS = "%%GMEM%%"
local G_SHB, G_SOLOSEQ, G_SOLOTRK = 2, 3, 4
local G_BASE, G_SZ, NSLOT = 16, 512, 32
local GS_TRK, GS_TNLEN, GS_TNAME, GS_TNTRK, GS_TSOLO = 4, 7, 256, 290, 291
local MAXLEN = 32

reaper.gmem_attach(NS)

-- ------------------------------------------------------------------ autostart
-- REAPER runs Scripts/__startup.lua when it launches. Offer once to add a
-- line there that starts this script.
local function offer_autostart()
  local _, _, _, cmd = reaper.get_action_context()
  local named = cmd and reaper.ReverseNamedCommandLookup(cmd)
  if not named or named == "" then return end
  local path = reaper.GetResourcePath() .. "/Scripts/__startup.lua"
  local existing = ""
  local f = io.open(path, "r")
  if f then existing = f:read("*a") or ""; f:close() end
  if existing:find(named, 1, true) then return end
  if reaper.GetExtState("lever-linkq", "autostart") == "no" then return end
  local answer = reaper.ShowMessageBox(
    "Start the LEVER_LINKQ helper automatically every time REAPER opens?\n\n" ..
    "(This adds one line to Scripts/__startup.lua. Choose No to keep starting it by hand.)",
    "LEVER_LINKQ helper", 4)
  if answer == 6 then
    f = io.open(path, "a")
    if f then
      f:write("\n-- LEVER_LINKQ helper autostart\n")
      f:write('pcall(function() reaper.Main_OnCommand(reaper.NamedCommandLookup("_' .. named .. '"), 0) end)\n')
      f:close()
    else
      reaper.ShowMessageBox("Could not write to " .. path, "LEVER_LINKQ helper", 0)
    end
  else
    -- remembered only until REAPER closes, so you are asked again next time you start it by hand
    reaper.SetExtState("lever-linkq", "autostart", "no", false)
  end
end
offer_autostart()

local last = 0
local counter = 0
local last_seq = reaper.gmem_read(G_SOLOSEQ)

local function stem_track(s)
  local base = G_BASE + s * G_SZ
  if reaper.gmem_read(base) == 0 then return nil end
  local trk = math.floor(reaper.gmem_read(base + GS_TRK) + 0.5)
  if trk < 1 then return nil end
  return reaper.GetTrack(0, trk - 1), trk, base
end

local function handle_solo_request()
  local seq = reaper.gmem_read(G_SOLOSEQ)
  if seq == last_seq then return end
  last_seq = seq
  local trk = math.floor(reaper.gmem_read(G_SOLOTRK) + 0.5)
  if trk == -1 then
    -- "Show all": unsolo every stem track
    for s = 0, NSLOT - 1 do
      local tr = stem_track(s)
      if tr and reaper.GetMediaTrackInfo_Value(tr, "I_SOLO") ~= 0 then
        reaper.SetMediaTrackInfo_Value(tr, "I_SOLO", 0)
      end
    end
  elseif trk >= 1 then
    local tr = reaper.GetTrack(0, trk - 1)
    if tr then
      local cur = reaper.GetMediaTrackInfo_Value(tr, "I_SOLO")
      reaper.SetMediaTrackInfo_Value(tr, "I_SOLO", cur ~= 0 and 0 or 2)
    end
  end
end

local function publish()
  for s = 0, NSLOT - 1 do
    local tr, trk, base = stem_track(s)
    if tr then
      local _, name = reaper.GetTrackName(tr)
      name = name or ""
      local n = math.min(#name, MAXLEN)
      -- do not cut a multi-byte character in half
      while n > 0 and n < #name do
        local c = name:byte(n + 1)
        if c >= 128 and c < 192 then n = n - 1 else break end
      end
      for i = 1, n do
        local c = name:byte(i)
        if c < 32 then c = 32 end
        reaper.gmem_write(base + GS_TNAME + i - 1, c)
      end
      reaper.gmem_write(base + GS_TNTRK, trk)
      reaper.gmem_write(base + GS_TNLEN, n)
      local solo = reaper.GetMediaTrackInfo_Value(tr, "I_SOLO")
      reaper.gmem_write(base + GS_TSOLO, solo ~= 0 and 1 or 0)
    end
  end
end

local function loop()
  local t = reaper.time_precise()
  if t - last > 0.05 then
    last = t
    reaper.gmem_attach(NS)
    handle_solo_request()
    publish()
    counter = counter + 1
    reaper.gmem_write(G_SHB, counter)
  end
  reaper.defer(loop)
end

loop()
