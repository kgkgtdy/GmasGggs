# The Oldest View web port: what is real and what is not

Original mod: TheOldestView.dll (BB+ 0.11.x, 16 classes). Target: BB+ 0.12.2a, Unity WebGL (IL2CPP), no managed code can be loaded.

| Mod class | What it does | Web status |
|---|---|---|
| ReverchonPlugin | swaps a floor's level data for the mall (hall cells, textures, next-floor chain) | NOT ported. Memory layout of SceneObject/LevelObject mapped with ?probe=1; the cell-list write is not done. The mall is drawn as cubes instead (?mall=1). |
| BaseManagerLoader, MainGAmeManagePatch, Thebaldipatch, Thebaldipatchc, Thebaldipatchcec | Harmony patches that load Manager_M and keep the game from breaking the mall floor | NOT ported (no Harmony on the web). Hooks on BaseGameManager/PlayerManager/EnvironmentController do the equivalent minimum. |
| Manager_M (39 methods) | store counter, music/flicker/blackout cycle, locking, final night, level start order | Partly: cycle clock, lock key (E/L), HUD, sound, final night are browser side. BuildDoor/BuildElevadoor/BuildFence/BuildPlant/BuildJunk are ported as spec builders in reverchon-builders.js but the page does not use them. |
| malldoor | click to lock a store | Ported as MallDoor (reverchon-builders.js); in the page it is the E/L key. |
| elevadoor | elevator door open/close/sequence | Ported as ElevatorDoor (reverchon-builders.js); not wired to a real elevator. |
| HidePlant | standing still in a plant hides you from Julien | Ported as HidePlant; not wired. Plants are real game prefabs. |
| Giant, Giant_angry, Giant_enraged, Giant_mm, Giant_Statebase | Julien and his states | Logic in reverchon-mall.js; in game he is a wandering cube. |
| outsider | fence/outside handling | NOT ported. |
| Original textures (29 PNG) | mall look | Hosted in mall/tex/ and embedded; applied by painting a new Texture2D (unverified in game). |
| Original audio (7 files) | mall music, thunder, ambience | Hosted in mall/audio/, played browser side. |

Known big gaps: the mall is cubes, not the game's own generated level; stores/elevators are placed approximately; store interiors, the real next-floor jump and Julien's real model are missing.

## How the original mod makes the mall (from the IL)
1. Clone F3's SceneObject and its LevelObject (Object.Instantiate), name it "MainLevel_M", levelTitle "MAL", levelAsset = null.
2. Replace the level's hall with a RoomAsset built by `outsider.AddCellsAndDoors_Hall`: `ScriptableObject.CreateInstance<RoomAsset>()`, category 1, then one `CellData` (class: pos = IntVector2, roomId, type) per mall cell, added to a `List<CellData>`; cells with walls become potentialDoorPositions; all cells are entity/event safe.
3. Chain the floors (F5.nextLevel = mall, previousLevels = F1..F4), set a RoomGroup with the mall textures, and let the game generate the level. Harmony patches (Thebaldipatch*, MainGAmeManagePatch, BaseManagerLoader) keep generation and the manager (Manager_M) from fighting each other.

Web port needs, per class, the in-memory layout: SceneObject and LevelObject are mapped (?probe=1 log). RoomAsset / CellData / List<CellData> are NOT mapped yet: the current ?probe=1 build dumps them (lines "probe: RA ...").
