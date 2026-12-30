// Turns pattern text into rows. Row text follows Knitspeak, the written style used by Stitch Maps.
// readPattern(text) gives { labelled, name, notes, rows, problems }.
// A finished row looks like "Body, Row 3 (RS), repeat 2: k2, p2" or "Step: Cast on 40 sts".
const LABEL = /^(rows?|rnds?|rounds?)\s*(\d[\d\s,&–-]*?(?:(?:and|to)\s*\d[\d\s,&–-]*?)*)\s*(?:[([]\s*(RS|WS)\s*[)\]])?\s*:\s*(.*)$/i;
const KEY = /^(project|section|step|note)s?\s*:\s*(.*)$/i;
const REPEAT = /^repeat\s+(?:rows?|rnds?|rounds?)\s*(\d+)(?:\s*(?:[-–]|to|and)\s*(\d+))?\s*,?\s*(.*?)\.?$/i;
const STORED = /^(Step|(?:[^:]*, )?(?:Row|Round) \d+(?: \((?:RS|WS)\))?(?:, repeat \d+)?): (.*)$/;
const ROW_LIMIT = 2000;

// "1-3, 5 and 7" becomes [1, 2, 3, 5, 7]. Returns null when it makes no sense.
function rowNumbers(text) {
  const numbers = [];
  for (const part of text.split(/,|&|\band\b/i).map((p) => p.trim()).filter(Boolean)) {
    const match = part.match(/^(\d+)(?:\s*(?:[-–]|to)\s*(\d+))?$/i);
    if (!match) return null;
    const from = Number(match[1]), to = Number(match[2] ?? match[1]);
    if (from < 1 || to < from || to > ROW_LIMIT) return null;
    for (let n = from; n <= to; n++) numbers.push(n);
  }
  return numbers.length ? numbers : null;
}

function readPattern(source) {
  const lines = source.split(/\r?\n/).map((line) => line
    .replace(/\*\*/g, "").trim()
    .replace(/^[-•]\s+(?=(?:rows?|rnds?|rounds?|repeat|project|section|step|note)\b)/i, ""));
  const labelled = lines.some((line) => LABEL.test(line) || KEY.test(line));
  const result = { labelled, name: "", notes: "", rows: [], problems: [] };
  if (!labelled) {
    result.rows = lines.filter((line) => line && !line.startsWith("```"));
    return result;
  }

  const notes = [];
  let section = "";
  let known = new Map(); // every row of this section, by number
  let waiting = [];      // rows read but not yet put in order
  let last = 0;          // the highest row number placed so far
  const problem = (index, text) => result.problems.push(`Line ${index + 1}: ${text}`);
  const place = (row, repeat) => result.rows.push(
    `${section ? `${section}, ` : ""}${row.kind} ${row.number}${row.side ? ` (${row.side})` : ""}${repeat ? `, repeat ${repeat}` : ""}: ${row.text}`);

  // Puts the waiting rows in number order, and checks that none is missing.
  function flush() {
    waiting.sort((a, b) => a.number - b.number);
    for (const row of waiting) {
      if (row.number !== last + 1) problem(row.line, `${row.kind} ${last + 1} should come before ${row.kind.toLowerCase()} ${row.number}.`);
      last = row.number;
      place(row);
    }
    waiting = [];
  }

  lines.forEach((line, index) => {
    if (!line || line.startsWith("```")) return;
    let match;
    if ((match = line.match(KEY))) {
      const key = match[1].toLowerCase(), value = match[2].trim();
      if (!value) return problem(index, "there is nothing after the colon.");
      if (key === "project") result.name = value;
      else if (key === "note") notes.push(value);
      else {
        flush();
        if (key === "step") result.rows.push(`Step: ${value}`);
        else { section = value.replace(/:/g, " "); known = new Map(); last = 0; }
      }
    } else if ((match = line.match(LABEL))) {
      const numbers = rowNumbers(match[2]);
      if (!numbers) return problem(index, "the row numbers aren’t clear.");
      if (!match[4]) return problem(index, "there are no stitches after the colon.");
      const kind = /^row/i.test(match[1]) ? "Row" : "Round";
      for (const number of numbers) {
        if (known.has(number)) { problem(index, `${kind} ${number} is written twice.`); continue; }
        const row = { kind, number, side: match[3]?.toUpperCase(), text: match[4], line: index };
        known.set(number, row);
        waiting.push(row);
      }
    } else if ((match = line.match(REPEAT))) {
      flush();
      const from = Number(match[1]), to = Number(match[2] ?? match[1]);
      const times = match[3].match(/^(\d+) more times?$/i);
      if (!times || Number(times[1]) < 1) return problem(index, "write how many extra times, such as “Repeat rows 1-4, 5 more times”.");
      if (to < from) return problem(index, "the row numbers aren’t clear.");
      const block = [];
      for (let n = from; n <= Math.min(to, ROW_LIMIT + 1); n++) {
        if (!known.has(n)) return problem(index, `row ${n} isn’t written above this line.`);
        block.push(known.get(n));
      }
      if (result.rows.length + block.length * Number(times[1]) > ROW_LIMIT) return problem(index, `this makes more than ${ROW_LIMIT} rows.`);
      for (let time = 1; time <= Number(times[1]); time++) block.forEach((row) => place(row, time + 1));
    } else {
      problem(index, `“${line.slice(0, 40)}${line.length > 40 ? "…" : ""}” isn’t a row, step, repeat, section or note.`);
    }
  });
  flush();
  result.notes = notes.join("\n");
  return result;
}

// Splits a saved row into its label and its stitches.
function splitRow(row) {
  const match = row.match(STORED);
  return match ? { label: match[1], text: match[2] } : { label: "", text: row };
}

// What to paste into another AI, followed by the pattern to convert.
const AI_PROMPT = `Convert the knitting pattern I give you into the exact text format below. An app called Knittie reads your answer, so follow the format strictly.

BEFORE YOU CONVERT
Ask me, and wait for my answer, if any of these apply:
- The pattern has several sizes and I haven't said which one I'm knitting.
- A repeat has no fixed number, such as "until piece measures 30 cm". Ask how many times to repeat.
- Something is missing, unreadable or contradictory. Never guess or invent a row.

FORMAT
Every line starts with one of these words. Leave out everything else.
Project: the name of the pattern (once, first line)
Note: yarn, needles, gauge, size, or the meaning of an unusual abbreviation (one line each)
Section: the name of a part, such as Body or Left sleeve (row numbers restart at 1 after it)
Step: anything to do that is not a numbered row, such as casting on, binding off or sewing
Row 1 (RS): the stitches of that row
Rows 2, 4, 6 (WS): the same stitches for several rows
Rows 7-10: the same stitches for a range of rows
Round 1: use Round instead of Row for knitting in the round
Repeat rows 1-4, 5 more times

RULES
1. Put each row on one line, however long it is.
2. In each section, number the rows 1, 2, 3 and so on, with no gaps. Never write the same number twice in a section.
3. Write (RS) for right side or (WS) for wrong side only if the pattern says it or it is certain.
4. "Repeat rows" counts the extra times, after the first time. If the pattern says "work rows 1-4 six times in total", write "Repeat rows 1-4, 5 more times".
5. A repeat line can only use rows already written above it in the same section. After it, continue with the next unused row number.
6. If two pieces are knitted at the same time, or shaping happens "at the same time" as a stitch pattern, combine them into single complete rows.
7. If the pattern is a chart, write each row out in the order it is knitted.

HOW TO WRITE THE STITCHES
- Use standard US abbreviations in lower case: k, p, yo, k2tog, ssk, p2tog, sl1, kfb, m1l, m1r, and so on. Translate them if the pattern is in another language or uses UK terms.
- Write the number of stitches right after the letter: k2, p3.
- Separate stitches with commas: k2, yo, k2tog, p1.
- Put repeated stitches in square brackets, then say how often: [k2, p2] 5 times, or [yo, k2tog] to last 3 sts, or [k1, p1] to end. Don't use asterisks.
- If the pattern gives the stitch count, put it at the end of the row: (42 sts).
- For colorwork, name the color before its stitches: with MC k3, with CC k1.

EXAMPLE
Project: Lace scarf
Note: 4 mm needles, about 200 m of DK yarn
Step: Cast on 23 sts
Section: Border
Rows 1-4: k to end
Section: Lace
Row 1 (RS): k2, [yo, k2tog, k2] to last 5 sts, yo, k2tog, k3
Rows 2, 4 (WS): k2, p to last 2 sts, k2
Row 3 (RS): k3, [k2, yo, k2tog] to end
Repeat rows 1-4, 29 more times
Step: Bind off loosely

CHECK BEFORE YOU ANSWER
- Every line starts with Project, Note, Section, Step, Row, Rows, Round, Rounds or Repeat.
- No row number is missing or used twice within a section.
- The number of repeats matches the original pattern.

Answer with the converted text only, in one code block. If you had to interpret anything, list it after the code block.

HERE IS THE PATTERN:
`;
