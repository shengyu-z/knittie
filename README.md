# Knittie

A personal knitting companion: a library of stitch tutorials, and projects tracked row by row.

## What works today

The stitch library: add, search, edit and delete stitches, each with one photo or short video, notes and a link. Stitches are saved online in Supabase, behind a sign-in, so every device shows the same ones.

Projects: paste a pattern (`pattern.js` explains the format) or write one row per line, then mark each row done. "Copy instructions for another AI" gives you a text that makes an AI convert any pattern into the right format. A stitch in a row opens its tutorial when its abbreviation is in the library.

## The files

- `index.html`: what is on the page
- `style.css`: how it looks
- `app.js`: what happens when you click
- `pattern.js`: turns pattern text into rows, and holds the instructions for other AIs
- `projects.js`: the projects section
- `store.js`: saves and loads stitches online
- `config.js`: which Supabase project to use
- `setup.sql`: run once in Supabase to create the storage and its access rules
- `setup-projects.sql`: the same for projects, run once after `setup.sql`
- `vendor/`: Supabase's own code (supabase-js 2.121.0, MIT licence), unchanged
