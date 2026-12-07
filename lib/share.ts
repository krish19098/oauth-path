// Generated guides are shared without a database: the guide is compressed into the
// URL fragment (#...), which browsers never send to the server.

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encodeGuide(guide: unknown): Promise<string> {
  const packed = await pipe(new TextEncoder().encode(JSON.stringify(guide)), new CompressionStream("deflate-raw"));
  let bin = "";
  packed.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function decodeGuide<T>(data: string): Promise<T> {
  const bin = atob(data.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const json = await pipe(bytes, new DecompressionStream("deflate-raw"));
  return JSON.parse(new TextDecoder().decode(json)) as T;
}
