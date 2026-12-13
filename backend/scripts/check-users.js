require("dotenv").config();
const { Pool } = require("pg");

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

pool
  .query('select email, role, "isActive" from "User" order by "createdAt" limit 10')
  .then((result) => {
    console.log("Database host:", new URL(process.env.DATABASE_URL).hostname);
    console.log("Users shown:", result.rows.length);
    console.table(result.rows);
  })
  .catch((err) => console.error(err.message))
  .finally(() => pool.end());