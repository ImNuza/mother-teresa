import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@mt/llm", "@mt/schemas", "@mt/pay-rules", "@mt/sample-docs", "@mt/cv-lab"],
};

export default nextConfig;
