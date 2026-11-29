export async function digest(raw: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function pack(raw: string) {
  if (raw.length < 4000 || typeof CompressionStream === "undefined") return `text:${raw}`;
  const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  const parts: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 16384) {
    parts.push(String.fromCharCode(...bytes.subarray(offset, offset + 16384)));
  }
  return `gzip:${btoa(parts.join(""))}`;
}

export async function unpack(payload: string) {
  if (payload.startsWith("text:")) return payload.slice(5);
  if (!payload.startsWith("gzip:")) throw new Error("Unsupported cloud save format.");
  const bytes = Uint8Array.from(atob(payload.slice(5)), (char) => char.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
}
