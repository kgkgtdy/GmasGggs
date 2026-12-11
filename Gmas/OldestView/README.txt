THE OLDEST VIEW - WEB MOD LAYER (milestone 1: injection)
=========================================================

WHAT THIS IS
  index.html  - your Baldi's Basics Plus WebGL page (genizy web-port), with the mod layer built in.
                It is ONE file. The game data still loads from the same CDN as before (the <base> tag is untouched).

HOW TO USE
  1. Upload index.html to your host (replace the old one). Nothing else to upload.
  2. Open it. Tap the small "mod log" button (top right) to see the mod layer's messages on screen.
  3. Healthy startup looks like:
        [UnityWebModkit] Running under Unity 2021.2.20f1
        [UnityWebModkit] Chainloader initialized / Loading [OldestViewWeb 0.1.0]
        [UnityWebModkit] Chainloader startup complete
        [OldestView] plugin loaded: 3 hooks registered
     and once you start a level:
        [OldestView] level begins (MainGameManager.BeginPlay) #1
        [OldestView] NPC spawned: <class name>
  4. If the mod layer fails for any reason it says so and starts the UNMODIFIED game instead (never a black screen).

PROOF THE GAME IS REALLY MODDED
  Add ?speed=2 to the page address (index.html?speed=2): every NPC's movement speed is doubled.
  Default is x1 (no change).

WHAT IS TESTED / WHAT IS NOT
  Tested (Node, on the real 41 MB BaldiPlusNew.wasm): metadata parse, method-table discovery, wasm rewrite,
  re-instantiation, hooks firing through the function table with correct arguments, the non-streaming
  WebAssembly.instantiate path, the vanilla fallback.
  NOT tested: an actual browser (none available where this was built). The first real run is the real test -
  please send back what the "mod log" panel shows.

WHAT IS NOT DONE YET
  The Reverchon level itself (mall, elevators, Julien, music). This milestone only proves code injection into the
  compiled game works. The mod's logic is recovered (Julien.cs / ReverchonMallObjects.cs) but must now be
  re-expressed through this hook layer, step by step.

KNOWN RISKS
  - Memory: the mod layer rewrites the 41 MB wasm in the browser. Phones with little RAM may fail; if so you get the vanilla game.
  - Game version: web build is BB+ 0.12.2a; the original mod targets 0.11.x. All 287 game members the mod references exist by
    name in 0.12.2a (signatures/field layouts not yet verified).


ONLINE LEVELS (editor: Online category / Tools > Online levels)
  The file _worker.js runs the small level server on Cloudflare Pages. It needs one storage box, once:
    1. Cloudflare dashboard > Storage & Databases > KV > Create a namespace, call it LEVELS.
    2. Workers & Pages > your project > Settings > Bindings > Add > KV namespace:
       Variable name: LEVELS   Namespace: LEVELS   > Save.
    3. Upload the site again (with _worker.js in the top folder, next to index.html).
  Without step 1-2 the editor says "Online sharing isn't switched on for this site yet".
