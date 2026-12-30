/** @type {import('next').NextConfig} */
// BASELINE MISCONFIG #5: no security headers configured
// (no CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy).
const nextConfig = {
  reactStrictMode: true,
};

export default nextConfig;
