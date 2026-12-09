import type { NextConfig } from 'next';

const isStaticExport = process.env.CPER_STATIC_EXPORT === '1';
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/+$/, '');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  ...(isStaticExport
    ? {
        output: 'export',
        trailingSlash: true,
        images: { unoptimized: true },
        typescript: { ignoreBuildErrors: true },
        ...(basePath ? { basePath } : {}),
      }
    : {
        outputFileTracingExcludes: {
          '*': ['./public/vendor/**/*'],
        },
        async headers() {
          return [
            {
              source: '/:path*',
              headers: [
                { key: 'X-Content-Type-Options', value: 'nosniff' },
                { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
                { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
              ],
            },
            {
              source: '/vendor/yowasp-clang/:path*',
              headers: [
                { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
              ],
            },
            {
              source: '/vendor/monaco/:path*',
              headers: [
                { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
              ],
            },
          ];
        },
      }),
};

export default nextConfig;
