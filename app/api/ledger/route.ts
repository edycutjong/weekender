import { ledger } from "../../../web/ledger";
export const revalidate = 30;
export async function GET() { return Response.json(await ledger(), { headers: { "cache-control": "public, s-maxage=30" } }); }
