/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Netlify's legacy Next runtime (used for Next < 13.5) serves the image
  // optimizer via a callback-style function that fails on Node 24 (502s).
  images: { unoptimized: true },
  // Sass prefixes a byte-order mark to CSS with non-ASCII characters (the emoji in `content:` rules).
  // Bundled after other CSS it lands mid-file and PostCSS fails the build, so turn it off.
  sassOptions: { charset: false },
}

module.exports = nextConfig
