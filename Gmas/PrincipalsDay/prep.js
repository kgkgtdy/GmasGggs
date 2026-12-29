/* data helper */
// Pulls just the two pieces of the Unity data bundle the mod layer needs (version stamp + IL2CPP metadata, ~10 MB)
// out of the merged Blob, so we never hold a second 83 MB copy in memory.
async function uwmPrepareNodes(blob) {
  const head = new DataView(await blob.slice(0, 20).arrayBuffer());
  const headLen = head.getUint32(16, true);
  const hb = await blob.slice(0, headLen).arrayBuffer();
  const dv = new DataView(hb), u8 = new Uint8Array(hb), dec = new TextDecoder();
  const want = { "data.unity3d": 32, "Il2CppData/Metadata/global-metadata.dat": null };
  const out = {};
  for (let off = 20; off < headLen; ) {
    const o = dv.getUint32(off, true), s = dv.getUint32(off + 4, true), l = dv.getUint32(off + 8, true);
    const name = dec.decode(u8.subarray(off + 12, off + 12 + l));
    off += 12 + l;
    if (name in want) out[name] = await blob.slice(o, o + (want[name] == null ? s : want[name])).arrayBuffer();
  }
  if (!out["data.unity3d"] || !out["Il2CppData/Metadata/global-metadata.dat"]) throw new Error("data bundle has no IL2CPP metadata");
  return { unity: out["data.unity3d"], metadata: out["Il2CppData/Metadata/global-metadata.dat"] };
}

