# LEVER_LINKQ

An EQ for every stem in REAPER, and one window where you see and change them all.

![The master window with five made-up stems](media/main.png)

*Drawn by the project's own test tool from the plug-in's code, with made-up stems.*

## What it does and why

Fitting stems together usually means opening one EQ, changing it, closing it, opening the next, and trying to remember what the first one looked like. LEVER_LINKQ keeps them all in view.

You put a small six-band EQ on each stem. The master window lays every stem's EQ curve and live spectrum over each other. Pick a stem there and change its EQ on the spot. One button bypasses every EQ at once, at the same loudness, so you can hear whether the changes helped.

It makes no suggestions and changes nothing by itself. The decisions stay with you.

## What it needs

- REAPER 6.74 or newer.
- Tried in REAPER on macOS. Made to work on Windows too, but not yet tried there.

## Install

Download `lever-linkq.zip` and unzip it. Inside are an `Effects` folder and a `Scripts` folder. The steps are the same on macOS and Windows.

1. In REAPER choose Options > Show REAPER resource path. A folder opens that has its own `Effects` and `Scripts` folders.
2. Copy the `LEVER_LINKQ` folder from the download's `Effects` folder into REAPER's `Effects` folder.
3. Copy the `LEVER_LINKQ` folder from the download's `Scripts` folder into REAPER's `Scripts` folder.
4. Open REAPER's FX browser, press F5, and search for LEVER_LINKQ. You should see "LEVER_LINKQ Stem" and "LEVER_LINKQ Master".
5. For track names and solo, start the helper: choose Actions > Show action list, then New action > Load ReaScript, pick `lever_linkq_helper.lua`, and run it.

The first time it runs, the helper asks whether to start with REAPER from then on. If you say yes, it adds a comment line and one line of code to REAPER's `Scripts/__startup.lua`. If you say no, it changes nothing, and asks again the next time you start it by hand in a new REAPER session.

## Use

1. Add LEVER_LINKQ Stem to each stem or folder track.
2. Add LEVER_LINKQ Master to the master track and open it. Every stem is in the list on the left.
3. Pick a stem. Its EQ is drawn bright, the others stay soft behind it.
4. Drag a number on the graph, or change the values below it.

| Do this | To |
|---|---|
| Drag a number on the graph | change frequency and gain |
| Shift and drag | change gain only |
| Cmd (Ctrl on Windows) and drag | change frequency only |
| Turn the mouse wheel over the graph | change Q |
| Double-click an empty spot | bring an unused band there |
| Double-click a number | set its gain to 0 dB, or switch a filter on or off |
| Option (Alt on Windows) and click a number | switch the band on or off |
| Right-click a number | choose the filter type |
| Drag a value up or down | fine changes; hold Shift for finer |
| Double-click a value | go back to its starting value |

Point at a line, or at a stem in the list, and that stem is drawn brighter.

"shown" and "solo" are in the list. Solo works on the real REAPER track and needs the helper.

"All EQs" bypasses every LEVER_LINKQ in the project. With "Same loudness" on, the bypassed mix is brought to about the same level. Turn the EQs back on before you render.

## Known limits

- Not yet tried on Windows.
- 32 stems at most.
- A stem is in the list only while REAPER is running it. Muted tracks and bypassed effects may drop out until they run again.
- Stems from another open project tab can appear in the list while that project is running.
- "Same loudness" is worked out from the stems that have a LEVER_LINKQ Stem on them.
- Solo from the master window does not add an undo step in REAPER.
- The windows use the typeface Fragment Mono if it is installed on your computer, otherwise Menlo or Consolas.
- The keyboard does not work inside the windows, so that the space bar still starts and stops REAPER. Every EQ value is also an ordinary REAPER parameter that can be automated.

## Remove it

Delete the two `LEVER_LINKQ` folders from `Effects` and `Scripts`. If you let the helper start with REAPER, also delete the line "-- LEVER_LINKQ helper autostart" and the line after it in `Scripts/__startup.lua`. It stores nothing else. Your EQ settings are saved inside your REAPER projects.

## Build and test

The two `.jsfx` files and the helper are made from the files in `source`. You only need this to change the program.

    python3 source/build.py .
    node tests/run.js
    python3 tests/helper_test.py     (needs: pip install lupa==2.6)

The tests use a small stand-in for REAPER's effect engine (`tests/eel.js`).

## Made with AI

This program was made with AI by a working composer and producer for their own use, and is shared so others can use and improve it. It is provided as is. Keep backups of your projects.

## Bugs and ideas

https://github.com/leverware/lever-linkq/issues

## Licence

Apache License 2.0. More programs at https://leverware.org
