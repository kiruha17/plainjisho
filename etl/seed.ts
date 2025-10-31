import { readFileSync, createWriteStream } from "fs";
import { createGunzip } from "zlib";
import { pipeline } from "stream";
import { promisify } from "util";
import { execSync } from "child_process";
import { XMLParser } from "fast-xml-parser";
import { Pool } from "pg";

import dotenv from "dotenv";
dotenv.config();

console.log("cwd is", process.cwd());
console.log("DATABASE_URL is", process.env.DATABASE_URL);
if (!process.env.DATABASE_URL) {
  console.error("Set DATABASE_URL in your environment.");
  process.exit(1);
}

const pipe = promisify(pipeline);
const JMDICT_URL = "https://ftp.edrdg.org/pub/Nihongo/JMdict_e.gz"; // English gloss version
const OUT = "./JMdict_e.xml";

async function downloadJMdict() {
  console.log("Downloading JMdict_e.gz …");
  execSync(`curl -L -o JMdict_e.gz "${JMDICT_URL}"`, { stdio: "inherit" });
  console.log("Inflating …");
  await pipe(
    readFileSync("JMdict_e.gz") as any,
    createGunzip(),
    createWriteStream(OUT)
  );
  console.log("Saved:", OUT);
}

function parseJMdict(limit: number = 1000) {
  console.log("Parsing XML …");
  const xml = readFileSync(OUT, "utf8");
  const parser = new XMLParser({ ignoreAttributes: false });
  const doc = parser.parse(xml);
  const entries = doc.JMdict.entry as any[];

  const rows = [];
  for (let i = 0; i < Math.min(entries.length, limit); i++) {
    const e = entries[i];
    const id = Number(e.ent_seq);
    const keb = (Array.isArray(e.k_ele) ? e.k_ele : e.k_ele ? [e.k_ele] : [])
      .map((k: any) => k.keb)
      .filter(Boolean);
    const reb = (Array.isArray(e.r_ele) ? e.r_ele : e.r_ele ? [e.r_ele] : [])
      .map((r: any) => r.reb)
      .filter(Boolean);

    const senses = (Array.isArray(e.sense) ? e.sense : e.sense ? [e.sense] : []);
    const pos: string[] = [];
    const glossRows: { entry_id: number; gloss: string; lang: string; sense_index: number }[] = [];

    senses.forEach((s: any, idx: number) => {
      const p = s.pos ? (Array.isArray(s.pos) ? s.pos : [s.pos]) : [];
      pos.push(...p.map((x: string) => x));
      const glosses = s.gloss
        ? (Array.isArray(s.gloss) ? s.gloss : [s.gloss])
        : [];
      glosses.forEach((g: any) => {
        const text = typeof g === "string" ? g : g["#text"] ?? "";
        const lang = (g && g["@_lang"]) || "en";
        if (text && lang === "en") glossRows.push({ entry_id: id, gloss: text, lang, sense_index: idx + 1 });
      });
    });

    rows.push({ id, keb, reb, pos: Array.from(new Set(pos)), glossRows });
  }

  return rows;
}

async function insertRows(rows: ReturnType<typeof parseJMdict>) {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    for (const r of rows) {
      await client.query(
        `INSERT INTO entries (id, kanji, kana, pos)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO UPDATE SET kanji = EXCLUDED.kanji, kana = EXCLUDED.kana, pos = EXCLUDED.pos`,
        [r.id, r.keb, r.reb, r.pos]
      );

      for (const g of r.glossRows) {
        await client.query(
          `INSERT INTO senses (entry_id, lang, gloss, sense_index)
           VALUES ($1, $2, $3, $4)`,
          [g.entry_id, g.lang, g.gloss, g.sense_index]
        );
      }
    }

    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}

(async () => {
  if (!process.env.DATABASE_URL) {
    console.error("Set DATABASE_URL in your environment.");
    process.exit(1);
  }
  await downloadJMdict();
  const rows = parseJMdict(1000); // start with 1k entries
  await insertRows(rows);
  console.log("Seeded JMdict sample ✅");
})();
