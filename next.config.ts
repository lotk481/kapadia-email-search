import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  basePath: "/kapadia-email-search",
  images: { unoptimized: true },
  trailingSlash: true,
};

export default nextConfig;
