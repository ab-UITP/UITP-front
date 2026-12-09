import base from './vite.config'
import path from 'node:path'
const artifacts = path.resolve(process.env.QA_ARTIFACTS_DIR ?? 'artifacts/qa')
import { mergeConfig } from 'vitest/config'
export default mergeConfig(base, {
  test: {
    include: ['src/**/*.spec.ts', 'tests/**/*.spec.ts'],
    reporters: ['default', 'json', 'junit', 'html'],
    outputFile: { json: path.join(artifacts, 'frontend.json'), junit: path.join(artifacts, 'frontend.xml'), html: path.join(artifacts, 'vitest/index.html') },
    coverage: { provider: 'v8', enabled: true, include: ['src/**/*.{ts,vue}'], exclude: ['src/**/*.spec.ts'], reporter: ['text-summary', 'html', 'json-summary', 'lcov'], reportsDirectory: path.join(artifacts, 'frontend-coverage'), reportOnFailure: true },
  },
})
