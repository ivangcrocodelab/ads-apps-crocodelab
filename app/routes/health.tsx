import db from "../db.server";
export async function loader() {
  const headers = {
    "Cache-Control": "no-store",
    "X-App-Build": import.meta.env.APP_BUILD,
  };
  try {
    await db.$queryRaw`SELECT 1`;
    return new Response("ok", { headers });
  } catch {
    return new Response("unavailable", {
      status: 503,
      headers,
    });
  }
}
