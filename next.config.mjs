/** @type {import('next').NextConfig} */
const nextConfig = {
  // 启用 standalone 输出用于 Docker 部署
  output: 'standalone',
  async redirects() {
    return [
      { source: '/help', destination: 'https://www.startnoow.com/developers/support', permanent: false },
      { source: '/finance', destination: '/dashboard', permanent: false },
      { source: '/dashboard/finance', destination: '/dashboard', permanent: false },
    ];
  },
  // 保留回环 IP；否则 Next.js 会再次把认证重定向改为 localhost。
  skipMiddlewareUrlNormalize: true,
  compiler: {
    removeConsole: process.env.NODE_ENV === 'production'
      ? { exclude: ['warn', 'error'] }
      : false,
  },
  experimental: {
    serverActions: {
      // 允许 IDE 预览代理和本地开发
      allowedOrigins: ['localhost:3000', '127.0.0.1:*'],
    },
    // 禁用 useSearchParams 的 Suspense 边界检查（已手动处理）
    missingSuspenseWithCSRBailout: false,
    serverComponentsExternalPackages: [
      '@napi-rs/canvas',
      'cos-nodejs-sdk-v5',
      'pdf-parse',
      'pdfjs-dist',
      'tencentcloud-sdk-nodejs',
    ],
  },
  // 允许开发环境跨域请求
  // 提示：如果遇到 blocked cross-origin request 警告，请在这里添加本机局域网 IP
  allowedDevOrigins: ['127.0.0.1'],
  // 跳过部署时的构建错误（用于生产环境）
  typescript: {
    ignoreBuildErrors: false,
  },
  eslint: {
    ignoreDuringBuilds: false,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.oss-cn-*.aliyuncs.com',
      },
      {
        protocol: 'https',
        hostname: '*.aliyuncs.com',
      },
    ],
  },
};

export default nextConfig;
