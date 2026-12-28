// Map downloads are kept on the device, so a course opens at once next time, even without a connection.
const NAME = 'virtual-run-maps-1';

const shelf = async () => { try { return await caches.open(NAME); } catch { return null; } };
const save = async (s, key, body) => { try { await s?.put(key, new Response(body)); } catch { /* full, or private browsing: carry on without */ } };

/** The bytes at a fixed address, from the device when it has them. */
export async function keptBytes(url, options, complain) {
  const s = await shelf(), hit = await s?.match(url).catch(() => null);
  if (hit) return hit.blob();
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(complain(res.status));
  const blob = await res.blob(); await save(s, url, blob); return blob;
}

/** Plain data worked out from downloads. `whole` says whether it is complete enough to keep. */
export async function keptData(name, make, whole = () => true) {
  const s = await shelf(); let key = null;
  if (s) try {
    const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(name)); key = `https://kept.invalid/${[...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
    const hit = await s.match(key); if (hit) return await hit.json();
  } catch { /* unreadable: fetch it again */ }
  const data = await make();
  if (key && whole(data)) await save(s, key, JSON.stringify(data));
  return data;
}
