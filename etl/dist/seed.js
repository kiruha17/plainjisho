"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const fs_1 = require("fs");
const zlib_1 = require("zlib");
const stream_1 = require("stream");
const util_1 = require("util");
const child_process_1 = require("child_process");
const fast_xml_parser_1 = require("fast-xml-parser");
const pg_1 = require("pg");
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
console.log("cwd is", process.cwd());
console.log("DATABASE_URL is", process.env.DATABASE_URL);
if (!process.env.DATABASE_URL) {
    console.error("Set DATABASE_URL in your environment.");
    process.exit(1);
}
const pipe = (0, util_1.promisify)(stream_1.pipeline);
const JMDICT_URL = "https://ftp.edrdg.org/pub/Nihongo/JMdict_e.gz"; // English gloss version
const OUT = "./JMdict_e.xml";
async function downloadJMdict() {
    console.log("Downloading JMdict_e.gz …");
    (0, child_process_1.execSync)(`curl -L -o JMdict_e.gz "${JMDICT_URL}"`, { stdio: "inherit" });
    console.log("Inflating …");
    await pipe((0, fs_1.readFileSync)("JMdict_e.gz"), (0, zlib_1.createGunzip)(), (0, fs_1.createWriteStream)(OUT));
    console.log("Saved:", OUT);
}
function parseJMdict(limit = 1000) {
    console.log("Parsing XML …");
    const xml = (0, fs_1.readFileSync)(OUT, "utf8");
    const parser = new fast_xml_parser_1.XMLParser({ ignoreAttributes: false });
    const doc = parser.parse(xml);
    const entries = doc.JMdict.entry;
    const rows = [];
    for (let i = 0; i < Math.min(entries.length, limit); i++) {
        const e = entries[i];
        const id = Number(e.ent_seq);
        const keb = (Array.isArray(e.k_ele) ? e.k_ele : e.k_ele ? [e.k_ele] : [])
            .map((k) => k.keb)
            .filter(Boolean);
        const reb = (Array.isArray(e.r_ele) ? e.r_ele : e.r_ele ? [e.r_ele] : [])
            .map((r) => r.reb)
            .filter(Boolean);
        const senses = (Array.isArray(e.sense) ? e.sense : e.sense ? [e.sense] : []);
        const pos = [];
        const glossRows = [];
        senses.forEach((s, idx) => {
            const p = s.pos ? (Array.isArray(s.pos) ? s.pos : [s.pos]) : [];
            pos.push(...p.map((x) => x));
            const glosses = s.gloss
                ? (Array.isArray(s.gloss) ? s.gloss : [s.gloss])
                : [];
            glosses.forEach((g) => {
                const text = typeof g === "string" ? g : g["#text"] ?? "";
                const lang = (g && g["@_lang"]) || "en";
                if (text && lang === "en")
                    glossRows.push({ entry_id: id, gloss: text, lang, sense_index: idx + 1 });
            });
        });
        rows.push({ id, keb, reb, pos: Array.from(new Set(pos)), glossRows });
    }
    return rows;
}
async function insertRows(rows) {
    const pool = new pg_1.Pool({ connectionString: process.env.DATABASE_URL });
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        for (const r of rows) {
            await client.query(`INSERT INTO entries (id, kanji, kana, pos)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO UPDATE SET kanji = EXCLUDED.kanji, kana = EXCLUDED.kana, pos = EXCLUDED.pos`, [r.id, r.keb, r.reb, r.pos]);
            for (const g of r.glossRows) {
                await client.query(`INSERT INTO senses (entry_id, lang, gloss, sense_index)
           VALUES ($1, $2, $3, $4)`, [g.entry_id, g.lang, g.gloss, g.sense_index]);
            }
        }
        await client.query("COMMIT");
    }
    catch (e) {
        await client.query("ROLLBACK");
        throw e;
    }
    finally {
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
