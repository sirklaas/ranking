import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: 'standalone',
  typescript: {
    ignoreBuildErrors: true,
  },
  // Allow large file uploads (videos up to 50MB)
  experimental: {
    serverActions: {
      bodySizeLimit: '50mb',
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'pb.pinkmilk.eu',
      },
      {
        protocol: 'https',
        hostname: 'www.pinkmilk.eu',
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/(Halloween|Christmas|pics|trailers|endgame|sfx|titlecards|assets|fonts|vendor)/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: '/votes',
        destination: '/votes/index.html',
      },
      {
        source: '/pics/:name.png',
        destination: '/pics/:name.webp',
      },
      {
        source: '/pics/:name.jpeg',
        destination: '/pics/:name.webp',
      },
      {
        source: '/pics/:name.jpg',
        destination: '/pics/:name.webp',
      },
    ];
  },
};

export default nextConfig;
