// Kvasir itself, compiled from site/live to WebAssembly. Loaded once, when the first scene needs it.
let loading;
export function live() {
  return (loading ??= (async () => {
    const answer = await fetch(new URL('kvasir.wasm', import.meta.url));
    if (!answer.ok) throw new Error(`kvasir.wasm: ${answer.status}`);
    const { instance } = await WebAssembly.instantiate(await answer.arrayBuffer(), {});
    const k = instance.exports;
    k.__wasm_call_ctors?.();
    return k;
  })());
}

/** Plays the reports of the homes in every order. */
export function orders(k, many, careful) {
  const h = k.live_orders_open(many, careful ? 1 : 0);
  const size = k.live_orders_tell(h, 0, 0) >>> 0;
  const at = k.blood_alloc(size, 16) >>> 0;
  k.live_orders_tell(h, at, size);
  const text = new TextDecoder().decode(new Uint8Array(k.memory.buffer, at, size));
  k.blood_free(at, size);
  k.live_orders_close(h);
  return JSON.parse(text);
}
