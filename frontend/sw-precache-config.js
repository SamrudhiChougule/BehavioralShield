module.exports = {
  cacheId: 'behavioralshield-pwa',
  dontCacheBustUrlsMatching: /\.\w{8}\./,
  filename: 'service-worker.js',
  logger: console.log,
  maximumFileSizeToCacheInBytes: 4194304,
  minify: true,
  navigateFallback: '/index.html',
  navigateFallbackWhitelist: [/^(?!\/__).*/],
  staticFileGlobsIgnorePatterns: [/\.map$/, /asset-manifest\.json$/],
  stripPrefix: 'build/',
};