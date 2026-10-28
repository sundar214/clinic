import "./env";
import { migrate } from "./migrate-lib";

const url = process.env.DATABASE_OWNER_URL;
if (!url) throw new Error("DATABASE_OWNER_URL is not set");
migrate(url).then(() => console.log("migrations up to date")).catch((e) => {
  console.error(e);
  process.exit(1);
});
