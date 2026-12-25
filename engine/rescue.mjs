import { recover } from "./recovery.mjs";
try {
  const [id, requested] = process.argv.slice(2);
  const result = recover({
    id,
    version: requested === undefined ? undefined : Number(requested),
  });
  process.stdout.write(
    Buffer.isBuffer(result) ? result : JSON.stringify(result) + "\n",
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
