import { createReadStream } from 'node:fs';
import { parser } from 'stream-json';
import { pick } from 'stream-json/filters/pick.js';
import { streamArray } from 'stream-json/streamers/stream-array.js';
import 'dotenv/config';
import pg from 'pg';

const [filename, yearArg = '2025', stateCode] = process.argv.slice(2);
const year = Number(yearArg);

if (!filename || !Number.isInteger(year) || !/^[A-Z]{2}$/.test(stateCode ?? '')) {
  throw new Error('Usage: node import-ftw.mjs file.geojson [year] STATE_CODE');
}

const BATCH_SIZE = 100;
const db = new pg.Client({
  host: process.env.DB_HOST,
  database: process.env.DB_DATABASE,
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

async function insertBatch(features) {
  if (features.length === 0) return;

  const params = [];
  const values = features.map((feature, i) => {
    const properties = feature.properties ?? {};
    const score = Number(properties.score);
    const p = i * 5;

    params.push(
      year,
      properties.score != null && Number.isFinite(score) ? score : null,
      properties,
      JSON.stringify(feature.geometry),
      stateCode,
    );

    return `(
      $${p + 1},
      $${p + 2},
      $${p + 3},
      ST_SetSRID(ST_GeomFromGeoJSON($${p + 4}), 4326),
      $${p + 5}
    )`;
  });

  await db.query(
    `
      INSERT INTO ftw.fields
        (year, score, properties, geometry, state_code)
      VALUES ${values.join(',\n')}
    `,
    params,
  );
}

// Stream the FeatureCollection's features array instead of parsing the whole file.
const source = createReadStream(filename);
const jsonParser = parser.asStream();
const featurePicker = pick.asStream({ filter: 'features' });
const featureStream = streamArray.asStream();
source.pipe(jsonParser).pipe(featurePicker).pipe(featureStream);

let connected = false;
let transactionStarted = false;
let imported = 0;
const batch = [];

try {
  await db.connect();
  connected = true;
  await db.query('BEGIN');
  transactionStarted = true;

  for await (const { value: feature } of featureStream) {
    if (!feature?.geometry) continue;
    batch.push(feature);

    if (batch.length >= BATCH_SIZE) {
      await insertBatch(batch);
      imported += batch.length;
      batch.length = 0;
      if (imported % 10000 === 0) console.log(`Inserted ${imported.toLocaleString()} fields...`);
    }
  }

  await insertBatch(batch);
  imported += batch.length;
  await db.query('COMMIT');
  transactionStarted = false;
  console.log(`Imported ${imported.toLocaleString()} FTW fields (${year})`);
} catch (error) {
  if (transactionStarted) await db.query('ROLLBACK');
  console.error('Import failed; all inserts from this run were rolled back.');
  throw error;
} finally {
  source.destroy();
  if (connected) await db.end();
}
