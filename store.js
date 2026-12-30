// Saves stitches online, in Supabase. The rest of the app only uses this object.
const store = (() => {
  const client = supabase.createClient(config.url, config.key);
  const files = client.storage.from("media");
  const HOUR = 3600;

  // Supabase returns { data, error }. This turns an error into an exception.
  async function check(request) {
    const { data, error } = await request;
    if (error) throw error;
    return data;
  }

  // Photos are private, so each one needs a temporary address to be shown.
  async function withAddresses(rows) {
    const paths = rows.map((row) => row.media_path).filter(Boolean);
    if (!paths.length) return rows;
    const signed = await check(files.createSignedUrls(paths, HOUR));
    const urls = new Map(signed.map((item) => [item.path, item.signedUrl]));
    return rows.map((row) => ({ ...row, mediaUrl: urls.get(row.media_path) ?? null }));
  }

  async function removeFile(path) {
    // A leftover file is harmless, so failing here must not undo the save.
    try { await check(files.remove([path])); } catch (error) { console.warn("Old file not removed", error); }
  }

  return {
    onUser: (callback) => client.auth.onAuthStateChange((_event, session) => callback(session?.user ?? null)),
    signIn: (email, password) => check(client.auth.signInWithPassword({ email, password })),
    signOut: () => client.auth.signOut({ scope: "local" }),

    list: async () => withAddresses(await check(client.from("stitches").select("*").order("name"))),
    refresh: async (stitch) => (await withAddresses([stitch]))[0],

    // `old` is the stitch being edited, or null for a new one.
    async save(old, fields, file, removeMedia) {
      const row = { ...fields };
      let uploaded = null;
      if (file) {
        const { session } = await check(client.auth.getSession());
        if (!session) throw new Error("Signed out");
        uploaded = `${session.user.id}/${crypto.randomUUID()}`;
        await check(files.upload(uploaded, file, { contentType: file.type }));
        row.media_path = uploaded;
        row.media_type = file.type;
      } else if (removeMedia) {
        row.media_path = null;
        row.media_type = null;
      }
      try {
        const table = client.from("stitches");
        await check((old ? table.update(row).eq("id", old.id) : table.insert(row)).select("id").single());
      } catch (error) {
        if (uploaded) await removeFile(uploaded);
        throw error;
      }
      if (old?.media_path && (file || removeMedia)) await removeFile(old.media_path);
    },

    async remove(stitch) {
      await check(client.from("stitches").delete().eq("id", stitch.id).select("id").single());
      if (stitch.media_path) await removeFile(stitch.media_path);
    },

    listProjects: () => check(client.from("projects").select("*").order("created_at", { ascending: false })),
    saveProject(old, row) {
      const table = client.from("projects");
      return check((old ? table.update(row).eq("id", old.id) : table.insert(row)).select("id").single());
    },
    async setRowDone(id, number, isDone) {
      const done = await check(client.rpc("set_row_done", { project: id, row_number: number, is_done: isDone }));
      if (!done) throw new Error("Row not found");
    },
    removeProject: (project) => check(client.from("projects").delete().eq("id", project.id).select("id").single()),
  };
})();
