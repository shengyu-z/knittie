// Saves stitches in the browser's own database (IndexedDB).
// The rest of the app only uses store.list, store.save and store.remove,
// so online storage can replace this file later.
const store = (() => {
  let opening;
  function open() {
    opening ??= new Promise((resolve, reject) => {
      const request = indexedDB.open("knittie", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("stitches", { keyPath: "id" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return opening;
  }
  async function run(mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction("stitches", mode);
      const request = action(transaction.objectStore("stitches"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  }
  return {
    list: () => run("readonly", (s) => s.getAll()),
    save: (stitch) => run("readwrite", (s) => s.put(stitch)),
    remove: (id) => run("readwrite", (s) => s.delete(id)),
  };
})();
