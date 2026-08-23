import { defineConfig } from 'tsup'

export default defineConfig({
  entry: { server: 'src/server.ts', seed: 'prisma/seed.ts' },
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  outDir: 'dist',
  sourcemap: true,
  clean: true,
  splitting: false,
  dts: false,
  // Workspace packages ship TypeScript sources, so they must be bundled in.
  noExternal: [/^@streambox\//],
  /*
   * Native or dynamically-loaded packages must stay external: bundling them
   * either breaks the native binding lookup or the lazy `import()`.
   */
  external: [
    '@prisma/client',
    '.prisma/client',
    '@node-rs/argon2',
    '@aws-sdk/client-s3',
    'nodemailer',
  ],
})
