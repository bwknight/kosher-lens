import type { Db } from "./index.js";
import { certifiers, sources } from "./schema.js";

const C = (slug: string, name: string, country: string, symbolDescription: string) => ({ slug, name, country, symbolDescription });

/** Starting list. Existing rows are never overwritten, so dashboard changes survive a restart. */
const CERTIFIERS = [
  C("ou", "OU (Orthodox Union)", "US", "Letter U inside a circle; may be followed by D, P, M or F"),
  C("ok", "OK Kosher", "US", "Letter K inside a circle; may be followed by D or P"),
  C("star-k", "Star-K", "US", "Letter K inside a five-pointed star"),
  C("kof-k", "Kof-K", "US", "Letter K inside the Hebrew letter kof"),
  C("crc", "cRc (Chicago Rabbinical Council)", "US", "Letters cRc inside a triangle"),
  C("cor", "COR (Kashruth Council of Canada)", "CA", "Letters COR inside an oval or circle"),
  C("mk", "MK (Montreal Kosher)", "CA", "Letters MK inside a circle"),
  C("klbd", "KLBD (London Beth Din)", "GB", "Letters KLBD in a round or oval London Beth Din logo"),
  C("mbd", "Manchester Beth Din", "GB", "Letters MK or words Manchester Beth Din in its own logo"),
  C("bdp", "Beth Din de Paris (ACIP)", "FR", "Round or oval logo with the words Beth Din de Paris, often with KBDP"),
  C("rabbinate-il", "Israeli Rabbinate", "IL", "Hebrew text stating supervision by the Chief Rabbinate or a named local rabbinate (רבנות)"),
  C("eda-haredit", "Badatz Eda Haredit", "IL", 'Round logo with the text בד"ץ העדה החרדית ירושלים'),
  C("beit-yosef", "Badatz Beit Yosef", "IL", 'Logo with the text בד"ץ בית יוסף'),
  C("belz", "Badatz Machzikei Hadas (Belz)", "IL", 'Logo with the text בד"ץ מחזיקי הדת'),
  C("chatam-sofer-bb", "Badatz Chatam Sofer Bnei Brak", "IL", 'Logo with the text בד"ץ חתם סופר בני ברק'),
  C("agudat-yisrael", "Badatz Agudat Yisrael", "IL", 'Logo with the text בד"ץ אגודת ישראל'),
  C("shearit-yisrael", "Badatz She'arit Yisrael", "IL", 'Logo with the text בד"ץ שארית ישראל'),
  C("rabbi-landau", "Rabbi Landau Bnei Brak", "IL", "Logo naming הרב לנדא, Bnei Brak"),
];

const SOURCES = [
  { slug: "il-rabbinate-imports", name: "Chief Rabbinate of Israel: approved imported foods", country: "IL", url: "https://data.gov.il/he/datasets/rabanot/mazon", importer: "il-rabbinate" },
  { slug: "it-ari", name: "Italian Rabbinical Assembly kosher list (Bologna community)", country: "IT", url: "https://www.comunitaebraicabologna.it/it/cultura/casherut/prodotti-kosher", importer: "it-ari" },
];

export async function seed(db: Db) {
  await db.insert(certifiers).values(CERTIFIERS).onConflictDoNothing({ target: certifiers.slug });
  await db.insert(sources).values(SOURCES).onConflictDoNothing({ target: sources.slug });
}
