import type { NextConfig } from 'next';

const internalApiOrigin = process.env.INTERNAL_API_ORIGIN ?? 'http://127.0.0.1:4000';

const nextConfig: NextConfig = {
  transpilePackages: ['@restaurant/api-client', '@restaurant/shared-types', '@restaurant/design-tokens'],
  async rewrites() {
    return [
      { source: '/api/v1/:path*', destination: `${internalApiOrigin}/api/v1/:path*` },
      { source: '/uploads/:path*', destination: `${internalApiOrigin}/uploads/:path*` },
      { source: '/socket.io/:path*', destination: `${internalApiOrigin}/socket.io/:path*` },
    ];
  },
};

export default nextConfig;
