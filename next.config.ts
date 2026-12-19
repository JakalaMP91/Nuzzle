import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/", headers: [{ key: "Cache-Control", value: "private, no-store, must-revalidate" }] }];
  },
};

export default nextConfig;
