import 'dotenv/config';
import { readFileSync } from 'node:fs';
import pg from 'pg';

const [filename, year = '2024'] = process.argv.slice(2);

if (!filename) {
  throw new Error('Usage: node import-ftw.mjs file.geojson [year]');
}

const collection = JSON.parse(readFileSync(filename, 'utf8'));

if (collection.type !== 'FeatureCollection') {
  throw new Error('Expected a GeoJSON FeatureCollection');
}

const db = new pg.Client({
  host: process.env.DB_HOST,
  database: process.env.DB_DATABASE,
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  ssl: process.env.DB_SSL === 'true'
    ? { rejectUnauthorized: false }
    : false,
});

await db.connect();

try {
  await db.query('BEGIN');

  let count = 0;

  for (const feature of collection.features) {
    if (!feature.geometry) continue;

    const properties = feature.properties ?? {};
    const score = Number(properties.score);

    await db.query(
      `INSERT INTO ftw.fields
        (year, score, properties, geometry)
       VALUES (
         $1, $2, $3,
         ST_SetSRID(ST_GeomFromGeoJSON($4), 4326)
       )`,
      [
        Number(year),
        Number.isFinite(score) && properties.score != null
          ? score
          : null,
        properties,
        JSON.stringify(feature.geometry),
      ],
    );

    count++;
  }

  await db.query('COMMIT');
  console.log(`Imported ${count} FTW fields`);
} catch (error) {
  await db.query('ROLLBACK');
  throw error;
} finally {
  await db.end();
}
