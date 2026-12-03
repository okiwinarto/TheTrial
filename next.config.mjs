/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  serverExternalPackages: ["sql.js"],
  outputFileTracingIncludes: {
    "/**/*": [
      "./src/lib/grading/stage2-worker-script.mjs",
      "./src/lib/grading/stage3-worker-script.mjs",
      "./public/wasm/sql-wasm.wasm",
    ],
  },
  async headers() {
    return [
      {
        source: "/api/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, max-age=0",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
