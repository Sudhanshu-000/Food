/** @type {import('next').NextConfig} */
const gateway = (process.env.API_GATEWAY_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');

const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@ghar-ka-khana/web-kit', '@ghar-ka-khana/shared-types'],
  eslint: { ignoreDuringBuilds: true },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${gateway}/:path*` }];
  },
};

export default nextConfig;
