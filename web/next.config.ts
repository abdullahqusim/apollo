import type { NextConfig } from "next";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Patients open /register/<token> through a tunnel to the dev server.
  allowedDevOrigins: ["*.ngrok-free.dev", "*.ngrok-free.app", "*.trycloudflare.com"],
  partialPrefetching: true,
  // One public tunnel points at this app. ElevenLabs posts its post-call webhook
  // to <tunnel>/calls, which is passed straight through to the API.
  async rewrites() {
    return [{ source: "/calls", destination: `${API_URL}/calls` }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
