import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (node server.js).
  output: 'standalone',
  async redirects() {
    return [{ source: '/preparation', destination: '/orders', permanent: false }];
  },
};

export default nextConfig;
