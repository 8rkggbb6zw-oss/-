// generated with tools/vo-gen.py: the game's spoken lines (Kokoro TTS, Apache-2.0; see sounds/CREDITS.md)
export const VO = ["0021548e", "0baabf9d", "13bb3176", "165f8ff5", "18388a78", "1ccc4de3", "1eff156b", "20889eca", "2193e254", "295f7e35", "2f0bee0a", "2fd39110", "3222f897", "3876c68b", "45d72c85", "4a2270a5", "54d38d6d", "58bbeb87", "59a9e0ab", "6619f0f1", "66c9b105", "67cb16d8", "6fea1a8a", "7bbf145e", "7bf6df09", "7df5aa7a", "826935af", "82df48b1", "83631243", "86a836b5", "8b1f3913", "8cf69b7d", "97c4c26a", "a1211c80", "a2211e13", "a2ba7705", "a4bd4707", "a7d4fa4b", "ab3692e4", "ab95b4d7", "b4319222", "b572bf3a", "bb223dbb", "bb66a8fd", "bf1d2679", "c30f20ee", "c901aca7", "ca3c41d1", "ca846d3e", "cf0b0496", "cfb304d2", "d052d386", "d2d45ff1", "d3435b89", "d3b31fdd", "d3fdaf31", "d9b74405", "dda29831", "dfcc90d0", "e0fe917f", "e972d318", "ea72d4ab", "ebdd72d5", "ec72d7d1", "f2b10e9f", "f89088a9", "fd5d9ed2", "fd652aa6"];
export const VO_BASES = [
  ...(globalThis.HRY_SOUND_BASE ? [globalThis.HRY_SOUND_BASE + 'vo/'] : []),
  'https://raw.githubusercontent.com/8rkggbb6zw-oss/-/c5e1256633d87a5e2bf98f130ecfa14e65c8ecdf/house-remembers-you/sounds/vo/',
  'https://cdn.jsdelivr.net/gh/8rkggbb6zw-oss/-@c5e1256633d87a5e2bf98f130ecfa14e65c8ecdf/house-remembers-you/sounds/vo/',
];
// a line's clip is named by a hash of its text (with {name} where the player's name goes)
export function voKey(s) { let h = 0x811c9dc5; for (const b of new TextEncoder().encode(s)) h = Math.imul(h ^ b, 0x01000193) >>> 0; return h.toString(16).padStart(8, '0'); }
