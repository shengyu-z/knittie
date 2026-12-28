# Knittie

A personal knitting companion: a library of stitch tutorials and, later, projects tracked row by row.

## What works today

The stitch library: add, search, edit and delete stitches, each with one photo or short video, notes and a link. Stitches are saved online in Supabase, behind a sign-in, so every device shows the same ones.

## The files

- `index.html`: what is on the page
- `style.css`: how it looks
- `app.js`: what happens when you click
- `store.js`: saves and loads stitches online
- `config.js`: which Supabase project to use
- `setup.sql`: run once in Supabase to create the storage and its access rules
- `vendor/`: Supabase's own code (supabase-js 2.121.0, MIT licence), unchanged
