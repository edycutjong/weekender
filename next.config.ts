import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // server routes read the sealed call files and chain records at request time (a seal made after a deploy still shows up from the chain)
  outputFileTracingIncludes: { "/**": ["./data/calls/**", "./data/chain/**", "./data/rehearsal/devnet-*/*.json", "./RULE.md", "./desk.json", "./web/og-fonts/**"] },
  outputFileTracingExcludes: { "/**": ["./data/raw/**", "./data/fixtures/**", "./data/rehearsal/**/inputs.json.gz", "./data/rehearsal/localnet-*/**"] },
  typescript: { ignoreBuildErrors: false },
  async headers() {
    return [{ source: "/raw/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=300" }, { key: "Access-Control-Allow-Origin", value: "*" }] }];
  },
};
export default config;
