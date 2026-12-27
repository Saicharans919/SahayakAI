// Only initialized by the fictional Render bundle, before product modules load.
function memoryStorage(): Storage {
  const entries = new Map<string,string>();
  return { get length(){return entries.size}, clear:()=>entries.clear(), key:i=>[...entries.keys()][i]??null,
    getItem:k=>entries.get(k)??null, setItem:(k,v)=>{entries.set(String(k),String(v))}, removeItem:k=>{entries.delete(k)} };
}
export async function installDemoRuntime() {
  // Existing offline components require IndexedDB semantics. This is the pinned
  // fake-indexeddb implementation, never the device's actual database.
  // @ts-expect-error The pinned package does not expose its matching auto.d.ts through exports.
  await import("fake-indexeddb/auto");
  Object.defineProperties(globalThis,{
    __sahayakDemoLocal:{value:memoryStorage()},
    __sahayakDemoSession:{value:memoryStorage()},
    __sahayakDemoFetch:{value:()=>Promise.reject(new Error("Live transport is unavailable in the fictional demo"))},
    __sahayakDemoNoOpen:{value:()=>null},__sahayakDemoNoClipboard:{value:undefined},
  });
  // Product screens may display external resources and upload/record controls.
  // Never launch a real action, open a native file picker or follow an external link.
  window.addEventListener("pageshow", e=>{if(e.persisted)window.location.replace("/")});
  document.addEventListener("click", event=>{
    const target=event.target instanceof Element?event.target.closest("a,input[type=file]"):null;
    if(target instanceof HTMLInputElement || target instanceof HTMLAnchorElement && (target.hasAttribute("download") || target.origin!==location.origin)) {
      event.preventDefault();event.stopImmediatePropagation();
    }
  },true);
}
